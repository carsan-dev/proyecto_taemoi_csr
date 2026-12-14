import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, finalize, firstValueFrom } from 'rxjs';

import { ORDEN_DISCAPACIDAD, TIPOS_DISCAPACIDAD } from '../../interfaces/tipo-discapacidad';
import { AsistenciaDeAlumno, DiaAsistencia, PasoRallas } from '../../interfaces/asistencia';
import {
  ContactoAlumno,
  DeporteDelAlumno,
  FichaAlumnoProfesor,
  GrupoCompartido,
  PagoVencido,
  PaseCreado,
  SaludAlumno,
  TipoPase,
} from '../../interfaces/profesor';
import {
  enlaceTelefono,
  etiquetaContacto,
  fechaCorta,
  hoyIso,
  mensajeDelServidor,
  mesesAsistencia,
  nombreCompleto,
} from './profesor-textos';
import { AuthenticationService } from '../../servicios/authentication/authentication.service';
import { AsistenciaService } from '../../servicios/endpoints/asistencia.service';
import { ProfesorService } from '../../servicios/endpoints/profesor.service';
import { colorGradoRojoInicial } from '../../utilities/grado-progresion';
import { gradoFila, gradoParaFrase } from '../alumnos/alumno-vista';
import { AcentoEscuelaDirective } from '../acento-escuela.directive';
import { AvisosService } from '../avisos/avisos.service';
import { BloqueErrorComponent } from '../carga/bloque-error.component';
import { EsqueletoComponent } from '../carga/esqueleto.component';
import { ConfirmacionService } from '../dialogo/confirmacion.service';
import { CampoDialogo } from '../dialogo/dialogo.component';
import { diaCorto, diaLargo, letraMotivo, textoMotivo } from '../asistencia/asistencia-textos';
import { eur } from '../formato/formato-es';
import { CinturonComponent } from '../cinturon/cinturon.component';
import { DistintivoExamenComponent } from '../cinturon/distintivo-examen.component';
import { MEDIAS_COMPLETAS, mediasVisibles, textoCuentaRallas, textoOcultoRallas } from '../cinturon/rallas-textos';
import { HojaRallasComponent } from '../asistencia/hoja-rallas.component';
import { PasosRallasService } from '../asistencia/pasos-rallas.service';

/** Texto de la confirmación de un pase (D7-6). Igual que en la ficha de hoy. */
export const NOTA_PASE = 'Crea el cargo; el grado sube al cobrarlo en Mi caja.';

/** La gestión (ADMIN o MANAGER) no cobra en Mi caja (decisión 1): el grado sube al cobrarlo en tesorería. */
export const NOTA_PASE_GESTION = 'Crea el cargo; el grado sube al cobrarlo en tesorería.';

const TEXTO_TIPO_PASE: Record<TipoPase, string> = {
  examen: 'Con derecho de examen',
  recompensa: 'Por recompensa',
};

const CAMPO_TIPO_PASE = 'tipo-pase';
const CAMPO_GRADO_PASE = 'grado-pase';
const ROJO_BORDADO = 'rojo-bordado';

/**
 * Color del grado ROJO en el pase que pide elegir bordado: el nombre del grado siguiente que trae la API (en kickboxing
 * «MARRÓN»), con mayúscula inicial, porque una cuenta solo de profesor puede no tener el catálogo cargado. Sin nombre,
 * el del catálogo de la disciplina.
 */
function colorRojoDelPase(d: DeporteDelAlumno): string {
  const nombre = d.siguienteGrado?.nombre?.trim().toLocaleLowerCase('es-ES');
  if (!nombre) {
    return colorGradoRojoInicial(d.deporte);
  }
  return nombre.charAt(0).toLocaleUpperCase('es-ES') + nombre.slice(1);
}

/** Tipos de pase que hoy se ofrecen cuando hay pase (admitePases y apto): los dos. */
export function tiposDePase(d: DeporteDelAlumno): TipoPase[] {
  return d.deMisGrupos && d.admitePases && d.apto ? ['examen', 'recompensa'] : [];
}

/** Edición de la fecha de grado de un deporte. */
interface EdicionFecha {
  valor: string;
  guardando: boolean;
  error: string | null;
}

