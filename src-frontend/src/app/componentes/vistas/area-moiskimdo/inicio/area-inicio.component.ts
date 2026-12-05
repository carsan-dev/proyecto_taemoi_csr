import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { CatalogoService } from '../../../../features/catalogo/catalogo.service';
import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';
import { ConvocatoriaDTO } from '../../../../interfaces/convocatoria-dto';
import { MaterialExamenDTO } from '../../../../interfaces/material-examen';
import { RetoDiarioEstado } from '../../../../interfaces/reto-diario-estado';
import { IconoDeporte } from '../../escaparate-moiskimdo/deportes/deportes';
import { IconoDeporteComponent } from '../../escaparate-moiskimdo/deportes/icono-deporte.component';
import { EventosPublicosService } from '../../escaparate-moiskimdo/eventos/eventos-publicos.service';
import { EscaparateHojaComponent } from '../../escaparate-moiskimdo/interior/escaparate-hoja.component';
import { AreaCabezaComponent, imagenMaki } from '../comun/area-cabeza.component';
import { AreaService, EstadoCarga, Recurso, TurnoArea } from '../comun/area.service';
import { AreaAvisoMakiComponent } from '../comun/aviso-maki.component';
import { AreaCinturonComponent } from '../comun/cinturon.component';
import { AreaDeporteIconoComponent, identidadDeporte } from '../comun/deporte-icono.component';
import { AreaCargandoComponent } from '../comun/esqueletos.component';
import { AreaSelectorPersonaComponent } from '../comun/selector-persona.component';
import {
  proximasConvocatorias,
  textoDentroDe,
  textoFechaConvocatoria,
  textoMas,
  textoTeExaminasDe,
} from '../logica/convocatorias';
import { nombreDeporteArea } from '../logica/nombre-deporte';
import { nombreGradoArea } from '../logica/nombre-grado';
import { segunGenero } from '../logica/numero';
import { otrasClasesPorDeporte, proximaClase, textoCuandoClase } from '../logica/proxima-clase';
import {
  PiezaRallita,
  TiempoEnGrado,
  mediasVisibles,
  piezasRallitas,
  textoAnimoRallitas,
  textoLlevas,
  textoRacha,
  tiempoEnGrado,
} from '../logica/rallitas';
import { AreaAyudaRetoComponent } from '../reto/ayuda-reto.component';
import { RETO_DE_HOY } from '../reto/reto-de-hoy';
import {
  EventoConHora,
  EventoInicio,
  deportesDeInicio,
  eventosDeInicio,
  fechaCorta,
  fechaDeApi,
  masAntigua,
  textoAntiguedadDeporte,
  textoEnDeporte,
  textoEnLaEscuela,
} from './inicio-vista';

/** Lo que pinta la pantalla bajo la cabeza. */
type VistaInicio = 'cargando' | 'error' | 'vacio' | 'listo';

/** Hoja «Tu cinturón» de un deporte con grados. */
interface CinturonInicio {
  readonly tipo: 'cinturon';
  readonly codigo: string;
  readonly nombreDeporte: string;
  readonly grado: { codigo: string; nombre: string; color1: string | null; color2: string | null };
  /** Medias rallitas (0-10); `null` sin fila de rallitas (disciplina sin ellas, PUM/DAN o sin dato). */
  readonly medias: number | null;
  readonly piezas: readonly PiezaRallita[];
  readonly llevas: string | null;
  readonly animo: string | null;
  readonly tiempo: TiempoEnGrado | null;
  /** «Apto» / «Apta» si es apto para examen. */
  readonly apto: string | null;
  /** «Cinturón desde el 14/06/2026 · 2 años en la escuela» (lo que haya). */
  readonly secundario: string | null;
}

/** Hoja «Tu cinturón» de un deporte sin grados (Pilates): el deporte y su antigüedad. */
interface DeporteSinGrados {
  readonly tipo: 'deporte';
  readonly codigo: string;
  readonly nombreDeporte: string;
  /** «1 año y 3 meses». */
  readonly antiguedad: string | null;
  /** «02/10/2025». */
  readonly desde: string | null;
}

