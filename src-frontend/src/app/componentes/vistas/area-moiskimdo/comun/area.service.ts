import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { DestroyRef, Injectable, NgZone, Signal, WritableSignal, computed, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Observable,
  Subscription,
  catchError,
  combineLatest,
  distinctUntilChanged,
  map,
  of,
  switchMap,
  take,
  tap,
  throwError,
} from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';
import { ConvocatoriaDTO } from '../../../../interfaces/convocatoria-dto';
import { Documento } from '../../../../interfaces/documento';
import { MaterialExamenDTO } from '../../../../interfaces/material-examen';
import { RetoDiarioEstado } from '../../../../interfaces/reto-diario-estado';
import { RetoDiarioRankingGeneral } from '../../../../interfaces/reto-diario-ranking-general';
import { RetoDiarioRankingSemanal } from '../../../../interfaces/reto-diario-ranking-semanal';
import { Turno } from '../../../../interfaces/turno';
import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { CelebracionesAlumno, TipoCelebracion, leerCelebraciones } from '../celebraciones/celebraciones';
import { CelebracionesVistasService } from '../celebraciones/celebraciones-vistas.service';
import { claveFechaReto } from '../logica/reto-diario';

/** Género de la ficha (`sexo` del alumno), para los textos con género («Apto/Apta»). */
export type GeneroPersona = 'FEMENINO' | 'MASCULINO';

/** Relación de la cuenta con la ficha (`usuario_alumno`): la propia del alumno o la de su familia. */
export type RelacionPersona = 'PROPIO' | 'TUTOR';

/**
 * Una persona del selector: un alumno vinculado a la cuenta (`GET /api/auth/user/alumnos`). `genero` y `relacion` solo
 * llegan si hay dato (la API omite la clave si no).
 */
export interface PersonaArea {
  readonly id: number;
  readonly nombre: string;
  readonly apellidos?: string | null;
  readonly genero?: GeneroPersona | null;
  readonly relacion?: RelacionPersona | null;
}

/** Pantallas del área con título por persona (plan, A.1 punto 13). */
export type PantallaArea = 'inicio' | 'clases' | 'examen' | 'documentos' | 'reto';

const TITULOS: Record<PantallaArea, { readonly propio: string; readonly de: (nombre: string) => string }> = {
  inicio: { propio: 'Tu área', de: (n) => `El área de ${n}` },
  clases: { propio: 'Tus clases', de: (n) => `Las clases de ${n}` },
  examen: { propio: 'Tu examen', de: (n) => `El examen de ${n}` },
  documentos: { propio: 'Tus documentos', de: (n) => `Documentos de ${n}` },
  reto: { propio: 'Tu reto', de: (n) => `El reto de ${n}` },
};

/** ¿La ficha es la de la propia cuenta? Solo con relación PROPIO; sin dato, se trata como la de un hijo. */
export function esPersonaPropia(persona: PersonaArea | null | undefined): boolean {
  return persona?.relacion === 'PROPIO';
}

/** Género de la persona para los textos; sin dato (o sin persona), `null`: los textos usan la forma neutra. */
export function generoDe(persona: PersonaArea | null | undefined): GeneroPersona | null {
  return persona?.genero === 'FEMENINO' || persona?.genero === 'MASCULINO' ? persona.genero : null;
}

/**
 * Título de una pantalla para la persona: «Las clases de Hugo» si es un hijo (o sin dato de relación), «Tus clases» si
 * es la propia cuenta o aún no hay persona.
 */
export function tituloPantalla(pantalla: PantallaArea, persona: PersonaArea | null | undefined): string {
  const titulo = TITULOS[pantalla];
  return persona && !esPersonaPropia(persona) ? titulo.de(persona.nombre) : titulo.propio;
}