/**
 * Ficha reducida de un alumno para el profesor (boceto R6, sección 6; decisión 326): contacto, un bloque por deporte y
 * la salud a petición, sin NIF, email ni dirección. Misma lógica y mismas llamadas que la ficha de hoy
 * (`FichaProfesorComponent`): solo cambia la presentación. Se usa como pantalla propia (ruta `alumnos/:alumnoId`) o,
 * con `embebida`, dentro del panel lateral del grupo, donde el alumno llega por `alumnoId`. La salud se pide al
 * desplegarla y se descarta al plegarla o al salir: nunca al cargar la ficha (D7-3).
 */
@Component({
  selector: 'pn-ficha-profesor',
  standalone: true,
  imports: [CinturonComponent, DistintivoExamenComponent, HojaRallasComponent, FormsModule, NgTemplateOutlet, RouterLink, AcentoEscuelaDirective, BloqueErrorComponent, EsqueletoComponent],
  templateUrl: './ficha-profesor-panel.component.html',
  styleUrl: './ficha-profesor-panel.component.scss',
})
export class FichaProfesorPanelComponent implements OnInit, OnChanges {
  private readonly profesor = inject(ProfesorService);
  private readonly asistencia = inject(AsistenciaService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthenticationService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly avisos = inject(AvisosService);
  private readonly destruir = inject(DestroyRef);
  private readonly pasosRallas = inject(PasosRallasService);
  private readonly cdr = inject(ChangeDetectorRef);

  /** El alumno, si la ficha va dentro del panel lateral; si no, sale de la ruta. */
  @Input() alumnoId = 0;
  /** Dentro del panel lateral: sin página propia, sin «Volver» ni título (los pone el panel). */
  @Input() embebida = false;
  /** Grupo desde el que se abrió la ficha, para «Volver» (pantalla propia). */
  @Input() grupoOrigen: number | null = null;
  /** Emite al cargar el nombre del alumno, por si quien la aloja quiere titularse con él. */
  @Output() readonly cargada = new EventEmitter<FichaAlumnoProfesor>();
  /** Emite tras guardar con éxito un cambio de «Apto para examen», para que la lista de al lado se ponga al día. */
  @Output() readonly aptoCambiado = new EventEmitter<{ alumnoId: number; deporte: string; apto: boolean }>();
  /** Emite cada vez que cambian las rallas desde la hoja (y el apto, si llega), para que la lista de al lado se ponga al día. */
  @Output() readonly rallasCambiadas = new EventEmitter<{ alumnoId: number; deporte: string; medias: number; apto?: boolean }>();

  /** Emite tras guardar una fecha de grado, con el apto que deja: cambia el tiempo en el grado de la lista de al lado. */
  @Output() readonly fechaGradoCambiada = new EventEmitter<{ alumnoId: number; deporte: string; apto: boolean }>();
  /** Emite los pagos vencidos releídos tras un cambio que puede tocarlos, para que la fila de al lado diga lo mismo. */
  @Output() readonly pagosCambiados = new EventEmitter<{ alumnoId: number; pagosVencidos: PagoVencido[] | null }>();

  readonly fechaCorta = fechaCorta;
  readonly mediasVisibles = mediasVisibles;
  readonly textoCuentaRallas = textoCuentaRallas;
  readonly enlaceTelefono = enlaceTelefono;
  readonly etiquetaContacto = etiquetaContacto;
  readonly hoy = hoyIso();
  readonly esqueletos = [0, 1, 2];
  readonly meses = mesesAsistencia();
  readonly diaCorto = diaCorto;
  readonly letraMotivo = letraMotivo;

  ficha: FichaAlumnoProfesor | null = null;
  /**
   * `?ex=1` (y `?grupo=`): alumno que ya no está en el grupo y solo tiene sus listas guardadas. Solo se ve su asistencia
   * (nombre y línea «Ya no está en este grupo»): la ficha, la salud y los pases darían 403 o 404, así que no se piden.
   */
  exAlumno = false;
  /** Nombre del ex alumno: llega por el estado de la navegación; sin él se busca en el resumen del grupo. */
  nombreEx = '';
  private grupoNombreEx = '';
  cargando = false;
  error: string | null = null;

  /** Deportes con una petición de apto en curso. */
  readonly cambiandoApto = new Set<string>();
  readonly ediciones = new Map<string, EdicionFecha>();
  /** Un pase en marcha (el diálogo abierto): impide abrir otro. */
  pasando = false;
  /** Deporte con la hoja de rallas abierta (decisión 514). */
  hojaRallas: string | null = null;
  /** Un paso o «Marcar apto» en vuelo: no se aceptan más toques hasta que acabe. */
  rallasEnCurso = false;

  readonly etiquetasDiscapacidad = TIPOS_DISCAPACIDAD;
  get tiposSalud() { return ORDEN_DISCAPACIDAD.filter(t => this.salud?.discapacidadTipos.includes(t)); }
  saludAbierta = false;
  cargandoSalud = false;
  salud: SaludAlumno | null = null;
  errorSalud: string | null = null;
  private peticionSalud: Subscription | null = null;
  private peticionFicha: Subscription | null = null;
  private peticionPagos: Subscription | null = null;
  private peticionAsistencia: Subscription | null = null;

  /** Asistencia del mes elegido en el grupo de origen. Un 404 (el alumno no es de ese grupo) oculta el bloque. */
  mesAsistencia = this.meses[0].valor;
  datosAsistencia: AsistenciaDeAlumno | null = null;
  cargandoAsistencia = false;
  errorAsistencia = false;
  sinAsistencia = false;

  constructor() {
    this.destruir.onDestroy(() => {
      this.peticionFicha?.unsubscribe();
      this.peticionPagos?.unsubscribe();
      this.peticionAsistencia?.unsubscribe();
      this.descartarSalud();
    });
  }

  /** ADMIN o MANAGER: su Mi caja no cobra, así que los pases se cobran en tesorería. */
  get esGestion(): boolean {
    const roles = this.auth.getRolesActuales();
    return roles.includes('ROLE_ADMIN') || roles.includes('ROLE_MANAGER');
  }

  get notaPase(): string {
    return this.esGestion ? NOTA_PASE_GESTION : NOTA_PASE;
  }

  ngOnInit(): void {
    if (!this.embebida) {
      // Pantalla propia: el alumno y el grupo salen de la ruta.
      this.alumnoId = Number(this.ruta.snapshot.paramMap.get('alumnoId'));
      const grupo = Number(this.ruta.snapshot.queryParamMap.get('grupo'));
      this.grupoOrigen = Number.isInteger(grupo) && grupo > 0 ? grupo : null;
      if (this.grupoOrigen && this.ruta.snapshot.queryParamMap.get('ex') === '1') {
        this.iniciarExAlumno();
        return;
      }
      this.cargar();
    }
  }

  ngOnChanges(cambios: SimpleChanges): void {
    if (this.embebida && cambios['alumnoId'] && this.alumnoId > 0) {
      this.ficha = null;
      this.hojaRallas = null;
      this.ediciones.clear();
      this.saludAbierta = false;
      this.descartarSalud();
      this.cargar();
    }
  }

  /** Modo ex alumno: solo la asistencia. El nombre sale del estado de la navegación o, sin él (enlace abierto aparte), del resumen. */
  private iniciarExAlumno(): void {
    this.exAlumno = true;
    const estado = (this.router.getCurrentNavigation()?.extras.state ?? (typeof history !== 'undefined' ? history.state : null)) as
      { nombre?: unknown; grupoNombre?: unknown } | null;
    this.nombreEx = typeof estado?.nombre === 'string' ? estado.nombre : '';
    this.grupoNombreEx = typeof estado?.grupoNombre === 'string' ? estado.grupoNombre : '';
    // Arranca en el mes de `?mes=` (el que se veía en el grupo); si no es uno de los doce de la lista, el actual.
    const mesPedido = this.ruta.snapshot.queryParamMap.get('mes');
    this.mesAsistencia = this.meses.find((m) => m.valor === mesPedido)?.valor ?? this.meses[0].valor;
    this.cargarAsistencia();
    // El resumen de ese mes dice si sigue en el grupo (`delGrupo`) y trae su nombre. Sin dato, se queda la vista ex.
    const mes = this.meses.find((m) => m.valor === this.mesAsistencia) ?? this.meses[0];
    this.asistencia
      .resumen('profesor', this.grupoOrigen!, mes.year, mes.month)
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe({
        next: (lista) => {
          const fila = lista.find((r) => r.alumnoId === this.alumnoId);
          if (fila?.delGrupo === true) {
            this.volverAFichaNormal();
          } else if (!this.nombreEx && fila) {
            this.nombreEx = nombreCompleto(fila.nombre, fila.apellidos);
          }
        },
        error: () => undefined,
      });
  }

  /** `?ex=1` de alguien que sigue en el grupo: su ficha de siempre, sin `ex` ni `mes` y sin dejar la URL falsa en el historial. */
  private volverAFichaNormal(): void {
    this.exAlumno = false;
    this.nombreEx = '';
    void this.router.navigate(['/mis-grupos/alumnos', this.alumnoId], { queryParams: { grupo: this.grupoOrigen }, replaceUrl: true });
    this.cargar();
  }

  get volver(): (string | number)[] {
    return this.grupoOrigen ? ['/mis-grupos', this.grupoOrigen] : ['/mis-grupos'];
  }

  get nombre(): string {
    return this.ficha ? nombreCompleto(this.ficha.nombre, this.ficha.apellidos) : '';
  }

  get gruposCompartidos(): string {
    return (this.ficha?.grupos ?? []).map((g) => g.nombre).join(', ');
  }

  /** Deportes de sus grupos (editables) y, aparte, los de solo lectura. */
  get deportesPropios(): DeporteDelAlumno[] {
    return (this.ficha?.deportes ?? []).filter((d) => d.deMisGrupos);
  }

  get deportesAjenos(): DeporteDelAlumno[] {
    return (this.ficha?.deportes ?? []).filter((d) => !d.deMisGrupos);
  }

  /** Grado con el nombre del catálogo («Blanco-amarillo») y su muestra de color; nulo sin grado. */
  gradoDe(d: DeporteDelAlumno): { texto: string; color1: string; color2: string | null; codigo: string } | null {
    if (!d.grado) {
      return null;
    }
    const grado = gradoFila(d.grado.codigo, d.deporte);
    return { texto: gradoParaFrase(grado), color1: grado.color1, color2: grado.color2, codigo: grado.codigo };
  }

  /** Miga al grupo de origen: su nombre si la ficha ya lo trae; si no, «Mis grupos». */
  get miga(): { texto: string; ruta: (string | number)[] } {
    if (this.exAlumno) {
      return { texto: this.grupoNombreEx || 'Grupo', ruta: this.volver };
    }
    const grupo = this.grupoOrigen ? (this.ficha?.grupos ?? []).find((g) => g.id === this.grupoOrigen) : undefined;
    return grupo ? { texto: grupo.nombre, ruta: this.volver } : { texto: 'Mis grupos', ruta: ['/mis-grupos'] };
  }

  get edad(): string {
    const edad = this.ficha?.edad;
    return edad === null || edad === undefined ? '' : edad === 1 ? '1 año' : `${edad} años`;
  }

  get iniciales(): string {
    return `${this.ficha?.nombre?.charAt(0) ?? ''}${this.ficha?.apellidos?.charAt(0) ?? ''}`;
  }

  get inicialesEx(): string {
    const [nombre = '', ...resto] = this.nombreEx.split(' ').filter(Boolean);
    return `${nombre.charAt(0)}${resto.length ? resto[0].charAt(0) : ''}`;
  }

  nombreContacto(c: ContactoAlumno): string {
    const nombre = nombreCompleto(c.nombre, c.apellidos);
    return nombre || (c.tipo === 'ALUMNO' ? this.nombre : 'Sin nombre');
  }

  cargar(): void {
    this.peticionFicha?.unsubscribe();
    this.cargando = true;
    this.error = null;
    this.peticionFicha = this.profesor
      .ficha(this.alumnoId)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: (ficha) => {
          this.ficha = ficha;
          this.cargada.emit(ficha);
        },
        error: (e) => (this.error = mensajeDelServidor(e, 'No se ha podido cargar la ficha.')),
      });
    this.cargarAsistencia();
  }

  /**
   * Tras un cambio que puede crear o borrar cargos: relee la ficha y de ella solo toma los pagos vencidos, para no pisar
   * un apto, unas rallas o una fecha que cambien mientras llega. No se deducen aquí: puede deber otro examen. Si falla,
   * se queda lo que había. Si entretanto se ha cargado otra ficha (o la misma otra vez), esa manda: la respuesta solo
   * vale para la fila de su alumno en la lista de al lado.
   */
  private releerPagos(alumnoId: number): void {
    if (this.destruir.destroyed) return;
    this.peticionPagos?.unsubscribe();
    const carga = this.peticionFicha;
    this.peticionPagos = this.profesor.ficha(alumnoId).subscribe({
      next: ({ pagosVencidos }) => {
        // `null` también vale (no se sabe); un API anterior no lo trae.
        if (pagosVencidos === undefined) return;
        if (this.ficha && this.alumnoId === alumnoId && this.peticionFicha === carga) {
          this.ficha = { ...this.ficha, pagosVencidos };
        }
        this.pagosCambiados.emit({ alumnoId, pagosVencidos });
      },
      error: () => undefined,
    });
  }

  // ------------------------------------------------------------------ asistencia

  /** Sin grupo de origen no hay a qué grupo preguntar: el bloque no se muestra. */
  get verAsistencia(): boolean { return !!this.grupoOrigen && (this.exAlumno || !this.sinAsistencia); }

  cargarAsistencia(): void {
    this.peticionAsistencia?.unsubscribe();
    this.datosAsistencia = null;
    this.errorAsistencia = false;
    this.sinAsistencia = false;
    if (!this.grupoOrigen) {
      return;
    }
    const mes = this.meses.find((m) => m.valor === this.mesAsistencia) ?? this.meses[0];
    this.cargandoAsistencia = true;
    this.peticionAsistencia = this.asistencia
      .deAlumno('profesor', this.grupoOrigen, this.alumnoId, mes.year, mes.month)
      .pipe(finalize(() => (this.cargandoAsistencia = false)))
      .subscribe({
        next: (datos) => (this.datosAsistencia = datos),
        error: (e) => {
          if (e instanceof HttpErrorResponse && e.status === 404) {
            this.sinAsistencia = true;
          } else {
            this.errorAsistencia = true;
          }
        },
      });
  }

  cambiarMesAsistencia(valor: string): void {
    this.mesAsistencia = valor;
    this.cargarAsistencia();
  }

  /** Dos clases el mismo día: la hora entra en el nombre de la celda. */
  etiquetaDia(dia: DiaAsistencia): string {
    const repetido = (this.datosAsistencia?.dias ?? []).filter((d) => d.fecha === dia.fecha).length > 1;
    const motivo = dia.estado === 'FALTA' && dia.motivo ? ` (${textoMotivo(dia.motivo).toLocaleLowerCase('es-ES')})` : '';
    const estado =
      dia.estado === 'PRESENTE' ? 'asistió' : dia.estado === 'FALTA' ? `faltó${motivo}` : dia.estado === 'FESTIVO' ? 'festivo' : 'sin lista';
    return diaLargo(dia.fecha) + (repetido ? ', ' + dia.horaInicio : '') + ': ' + estado;
  }

  // ------------------------------------------------------------------ apto

  conmutarApto(d: DeporteDelAlumno): void {
    if (!d.deMisGrupos || this.cambiandoApto.has(d.deporte)) {
      return;
    }
    this.cambiandoApto.add(d.deporte);
    const alumnoId = this.alumnoId;
    this.profesor
      .actualizarApto(this.alumnoId, d.deporte, !d.apto)
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => this.cambiandoApto.delete(d.deporte))
      )
      .subscribe({
        next: (actualizado) => {
          this.reemplazarDeporte(actualizado);
          this.aptoCambiado.emit({ alumnoId, deporte: actualizado.deporte, apto: actualizado.apto });
        },
        error: (e) => this.avisos.error(mensajeDelServidor(e, 'No se ha podido cambiar el apto.')),
      });
  }

  // ------------------------------------------------------------------ rallas hacia el examen (decisión 514)

  /** El grupo desde el que se abrió la ficha, si lo comparte: su disciplina es la única cuyas rallas se dan aquí. */
  private get grupoDeRallas(): GrupoCompartido | null {
    return this.grupoOrigen ? (this.ficha?.grupos ?? []).find((g) => g.id === this.grupoOrigen) ?? null : null;
  }

  /**
   * La punta abre la hoja solo en la disciplina del grupo, si quien pide puede cambiar rallas en él y se usan (con
   * grado y no PUM ni DAN). Las demás disciplinas, en solo lectura.
   */
  abreHoja(d: DeporteDelAlumno): boolean {
    const grupo = this.grupoDeRallas;
    return !!grupo?.puedeCambiarRallas && !!grupo.deporte && grupo.deporte === d.deporte && d.deMisGrupos
      && !!d.grado && mediasVisibles(d) !== null;
  }

  etiquetaCinto(d: DeporteDelAlumno): string {
    return `Rayas de ${this.nombre}: ${textoOcultoRallas(mediasVisibles(d) ?? 0)}`;
  }

  get deporteHoja(): DeporteDelAlumno | null {
    return this.hojaRallas === null ? null : (this.ficha?.deportes ?? []).find((d) => d.deporte === this.hojaRallas) ?? null;
  }

  subtituloHoja(d: DeporteDelAlumno): string {
    return [d.deporteNombre, this.gradoDe(d)?.texto].filter(Boolean).join(' · ');
  }

  abrirRallas(d: DeporteDelAlumno): void {
    if (!this.abreHoja(d)) return;
    this.hojaRallas = d.deporte;
  }

  cerrarRallas(): void {
    this.hojaRallas = null;
  }

  /** Un paso, guardado al momento y con vuelta atrás si falla (como en Pasar lista). */
  darPaso(paso: PasoRallas): void {
    const d = this.deporteHoja;
    const antes = d ? mediasVisibles(d) : null;
    const grupoId = this.grupoOrigen;
    const ficha = this.ficha;
    if (!d || !ficha || antes === null || !grupoId || this.rallasEnCurso) return;
    const deporte = d.deporte;
    const alumnoId = this.alumnoId;
    this.pasosRallas.darPaso({
      prefijo: 'profesor', grupoId, disciplina: d.deporteNombre ?? '', antes, apto: !!d.apto, paso, destruir: this.destruir,
      alumno: { id: this.alumnoId, nombre: ficha.nombre, apellidos: ficha.apellidos, genero: ficha.genero ?? null },
      poner: (medias, apto) => this.ponerRallas(deporte, medias, apto),
      alBorrar: () => this.releerPagos(alumnoId),
      enCurso: (valor) => (this.rallasEnCurso = valor),
    });
  }

  /** Con las 5 rallas: la hoja se cierra, se confirma y, si sale bien, queda apto (las rallas se quedan). */
  async marcarAptoDesdeHoja(): Promise<void> {
    const d = this.deporteHoja;
    const ficha = this.ficha;
    const grupoId = this.grupoOrigen;
    if (!d || !ficha || !grupoId || this.rallasEnCurso || mediasVisibles(d) !== MEDIAS_COMPLETAS) return;
    const deporte = d.deporte;
    // La hoja se cierra antes: el foco vuelve a la punta y la confirmación lo devuelve ahí al cerrarse.
    this.hojaRallas = null;
    this.cdr.detectChanges();
    await this.pasosRallas.confirmarApto({
      prefijo: 'profesor', grupoId, disciplina: d.deporteNombre ?? '',
      alumno: { id: this.alumnoId, nombre: ficha.nombre, apellidos: ficha.apellidos, genero: ficha.genero ?? null },
      poner: (medias, apto) => this.ponerRallas(deporte, medias, apto),
    });
  }

  /** Cambia las medias (y el apto) de un deporte de la ficha y avisa a la lista del grupo. */
  private ponerRallas(deporte: string, medias: number, apto?: boolean): void {
    if (!this.ficha) return;
    this.ficha = {
      ...this.ficha,
      deportes: this.ficha.deportes.map((d) =>
        d.deporte === deporte ? { ...d, mediasRallas: medias, ...(apto === undefined ? {} : { apto }) } : d),
    };
    this.rallasCambiadas.emit({ alumnoId: this.alumnoId, deporte, medias, ...(apto === undefined ? {} : { apto }) });
  }

  // ------------------------------------------------------------------ fecha de grado

  /** La edición de la fecha del deporte: el campo siempre está a la vista, con la fecha actual como valor inicial. */
  edicionDe(d: DeporteDelAlumno): EdicionFecha {
    let edicion = this.ediciones.get(d.deporte);
    if (!edicion) {
      edicion = { valor: d.fechaGrado ?? '', guardando: false, error: null };
      this.ediciones.set(d.deporte, edicion);
    }
    return edicion;
  }

  /** ¿Se ha tocado el campo? Entonces aparecen «Guardar» y «Cancelar». */
  fechaCambiada(d: DeporteDelAlumno): boolean {
    const edicion = this.ediciones.get(d.deporte);
    return !!edicion && (edicion.valor ?? '') !== (d.fechaGrado ?? '');
  }

  cancelarFecha(d: DeporteDelAlumno): void {
    this.ediciones.delete(d.deporte);
  }

  guardarFecha(d: DeporteDelAlumno): void {
    const edicion = this.ediciones.get(d.deporte);
    if (!edicion || edicion.guardando) {
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(edicion.valor)) {
      edicion.error = 'Elige una fecha.';
      return;
    }
    edicion.guardando = true;
    const alumnoId = this.alumnoId;
    edicion.error = null;
    this.profesor
      .actualizarFechaGrado(this.alumnoId, d.deporte, edicion.valor)
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (edicion.guardando = false))
      )
      .subscribe({
        next: (actualizado) => {
          this.reemplazarDeporte(actualizado);
          this.ediciones.delete(d.deporte);
          this.fechaGradoCambiada.emit({ alumnoId, deporte: actualizado.deporte, apto: actualizado.apto });
          this.releerPagos(alumnoId);
        },
        error: (e) => (edicion.error = mensajeDelServidor(e, 'No se ha podido guardar la fecha.')),
      });
  }

  // ------------------------------------------------------------------ pases

  /**
   * Grado al que pasa, para el texto del diálogo (con Rojo / Rojo bordado, lo elige la persona en el diálogo). En
   * kickboxing el grado ROJO es marrón: «Marrón o Marrón bordado».
   */
  private destinoPase(d: DeporteDelAlumno): string {
    if (d.pideRojoBordado) {
      const color = colorRojoDelPase(d);
      return `${color} o ${color} bordado`;
    }
    return d.siguienteGrado ? gradoParaFrase(gradoFila(d.siguienteGrado.codigo, d.deporte)) : '';
  }

  /**
   * «Proponer pase»: un diálogo del panel nuevo con «<alumno> · <deporte>», el tipo de pase (radios; sin radios si solo
   * hay uno), Rojo / Rojo bordado cuando se pide y la nota de hoy. La petición es la de la ficha de hoy:
   * `pasarGrado(alumno, deporte, tipo, pideRojoBordado && rojoBordado)`. Si falla, el diálogo sigue abierto con el error
   * en línea y se puede reintentar. El importe no se conoce antes de crear el cargo (ninguna llamada lo da), así que no
   * se muestra hasta el aviso posterior.
   */
  async proponerPase(d: DeporteDelAlumno): Promise<void> {
    const tipos = tiposDePase(d);
    if (!tipos.length || this.pasando) {
      return;
    }
    this.pasando = true;
    const alumnoId = this.alumnoId;
    const creado: { pase: PaseCreado | null } = { pase: null };
    const campos: CampoDialogo[] = [];
    if (tipos.length > 1) {
      campos.push({
        id: CAMPO_TIPO_PASE,
        tipo: 'pastillas',
        etiqueta: 'Tipo de pase',
        opciones: tipos.map((t) => ({ valor: t, texto: TEXTO_TIPO_PASE[t] })),
        valor: null,
      });
    }
    if (d.pideRojoBordado) {
      campos.push({
        id: CAMPO_GRADO_PASE,
        tipo: 'pastillas',
        etiqueta: 'Grado al que pasa',
        opciones: [
          { valor: 'rojo', texto: colorRojoDelPase(d) },
          { valor: ROJO_BORDADO, texto: `${colorRojoDelPase(d)} bordado` },
        ],
        valor: 'rojo',
      });
    }
    try {
      const resultado = await this.confirmacion.confirmar({
        titulo: 'Crear cargo del pase',
        mensaje: [{ fuerte: this.nombre }, ` · ${d.deporteNombre}`],
        bloques: [
          ...(tipos.length === 1 ? [{ tipo: 'parrafo' as const, partes: [`Pase ${TEXTO_TIPO_PASE[tipos[0]].toLowerCase()}.`] }] : []),
          { tipo: 'parrafo', partes: [`${d.grado ? gradoParaFrase(gradoFila(d.grado.codigo, d.deporte)) : ''} pasa a `, { fuerte: this.destinoPase(d) }, '.'] },
          { tipo: 'parrafo', partes: [this.notaPase] },
        ],
        campos: campos.length ? campos : undefined,
        accion: 'Crear cargo',
        accionOcupada: 'Creando cargo…',
        nombre: 'pase-profesor',
        comprobar: (valores) => {
          const tipo = (tipos.length === 1 ? tipos[0] : valores[CAMPO_TIPO_PASE]) as TipoPase | '';
          if (!tipo) {
            return { campo: CAMPO_TIPO_PASE, mensaje: 'Elige el tipo de pase.' };
          }
          return firstValueFrom(
            this.profesor.pasarGrado(alumnoId, d.deporte, tipo, d.pideRojoBordado && valores[CAMPO_GRADO_PASE] === ROJO_BORDADO)
          ).then(
            (pase) => {
              creado.pase = pase;
              return null;
            },
            (e) => ({ mensaje: mensajeDelServidor(e, 'No se ha podido crear el cargo del pase.') })
          );
        },
      });
      const pase = creado.pase;
      if (!resultado.confirmado || !pase) {
        return;
      }
      if (pase.deporte?.deporte) {
        this.reemplazarDeporte(pase.deporte);
      }
      this.releerPagos(alumnoId);
      this.avisos.exito(`Cargo creado · ${pase.cargo.concepto} · ${eur(pase.cargo.importe)}`, {
        texto: this.esGestion ? 'Ir a tesorería' : 'Ir a Mi caja',
        alPulsar: () => void this.router.navigate([this.esGestion ? '/tesoreriaCobros' : '/mi-caja']),
      });
    } finally {
      this.pasando = false;
    }
  }

  // ------------------------------------------------------------------ salud (D7-3)

  conmutarSalud(): void {
    if (this.saludAbierta) {
      this.saludAbierta = false;
      this.descartarSalud();
      return;
    }
    this.saludAbierta = true;
    this.pedirSalud();
  }

  pedirSalud(): void {
    this.peticionSalud?.unsubscribe();
    this.cargandoSalud = true;
    this.errorSalud = null;
    this.salud = null;
    this.peticionSalud = this.profesor
      .salud(this.alumnoId)
      .pipe(finalize(() => (this.cargandoSalud = false)))
      .subscribe({
        next: (salud) => (this.salud = salud),
        error: (e) => (this.errorSalud = mensajeDelServidor(e, 'No se han podido leer los datos de salud.')),
      });
  }

  private descartarSalud(): void {
    this.peticionSalud?.unsubscribe();
    this.peticionSalud = null;
    this.salud = null;
    this.errorSalud = null;
    this.cargandoSalud = false;
  }

  // ------------------------------------------------------------------ utilidades

  private reemplazarDeporte(actualizado: DeporteDelAlumno): void {
    if (!this.ficha) {
      return;
    }
    this.ficha = {
      ...this.ficha,
      deportes: this.ficha.deportes.map((d) => (d.deporte === actualizado.deporte ? actualizado : d)),
    };
  }
}