interface ExamenInicio {
  readonly cuando: string;
  readonly sub: string;
  readonly de: string | null;
  readonly apuntado: string;
  readonly mas: string | null;
  readonly otras: readonly { readonly clave: number; readonly deporte: string; readonly texto: string }[];
}

interface ClaseInicio {
  readonly cuando: string;
  readonly deporte: string;
  readonly grupo: string | null;
  readonly otras: readonly { readonly clave: string; readonly icono: IconoDeporte | null; readonly deporte: string; readonly cuando: string }[];
}

/** Algo atado a una persona (el fallo al guardar, el salto de Maki): se olvida al elegir a otra y al cambiar de día. */
interface DePersona {
  readonly alumnoId: number;
}

let siguiente = 0;

/**
 * Pantalla Inicio del área de familias (boceto fase3-bloque1, `section#pag-inicio`; plan A.2 y D «F1»).
 *
 * - Cabeza: «¡Hola!» a mano (familia) o «¡Hola, Lucía!» (cuenta propia), «El área de Hugo» / «Tu área», Maki «saludar» y
 *   el selector de persona.
 * - Rejilla (una columna; desde 960 px 7fr/5fr). Columna 1: «Tu cinturón» (o el deporte sin grados) y «Examen» (solo con
 *   convocatoria). Columna 2: «Tu próxima clase», «Reto de hoy» y «Próximos eventos».
 * - Estados: cargando (esqueletos con la forma de las hojas), error («Volver a intentarlo») y cuenta sin alumno. Nunca
 *   avisos emergentes.
 *
 * Las cargas del alumno (deportes, turnos, convocatorias y estado del reto) deciden la pantalla; los eventos son de la
 * escuela y secundarios: si fallan, su hoja no sale. Sin dato no se pinta el texto (rallitas, tiempo en el grado,
 * «Te examinas de», antigüedad): nunca se inventa.
 */