/** `?alumnoId` de la URL como id válido (entero positivo) o `null`. */
function alumnoIdDe(valor: string | null): number | null {
  const id = Number(valor);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Nombre corto de la cuenta en la respuesta de `GET /api/auth/user`, si lo trae. */
function nombreDeLaCuenta(usuario: unknown): string | null {
  const nombre = (usuario as { nombreCorto?: unknown } | null)?.nombreCorto;
  return typeof nombre === 'string' && nombre.trim() ? nombre.trim() : null;
}

/**
 * Vista previa del panel («Ver como familia»): gestión ve el área fijada a un alumno que no es de su cuenta. Solo
 * lectura: nada se guarda.
 */
export interface VistaPreviaArea {
  readonly alumnoId: number;
  /** «Hugo Ruiz Gómez», para la franja «Así ve su área …». */
  readonly nombreCompleto: string;
}

/** Lo que carga el área al entrar: sus personas y, en la vista previa del panel, el alumno fijado. */
interface CargaInicial {
  readonly personas: PersonaArea[];
  readonly vistaPrevia: VistaPreviaArea | null;
}

/** La ficha de gestión (`GET /api/alumnos/{id}`) como única persona de la vista previa: sin relación, como un hijo. */
function personaDeFicha(ficha: unknown, id: number): PersonaArea {
  const f = (ficha ?? {}) as { nombre?: unknown; apellidos?: unknown; genero?: unknown };
  const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const genero = f.genero === 'FEMENINO' || f.genero === 'MASCULINO' ? f.genero : null;
  return { id, nombre: texto(f.nombre) ?? '', apellidos: texto(f.apellidos), genero, relacion: null };
}

/** Turno tal como lo manda la API a la familia: la interfaz común aún no declara el grupo. */
export interface TurnoArea extends Turno {
  readonly grupoId?: number | null;
  readonly grupoNombre?: string | null;
}

/** Estado de una carga del área: cargando (esqueletos), lista o con error (aviso en la hoja, nunca emergente). */
export type EstadoCarga<T> =
  | { readonly estado: 'cargando' }
  | { readonly estado: 'listo'; readonly datos: T }
  | { readonly estado: 'error' };

/** Una carga cacheada: su estado y cómo volver a pedirla («Volver a intentar»). */
export interface Recurso<T> {
  readonly estado: Signal<EstadoCarga<T>>;
  reintentar(): void;
}

export type TipoClasificacion = 'semanal' | 'general';

/** Filas de cada clasificación (como hoy, decisión W-X). */
export const FILAS_CLASIFICACION = 5;

interface Entrada {
  readonly estado: WritableSignal<EstadoCarga<unknown>>;
  readonly peticion: () => Observable<unknown>;
  suscripcion: Subscription | null;
  /** Ha cambiado el día y no es de la persona elegida: se vuelve a pedir la próxima vez que una pantalla la pida. */
  caducada: boolean;
}

/** Lo más que dura un día en Madrid (25 h, el del cambio de hora de invierno), con margen. */
const TOPE_DIA_MS = 26 * 3_600_000;

/**
 * Milisegundos desde `ahora` (epoch) hasta que cambia el día del reto (`claveFechaReto`, medianoche de Europe/Madrid).
 * Se busca el primer milisegundo con otra fecha, así que los días de 23 h y de 25 h del cambio de hora salen solos.
 */
export function msHastaCambioDeDia(ahora: number): number {
  const hoy = claveFechaReto(new Date(ahora));
  let mismoDia = ahora;
  let otroDia = ahora + TOPE_DIA_MS;
  while (otroDia - mismoDia > 1) {
    const medio = Math.floor((mismoDia + otroDia) / 2);
    if (claveFechaReto(new Date(medio)) === hoy) {
      mismoDia = medio;
    } else {
      otroDia = medio;
    }
  }
  return otroDia - ahora;
}

/**
 * Estado común del área de familias, provisto en el marco (`AreaMoiskimdoComponent`): las personas de la cuenta, la
 * persona elegida (la misma en todas las pestañas: se refleja en `?alumnoId` y los enlaces de la navegación la
 * llevan) y las cargas por alumno con su caché y su reintento.
 *
 * Todas las peticiones llevan `ERROR_HANDLED_LOCALLY`: el fallo se pinta dentro de la pantalla (aviso con Maki y
 * «Volver a intentar»), nunca con el diálogo del interceptor. Vive en el chunk del área, no en `EndpointsService`
 * (bundle inicial). La caché vive lo que vive el marco, que es la ruta padre de las pantallas: se conserva al cambiar de
 * pestaña y se pierde al salir del área (cerrar sesión lleva a la web; cambiar de escuela pasa por otra ruta o recarga).
 */
@Injectable()
export class AreaService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthenticationService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly documento = inject(DOCUMENT);
  private readonly zona = inject(NgZone);
  private readonly celebracionesVistas = inject(CelebracionesVistasService);
  private readonly api = environment.apiUrl;
  private readonly cache = new Map<string, Entrada>();

  private readonly hoyLeido = signal<string>(claveFechaReto(new Date()));

  /**
   * El día del reto («2027-01-14», Europe/Madrid, `claveFechaReto`). Se renueva a la medianoche de Madrid y al volver a la
   * pestaña o a la ventana; al cambiar, se vuelven a pedir el estado del reto y las clasificaciones de la persona
   * elegida (las de las demás, cuando se vuelvan a ver). Las pantallas lo leen para elegir el reto de hoy.
   */
  readonly hoy = this.hoyLeido.asReadonly();

  /** `alumnoId` con el que se pidió la última carga de personas (para seguir a la vista previa si cambia). */
  private alumnoIdCargado: number | null = null;
  private temporizadorDia: ReturnType<typeof setTimeout> | null = null;

  private readonly nombreCuentaLeido = signal<string | null>(null);

  /**
   * Nombre corto de la cuenta para el botón «Cuenta» («Marta»), de `GET /api/auth/user` (`nombreCorto`). Si no llega (o la
   * petición falla), `null` y el botón dice solo «Cuenta». No se usa la parte del correo antes de la @.
   */
  readonly nombreCuenta = this.nombreCuentaLeido.asReadonly();

  private readonly cargaInicial = this.recurso<CargaInicial>('personas', () => this.pedirCargaInicial());

  /** La carga de las personas: «cargando» (esqueletos), «error» o la lista (vacía: cuenta sin alumno vinculado). */
  readonly cargaPersonas = computed<EstadoCarga<PersonaArea[]>>(() => {
    const carga = this.cargaInicial.estado();
    return carga.estado === 'listo' ? { estado: 'listo', datos: carga.datos.personas } : carga;
  });

  /**
   * Vista previa del panel: con `?alumnoId`, acceso de gestión (ROLE_ADMIN o ROLE_MANAGER) y un alumno que no es de la
   * cuenta, el área se fija a ese alumno (su única persona, sin selector). `null` fuera de ella o mientras carga.
   */
  readonly vistaPrevia = computed<VistaPreviaArea | null>(() => {
    const carga = this.cargaInicial.estado();
    return carga.estado === 'listo' ? carga.datos.vistaPrevia : null;
  });

  /** En la vista previa no se guarda nada: las pantallas deshabilitan sus acciones («Hecho» del reto). */
  readonly soloLectura = computed<boolean>(() => this.vistaPrevia() !== null);
  readonly personas = computed<readonly PersonaArea[]>(() => {
    const carga = this.cargaPersonas();
    return carga.estado === 'listo' ? carga.datos : [];
  });

  /** `alumnoId` de la URL (o el último elegido). Si no es de la cuenta, se ve la primera persona. */
  private readonly pedida = signal<number | null>(null);

  readonly elegida = computed<PersonaArea | null>(() => {
    const personas = this.personas();
    const pedida = this.pedida();
    return personas.find((p) => p.id === pedida) ?? personas[0] ?? null;
  });

  /** ¿La persona elegida es la propia cuenta (relación PROPIO)? Si no, o sin dato, es un hijo. */
  readonly esCuentaPropia = computed<boolean>(() => esPersonaPropia(this.elegida()));

  /** Género de la persona elegida para los textos; sin dato, masculino. */
  readonly generoElegida = computed<GeneroPersona | null>(() => generoDe(this.elegida()));

  /** ¿El título lleva nombre («Las clases de Hugo»)? Para la clase `largo` de la cabeza. */
  readonly tituloConNombre = computed<boolean>(() => !!this.elegida() && !this.esCuentaPropia());

  /** Parámetros de consulta de los enlaces del área: la persona elegida, solo si hay donde elegir. */
  readonly consulta = computed<{ alumnoId?: number }>(() => {
    const elegida = this.elegida();
    return elegida && (this.personas().length > 1 || this.vistaPrevia()) ? { alumnoId: elegida.id } : {};
  });

  constructor() {
    this.ruta.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((parametros) => {
      const id = alumnoIdDe(parametros.get('alumnoId'));
      this.pedida.set(id);
      this.seguirAlumnoDeLaUrl(id);
    });
    this.destroyRef.onDestroy(() => this.cache.forEach((e) => e.suscripcion?.unsubscribe()));
    this.pedirNombreCuenta();
    this.vigilarCuenta();
    this.vigilarDia();
  }

  /** La petición del nombre en curso: al cambiar de cuenta se cancela, para que su respuesta no pise la de la nueva. */
  private peticionNombre: Subscription | null = null;

  private pedirNombreCuenta(): void {
    this.peticionNombre?.unsubscribe();
    this.peticionNombre = this.http
      .get<unknown>(`${this.api}/auth/user`, this.opciones())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (usuario) => this.nombreCuentaLeido.set(nombreDeLaCuenta(usuario)), error: () => undefined });
  }

  /**
   * Vista previa del panel: si `?alumnoId` cambia sin salir del área (o se quita), el área sigue al nuevo alumno. Si
   * cambia mientras se cargan las personas, se vuelven a pedir con el nuevo. Fuera de la vista previa, elegir a otra
   * persona (o un id ajeno) solo cambia la elegida: no se vuelve a pedir nada.
   */
  private seguirAlumnoDeLaUrl(id: number | null): void {
    const carga = untracked(() => this.cargaInicial.estado());
    const vistaPrevia = carga.estado === 'listo' ? carga.datos.vistaPrevia : null;
    if ((vistaPrevia && vistaPrevia.alumnoId !== id) || (carga.estado === 'cargando' && id !== this.alumnoIdCargado)) {
      this.cargaInicial.reintentar();
    }
  }

  /**
   * Si la sesión de ESTA pestaña cambia de cuenta (o se cierra) con el área abierta, nada de la anterior se sirve: se
   * vacía la caché y se vuelven a pedir las personas y el nombre. La identidad es el correo, como en `CatalogoService`;
   * mientras la sesión está abierta sin correo aún, se espera. Lo que pase en otra pestaña no llega aquí:
   * `AuthenticationService` no escucha `storage` ni otro canal entre pestañas (como en el resto de la aplicación). En la
   * misma pestaña, cerrar sesión ya saca del área y destruye este servicio; esto es la red por si no ocurre.
   */
  private vigilarCuenta(): void {
    let conocida: string | null | undefined;
    combineLatest([this.auth.usuarioLogueadoCambio, this.auth.emailCambio])
      .pipe(
        map(([logueado, email]) => (logueado ? (email ?? '') : null)),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((cuenta) => {
        if (cuenta === '' || cuenta === conocida) {
          return;
        }
        const primera = conocida === undefined;
        conocida = cuenta;
        if (!primera) {
          this.vaciarCache();
        }
      });
  }

  /**
   * Vacía la caché: lo que tuviera una pantalla pasa a «cargando» (nunca los datos de la cuenta anterior) y lo que se
   * vuelva a pedir sale de la API. Las personas y el nombre de la cuenta se piden otra vez.
   */
  private vaciarCache(): void {
    for (const [clave, entrada] of this.cache) {
      if (clave === 'personas') {
        continue;
      }
      entrada.suscripcion?.unsubscribe();
      entrada.estado.set({ estado: 'cargando' });
      this.cache.delete(clave);
    }
    this.celebracionesVistas.vaciar();
    this.nombreCuentaLeido.set(null);
    this.pedirNombreCuenta();
    this.cargaInicial.reintentar();
  }

  /**
   * El día del reto: temporizador a la medianoche de Madrid, `visibilitychange` y, en la ventana, `focus` y `pageshow`
   * (un portátil que despierta con la pestaña visible no lanza `visibilitychange`, y el temporizador puede llegar
   * tarde). Todo se quita al destruirse.
   */
  private vigilarDia(): void {
    const alVolver = () => {
      if (this.documento.visibilityState !== 'hidden') {
        this.comprobarDia();
      }
    };
    const ventana = this.documento.defaultView;
    this.documento.addEventListener('visibilitychange', alVolver);
    ventana?.addEventListener('focus', alVolver);
    ventana?.addEventListener('pageshow', alVolver);
    this.destroyRef.onDestroy(() => {
      this.documento.removeEventListener('visibilitychange', alVolver);
      ventana?.removeEventListener('focus', alVolver);
      ventana?.removeEventListener('pageshow', alVolver);
      this.pararTemporizadorDia();
    });
    this.programarMedianoche();
  }

  private comprobarDia(): void {
    const hoy = claveFechaReto(new Date());
    if (hoy !== this.hoyLeido()) {
      this.hoyLeido.set(hoy);
      this.alCambiarDeDia();
    }
    this.programarMedianoche();
  }

  /** Fuera de la zona de Angular (un temporizador de horas no debe dejar la aplicación «inestable»); el aviso, dentro. */
  private programarMedianoche(): void {
    this.pararTemporizadorDia();
    const espera = msHastaCambioDeDia(Date.now());
    this.zona.runOutsideAngular(() => {
      this.temporizadorDia = setTimeout(() => this.zona.run(() => this.comprobarDia()), espera);
    });
  }

  private pararTemporizadorDia(): void {
    if (this.temporizadorDia !== null) {
      clearTimeout(this.temporizadorDia);
      this.temporizadorDia = null;
    }
  }

  /**
   * Nuevo día: el estado del reto, las clasificaciones y las celebraciones de la persona elegida se vuelven a pedir ya;
   * los de las demás quedan caducados y se piden cuando una pantalla los vuelva a pedir.
   */
  private alCambiarDeDia(): void {
    const id = untracked(() => this.elegida()?.id ?? null);
    for (const [clave, entrada] of this.cache) {
      if (!/^(reto|clasificacion|celebraciones):/.test(clave)) {
        continue;
      }
      if (id !== null && (clave === `reto:${id}` || clave === `celebraciones:${id}` || clave.startsWith(`clasificacion:${id}:`))) {
        this.pedir(entrada);
      } else {
        entrada.caducada = true;
      }
    }
  }

  /** Título de una pantalla para la persona elegida («Las clases de Hugo» / «Tus clases»). Se puede leer en un `computed`. */
  titulo(pantalla: PantallaArea): string {
    return tituloPantalla(pantalla, this.elegida());
  }

  /** Vuelve a pedir las personas (botón «Volver a intentarlo» del aviso de error). */
  reintentarPersonas(): void {
    this.cargaInicial.reintentar();
  }

  /** Elige a quién ver y lo deja en la URL (sin nueva entrada en el historial). */
  elegir(id: number): void {
    if (!this.personas().some((p) => p.id === id)) {
      return;
    }
    this.pedida.set(id);
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { alumnoId: id },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  deportes(alumnoId: number): Recurso<AlumnoDeporteDTO[]> {
    return this.lista(`deportes:${alumnoId}`, `${this.api}/alumnos/${alumnoId}/deportes`);
  }

  turnos(alumnoId: number): Recurso<TurnoArea[]> {
    return this.lista(`turnos:${alumnoId}`, `${this.api}/alumnos/${alumnoId}/turnos`);
  }

  convocatorias(alumnoId: number): Recurso<ConvocatoriaDTO[]> {
    return this.lista(`convocatorias:${alumnoId}`, `${this.api}/convocatorias/alumnos/${alumnoId}`);
  }

  documentos(alumnoId: number): Recurso<Documento[]> {
    return this.lista(`documentos:${alumnoId}`, `${this.api}/alumnos/${alumnoId}/documentos`);
  }

  estadoReto(alumnoId: number): Recurso<RetoDiarioEstado> {
    return this.recurso(`reto:${alumnoId}`, () =>
      this.http.get<RetoDiarioEstado>(`${this.api}/alumnos/${alumnoId}/reto-diario`, this.opciones())
    );
  }

  /** Cumpleaños de hoy y ascensos (los no vistos y los vistos de los últimos 7 días). Es un adorno: si falla o tarda, la pantalla sale igual y sin aviso. */
  celebraciones(alumnoId: number): Recurso<CelebracionesAlumno> {
    return this.recurso(`celebraciones:${alumnoId}`, () =>
      this.http.get<unknown>(this.urlCelebraciones(alumnoId), this.opciones()).pipe(map(leerCelebraciones))
    );
  }

  /** ¿Ha salido ya en esta sesión? Se puede leer en un `computed`. */
  celebracionVista(alumnoId: number, tipo: TipoCelebracion, clave: number): boolean {
    return this.celebracionesVistas.vista(alumnoId, tipo, clave);
  }

  /** La celebración acaba de aparecer: se anota en la sesión y se avisa a la API. Si el aviso falla, ni se dice ni se repite. */
  marcarCelebracion(alumnoId: number, tipo: TipoCelebracion, clave: number): void {
    if (this.soloLectura()) {
      return;
    }
    this.celebracionesVistas.anotar(alumnoId, tipo, clave);
    // Sin cancelar al salir de la pantalla: el aviso debe llegar igualmente.
    this.http
      .post(`${this.urlCelebraciones(alumnoId)}/vistas`, { tipo, clave }, this.opciones())
      .subscribe({ error: () => undefined });
  }

  /** La celebración no ha podido salir: no se intenta más en esta sesión, pero la API no la da por vista. */
  descartarCelebracion(alumnoId: number, tipo: TipoCelebracion, clave: number): void {
    this.celebracionesVistas.anotar(alumnoId, tipo, clave);
  }

  clasificacion(alumnoId: number, tipo: 'semanal', deporte: string): Recurso<RetoDiarioRankingSemanal>;
  clasificacion(alumnoId: number, tipo: 'general', deporte: string): Recurso<RetoDiarioRankingGeneral>;
  clasificacion(
    alumnoId: number,
    tipo: TipoClasificacion,
    deporte: string
  ): Recurso<RetoDiarioRankingSemanal | RetoDiarioRankingGeneral> {
    const params = new HttpParams().set('deporte', deporte).set('limit', String(FILAS_CLASIFICACION));
    return this.recurso(`clasificacion:${alumnoId}:${tipo}:${deporte}`, () =>
      this.http.get<RetoDiarioRankingSemanal | RetoDiarioRankingGeneral>(
        `${this.api}/alumnos/${alumnoId}/reto-diario/ranking-${tipo}`,
        { ...this.opciones(), params }
      )
    );
  }

  /**
   * Material de examen tal como llega de la API. Las URL de reproducción y descarga se arman en la pantalla de Examen
   * con los `obtenerUrl…MaterialExamenAlumno` de `EndpointsService` (como hace hoy su `normalizarUrlsMaterialExamen`).
   */
  material(alumnoId: number, deporte: string): Recurso<MaterialExamenDTO> {
    return this.recurso(`material:${alumnoId}:${deporte}`, () =>
      this.http.get<MaterialExamenDTO>(
        `${this.api}/alumnos/${alumnoId}/deportes/${encodeURIComponent(deporte)}/material-examen`,
        this.opciones()
      )
    );
  }

  /**
   * «Hecho»: marca el reto de hoy. Si sale bien, el estado del reto queda al día y las clasificaciones de ese alumno se
   * vuelven a pedir (como hoy). El fallo lo pinta la pantalla junto al botón.
   */
  completarReto(alumnoId: number): Observable<RetoDiarioEstado> {
    // En la vista previa (o sin saber aún si lo es) no se escribe nada.
    if (this.soloLectura() || this.cargaInicial.estado().estado !== 'listo') {
      return throwError(() => new Error('Vista previa: solo lectura'));
    }
    return this.http
      .put<RetoDiarioEstado>(`${this.api}/alumnos/${alumnoId}/reto-diario/completar`, {}, this.opciones())
      .pipe(
        tap((estado) => {
          this.entrada(`reto:${alumnoId}`)?.estado.set({ estado: 'listo', datos: estado });
          for (const [clave, entrada] of this.cache) {
            if (clave.startsWith(`clasificacion:${alumnoId}:`)) {
              this.pedir(entrada);
            }
          }
        })
      );
  }

  /**
   * Las personas de la cuenta y, si toca, la vista previa del panel. El `alumnoId` se lee de la URL en el momento de
   * pedir. Una familia con un `alumnoId` ajeno se queda con sus personas (se ve la primera) y nunca pide la ficha ajena.
   * En la vista previa, si la ficha no llega (no existe o es de otra escuela), la carga entera queda en error: no se
   * cae a las personas propias de quien mira.
   */
  private pedirCargaInicial(): Observable<CargaInicial> {
    const propias$ = this.http
      .get<PersonaArea[]>(`${this.api}/auth/user/alumnos`, this.opciones())
      .pipe(map((personas) => (Array.isArray(personas) ? personas.filter((p) => p && typeof p.id === 'number') : [])));
    const normal = (personas: PersonaArea[]): CargaInicial => ({ personas, vistaPrevia: null });

    return this.ruta.queryParamMap.pipe(
      take(1),
      map((parametros) => (this.alumnoIdCargado = alumnoIdDe(parametros.get('alumnoId')))),
      switchMap((id) => {
        if (id === null) {
          return propias$.pipe(map(normal));
        }
        return propias$.pipe(
          map((personas) => ({ personas, fallo: null as unknown })),
          catchError((fallo: unknown) => of({ personas: null, fallo })),
          switchMap(({ personas, fallo }) => {
            if (personas?.some((p) => p.id === id)) {
              return of(normal(personas));
            }
            return this.auth.resolverRolesDisponibles().pipe(
              take(1),
              switchMap((roles): Observable<CargaInicial> => {
                if (this.auth.tieneAccesoAdmin(roles)) {
                  return this.pedirVistaPrevia(id);
                }
                return personas ? of(normal(personas)) : throwError(() => fallo);
              })
            );
          })
        );
      })
    );
  }

  /** Ficha del alumno por id con el permiso de gestión (`GET /api/alumnos/{id}`): no carga los demás alumnos. */
  private pedirVistaPrevia(id: number): Observable<CargaInicial> {
    return this.http.get<unknown>(`${this.api}/alumnos/${id}`, this.opciones()).pipe(
      map((ficha) => {
        const persona = personaDeFicha(ficha, id);
        const nombreCompleto = [persona.nombre, persona.apellidos].filter(Boolean).join(' ');
        return { personas: [persona], vistaPrevia: { alumnoId: id, nombreCompleto } };
      })
    );
  }

  private urlCelebraciones(alumnoId: number): string {
    return `${this.api}/auth/user/alumnos/${alumnoId}/celebraciones`;
  }

  private opciones() {
    return { withCredentials: true, context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true) };
  }

  private lista<T>(clave: string, url: string): Recurso<T[]> {
    return this.recurso(clave, () =>
      this.http.get<T[]>(url, this.opciones()).pipe(map((datos) => (Array.isArray(datos) ? datos : [])))
    );
  }

  private entrada(clave: string): Entrada | undefined {
    return this.cache.get(clave);
  }

  /**
   * La carga de `clave`: la primera vez se pide; después, la misma (también si falló, hasta «Volver a intentar»). Si el
   * día cambió desde que se pidió (`caducada`), se vuelve a pedir.
   */
  private recurso<T>(clave: string, peticion: () => Observable<T>): Recurso<T> {
    let entrada = this.cache.get(clave);
    if (!entrada) {
      entrada = { estado: signal<EstadoCarga<unknown>>({ estado: 'cargando' }), peticion, suscripcion: null, caducada: false };
      this.cache.set(clave, entrada);
      this.pedir(entrada);
    } else if (entrada.caducada) {
      this.pedir(entrada);
    }
    const fija = entrada;
    return {
      estado: fija.estado.asReadonly() as Signal<EstadoCarga<T>>,
      reintentar: () => this.pedir(fija),
    };
  }

  private pedir(entrada: Entrada): void {
    entrada.caducada = false;
    entrada.suscripcion?.unsubscribe();
    entrada.estado.set({ estado: 'cargando' });
    entrada.suscripcion = entrada.peticion().subscribe({
      next: (datos) => entrada.estado.set({ estado: 'listo', datos }),
      error: () => entrada.estado.set({ estado: 'error' }),
    });
  }
}