@Component({
  selector: 'app-area-inicio',
  standalone: true,
  imports: [
    RouterLink,
    AreaAvisoMakiComponent,
    AreaAyudaRetoComponent,
    AreaCabezaComponent,
    AreaCargandoComponent,
    AreaCinturonComponent,
    AreaDeporteIconoComponent,
    AreaSelectorPersonaComponent,
    EscaparateHojaComponent,
    IconoDeporteComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './area-inicio.component.html',
  styleUrl: './area-inicio.component.scss',
})
export class AreaInicioComponent {
  readonly area = inject(AreaService);
  private readonly catalogo = inject(CatalogoService);
  private readonly retoDeHoy = inject(RETO_DE_HOY);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly ayuda = viewChild(AreaAyudaRetoComponent);
  private readonly rejilla = viewChild<ElementRef<HTMLElement>>('rejilla');

  /** Ids únicos (radios de deporte y aviso de fallo del reto). */
  readonly ids = `inicio-${++siguiente}`;
  readonly idFallo = `${this.ids}-fallo`;

  /**
   * «Ahora» de la pantalla: próxima clase, «Dentro de N días», eventos desde hoy y «en la escuela». Se toma al abrirla y
   * otra vez al cambiar el día del área (`AreaService.hoy`, medianoche de Madrid).
   */
  private readonly ahora = computed(() => {
    this.area.hoy();
    return new Date();
  });

  readonly titulo = computed(() => this.area.titulo('inicio'));
  readonly makiReto = imagenMaki('animar');

  /** «¡Hola!» en familia; «¡Hola, Lucía!» si la ficha es la de la propia cuenta (con el nombre corto de la cuenta). */
  readonly saludo = computed(() => {
    const persona = this.area.elegida();
    if (!persona || !this.area.esCuentaPropia()) return '¡Hola!';
    const nombre = (this.area.nombreCuenta() ?? persona.nombre ?? '').trim();
    return nombre ? `¡Hola, ${nombre}!` : '¡Hola!';
  });

  private readonly alumnoId = computed(() => this.area.elegida()?.id ?? null);

  // ───────── Cargas ─────────
  // Se piden fuera del seguimiento: la primera petición escribe en su propia señal.

  private readonly cargaDeportes = computed(() => {
    const id = this.alumnoId();
    return id === null ? null : untracked(() => this.area.deportes(id));
  });
  private readonly cargaTurnos = computed(() => {
    const id = this.alumnoId();
    return id === null ? null : untracked(() => this.area.turnos(id));
  });
  private readonly cargaConvocatorias = computed(() => {
    const id = this.alumnoId();
    return id === null ? null : untracked(() => this.area.convocatorias(id));
  });
  /** Depende también del día: tras medianoche se pide otra vez (si el servicio lo dio por caducado) y no queda el de ayer. */
  private readonly cargaEstadoReto = computed(() => {
    const id = this.alumnoId();
    this.area.hoy();
    return id === null ? null : untracked(() => this.area.estadoReto(id));
  });

  readonly vista = computed<VistaInicio>(() => {
    const personas = this.area.cargaPersonas();
    if (personas.estado !== 'listo') return personas.estado;
    const cargas = [this.cargaDeportes(), this.cargaTurnos(), this.cargaConvocatorias(), this.cargaEstadoReto()];
    if (cargas.some((c) => c === null)) return 'vacio';
    const estados = cargas.map((c) => c!.estado().estado);
    if (estados.includes('error')) return 'error';
    if (estados.includes('cargando')) return 'cargando';
    return 'listo';
  });

  private readonly deportes = computed<readonly AlumnoDeporteDTO[]>(() => datos(this.cargaDeportes()?.estado()) ?? []);
  private readonly turnos = computed<readonly TurnoArea[]>(() => datos(this.cargaTurnos()?.estado()) ?? []);
  private readonly convocatorias = computed<readonly ConvocatoriaDTO[]>(
    () => datos(this.cargaConvocatorias()?.estado()) ?? []
  );
  private readonly estadoReto = computed<RetoDiarioEstado | null>(() => datos(this.cargaEstadoReto()?.estado()) ?? null);

  // ───────── Hoja «Tu cinturón» ─────────

  /** Deportes activos, el principal primero: los chips (con más de uno) y el deporte de la hoja. */
  readonly deportesActivos = computed(() => deportesDeInicio(this.deportes()));

  /** El deporte de los chips; vuelve al primero al cambiar de persona (boceto: `idxDeporte = 0`). */
  private readonly deporteEscogido = linkedSignal<number | null, string | null>({
    source: this.alumnoId,
    computation: () => null,
  });

  readonly deporte = computed<AlumnoDeporteDTO | null>(() => {
    const lista = this.deportesActivos();
    return lista.find((d) => d.deporte === this.deporteEscogido()) ?? lista[0] ?? null;
  });

  readonly nombreDeporte = nombreDeporteArea;

  readonly cinturon = computed<CinturonInicio | DeporteSinGrados | null>(() => {
    const d = this.deporte();
    if (!d) return null;
    const genero = this.area.generoElegida();
    const nombreDeporte = nombreDeporteArea(d.deporte);
    if (!d.grado || this.catalogo.sinGrados(d.deporte)) {
      const desde = fechaDeApi(d.fechaAltaInicial ?? d.fechaAlta);
      return {
        tipo: 'deporte',
        codigo: d.deporte,
        nombreDeporte,
        antiguedad: textoAntiguedadDeporte(desde, this.ahora(), genero),
        desde: fechaCorta(desde),
      };
    }
    const g = this.catalogo.grado(d.deporte, d.grado);
    const medias = mediasVisibles(d);
    const meses = d.mesesParaCumplirTiempo ?? (d.cumpleTiempo === true ? 0 : null);
    const desdeGrado = fechaCorta(fechaDeApi(d.fechaGrado));
    // El principal (el primero de los chips) cuenta la escuela; los demás, su propio alta (boceto: «1 año en Kickboxing Light»).
    const antiguedad =
      d === this.deportesActivos()[0]
        ? textoEnLaEscuela(masAntigua(this.deportes().map((x) => x?.fechaAltaInicial ?? x?.fechaAlta)), this.ahora(), genero)
        : textoEnDeporte(fechaDeApi(d.fechaAltaInicial ?? d.fechaAlta), this.ahora(), genero, nombreDeporte);
    const secundario = [desdeGrado ? `Cinturón desde el ${desdeGrado}` : null, antiguedad].filter(Boolean).join(' · ');
    return {
      tipo: 'cinturon',
      codigo: d.deporte,
      nombreDeporte,
      grado: { codigo: d.grado, nombre: g?.nombre ? nombreGradoArea(g.nombre) : d.grado, color1: g?.color1 ?? null, color2: g?.color2 ?? null },
      medias,
      piezas: medias === null ? [] : piezasRallitas(medias),
      llevas: textoLlevas(medias),
      animo: textoAnimoRallitas(medias, genero),
      tiempo: tiempoEnGrado(meses),
      apto: d.aptoParaExamen === true ? segunGenero(genero, 'Apto', 'Apta', 'Puede examinarse') : null,
      secundario: secundario || null,
    };
  });

  // ───────── Hoja «Examen» ─────────

  /**
   * Material de examen de cada deporte con convocatoria (`AreaService.material`, en caché y compartido con Examen): su
   * `siguienteGrado` lo calcula la API con la edad del alumno. Se pide solo si tiene grado en ese deporte.
   */
  private readonly cargasMaterial = computed<ReadonlyMap<string, Recurso<MaterialExamenDTO>>>(() => {
    const id = this.alumnoId();
    const cargas = new Map<string, Recurso<MaterialExamenDTO>>();
    if (id === null || this.vista() !== 'listo') return cargas;
    for (const { convocatoria } of proximasConvocatorias(this.convocatorias(), this.ahora())) {
      const deporte = this.inscripcion(convocatoria.deporte)?.deporte;
      if (deporte && this.inscripcion(deporte)?.grado && !cargas.has(deporte)) {
        cargas.set(deporte, untracked(() => this.area.material(id, deporte)));
      }
    }
    return cargas;
  });

  readonly examen = computed<ExamenInicio | null>(() => {
    const ahora = this.ahora();
    const [primera, ...otras] = proximasConvocatorias(this.convocatorias(), ahora);
    if (!primera) return null;
    const varios = this.deportesActivos().length > 1;
    const deporte = primera.convocatoria.deporte;
    return {
      // Solo la fecha, sin hora (decisión del propietario: la convocatoria no guarda la hora).
      cuando: textoFechaConvocatoria(primera.fecha),
      sub: `${textoDentroDe(primera.fecha, ahora)}${varios ? ` · ${nombreDeporteArea(deporte)}` : ''}`,
      de: this.teExaminasDe(deporte),
      apuntado: segunGenero(this.area.generoElegida(), 'Apuntado', 'Apuntada', 'Inscripción hecha'),
      mas: otras.length ? textoMas(otras.length) : null,
      otras: otras.map((o) => {
        const de = this.teExaminasDe(o.convocatoria.deporte);
        return {
          clave: o.convocatoria.id,
          deporte: nombreDeporteArea(o.convocatoria.deporte),
          texto: `${textoFechaConvocatoria(o.fecha)}${de ? ` · ${de}` : ''}`,
        };
      }),
    };
  });

  // ───────── Hoja «Tu próxima clase» ─────────

  readonly clase = computed<ClaseInicio | null>(() => {
    const turnos = this.turnos();
    const ahora = this.ahora();
    const p = proximaClase(turnos, ahora);
    if (!p) return null;
    const grupo = (p.turno as TurnoArea).grupoNombre?.trim() || null;
    return {
      cuando: textoCuandoClase(p, ahora),
      deporte: nombreDeporteArea(p.deporte),
      grupo,
      otras: otrasClasesPorDeporte(turnos, ahora).map((o) => ({
        clave: `${o.turno.id}`,
        icono: identidadDeporte(o.deporte)?.icono ?? null,
        deporte: nombreDeporteArea(o.deporte) || ((o.turno as TurnoArea).grupoNombre ?? '').trim(),
        cuando: textoCuandoClase(o, ahora, true),
      })),
    };
  });

  // ───────── Hoja «Reto de hoy» ─────────

  /**
   * Texto del reto de hoy (también en Pilates, decisión del propietario) para el día del área (`AreaService.hoy`): a
   * medianoche de Madrid cambia solo. La hoja solo se oculta si no hay reto.
   */
  readonly textoReto = computed<string | null>(() => {
    const id = this.alumnoId();
    if (id === null || this.vista() !== 'listo') return null;
    return this.retoDeHoy(id, this.deportes(), this.area.hoy()) || null;
  });

  readonly hecho = computed(() => this.estadoReto()?.completadoHoy === true);
  readonly racha = computed(() => textoRacha(this.estadoReto()?.racha));

  /** Nombre del primer deporte activo, para «Buscar un vídeo» (como la app de hoy y la pantalla Reto). */
  readonly nombreDeporteBusqueda = computed<string | null>(() => {
    const activo = this.deportes().find((d) => d?.activo !== false)?.deporte;
    return activo ? this.catalogo.etiquetaDisciplina(activo) : null;
  });

  /** Alumnos con «Hecho» en vuelo: el segundo clic de esa persona se ignora; el de otra persona guarda. */
  private readonly guardando = new Set<number>();
  /** Tras salir de la pantalla el guardado sigue, pero ya no se programa nada sobre la vista. */
  private destruido = false;
  private readonly fallo = signal<DePersona | null>(null);
  private readonly celebracion = signal<DePersona | null>(null);

  readonly falloAlGuardar = computed(() => this.fallo()?.alumnoId === this.alumnoId());
  readonly celebra = computed(() => this.celebracion()?.alumnoId === this.alumnoId());

  // ───────── Hoja «Próximos eventos» ─────────

  private readonly listaEventos = signal<readonly EventoConHora[]>([]);
  readonly eventos = computed<readonly EventoInicio[]>(() => eventosDeInicio(this.listaEventos(), this.ahora()));

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => (this.destruido = true));

    // Al elegir a otra persona o cambiar de día, el fallo al guardar y el salto de Maki de antes no siguen.
    let personaAnterior: number | null = null;
    let diaAnterior: string | null = null;
    effect(() => {
      const id = this.alumnoId();
      const dia = this.area.hoy();
      untracked(() => {
        const otraPersona = personaAnterior !== null && id !== null && id !== personaAnterior;
        const otroDia = diaAnterior !== null && dia !== diaAnterior;
        if (otraPersona || otroDia) {
          this.fallo.set(null);
          this.celebracion.set(null);
        }
        if (id !== null) personaAnterior = id;
        diaAnterior = dia;
      });
    });

    // Al cambiar de persona, las hojas visibles vuelven a entrar (`aparece` del boceto: 0,24 s, sube 6 px). Solo al
    // cambiar, no al llegar; quietas con movimiento reducido.
    let anterior: number | null = null;
    effect(() => {
      const id = this.alumnoId();
      if (this.vista() !== 'listo' || id === null) return;
      const cambia = anterior !== null && anterior !== id;
      anterior = id;
      if (cambia) afterNextRender(() => this.aparecer(), { injector: this.injector });
    });

    // Los eventos son de la escuela, no del alumno: una sola petición. Si falla, la hoja no sale.
    inject(EventosPublicosService)
      .lista()
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe({ next: (eventos) => this.listaEventos.set(eventos), error: () => undefined });
  }

  elegirDeporte(codigo: string): void {
    this.deporteEscogido.set(codigo);
  }

  /**
   * «Hecho»: guarda el reto de hoy (como la pantalla Reto). Si sale bien, «Hecho hoy» recibe el foco y Maki salta una
   * vez; si falla, el aviso va junto al botón y el botón sigue. Si al llegar la respuesta se ve a otra persona, ni foco
   * ni salto. En la vista previa del panel no hace nada.
   */
  marcarHecho(): void {
    const id = this.alumnoId();
    if (id === null || this.area.soloLectura() || this.guardando.has(id)) return;
    this.guardando.add(id);
    if (this.fallo()?.alumnoId === id) this.fallo.set(null);
    // Sin cancelar al salir de la pantalla: el guardado debe llegar igualmente.
    this.area.completarReto(id).subscribe({
      next: () => {
        this.guardando.delete(id);
        if (this.destruido || this.alumnoId() !== id) return;
        this.celebracion.set({ alumnoId: id });
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('.reto-hecho')?.focus(), {
          injector: this.injector,
        });
      },
      error: () => {
        this.guardando.delete(id);
        if (!this.destruido) this.fallo.set({ alumnoId: id });
      },
    });
  }

  /** Maki ya ha saltado: se quita la señal para que no vuelva a saltar al volver a esta persona. */
  finCelebracion(): void {
    this.celebracion.set(null);
  }

  /** «¿Cómo se hace?»: abre la hoja; al cerrarla, el foco vuelve a `origen`. */
  abrirAyuda(origen: HTMLElement): void {
    this.ayuda()?.abrir(origen);
  }

  /**
   * «Volver a intentarlo»: pide otra vez lo que falló. El botón desaparece al recargar, así que el foco pasa al `h1`
   * (estable) en vez de perderse.
   */
  reintentar(): void {
    if (this.area.cargaPersonas().estado === 'error') {
      this.area.reintentarPersonas();
    } else {
      for (const carga of [this.cargaDeportes(), this.cargaTurnos(), this.cargaConvocatorias(), this.cargaEstadoReto()]) {
        if (carga?.estado().estado === 'error') carga.reintentar();
      }
    }
    this.host.nativeElement.querySelector<HTMLElement>('#h1-inicio')?.focus({ preventScroll: true });
  }

  /** La inscripción del alumno en ese deporte (sin distinguir mayúsculas). */
  private inscripcion(deporte: string | null | undefined): AlumnoDeporteDTO | undefined {
    const codigo = (deporte ?? '').toUpperCase();
    return this.deportes().find((d) => (d?.deporte ?? '').toUpperCase() === codigo);
  }

  /**
   * «cinturón naranja»: el `siguienteGrado` del material de examen de ese deporte con su nombre del catálogo. Mientras
   * carga, si falla o si no trae siguiente grado, `null`: la línea no sale (no es un error de la pantalla).
   */
  private teExaminasDe(deporte: string | null | undefined): string | null {
    const codigo = this.inscripcion(deporte)?.deporte;
    const carga = codigo ? this.cargasMaterial().get(codigo)?.estado() : undefined;
    const siguiente = carga?.estado === 'listo' ? carga.datos?.siguienteGrado : null;
    return codigo && siguiente ? textoTeExaminasDe(this.catalogo.grado(codigo, siguiente)?.nombre) : null;
  }

  private aparecer(): void {
    const rejilla = this.rejilla()?.nativeElement;
    if (!rejilla || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    rejilla.querySelectorAll<HTMLElement>('app-escaparate-hoja').forEach((hoja) =>
      hoja.animate?.([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], {
        duration: 240,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      })
    );
  }
}

/** Los datos de una carga lista; `undefined` mientras carga, con error o sin carga. */
function datos<T>(estado: EstadoCarga<T> | undefined): T | undefined {
  return estado?.estado === 'listo' ? estado.datos : undefined;
}
