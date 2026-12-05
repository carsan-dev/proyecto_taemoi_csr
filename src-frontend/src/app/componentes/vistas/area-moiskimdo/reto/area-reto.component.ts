import { NgTemplateOutlet } from '@angular/common';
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

import { CatalogoService } from '../../../../features/catalogo/catalogo.service';
import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';
import { RetoDiarioEstado } from '../../../../interfaces/reto-diario-estado';
import { RetoDiarioRankingGeneral } from '../../../../interfaces/reto-diario-ranking-general';
import { RetoDiarioRankingSemanal } from '../../../../interfaces/reto-diario-ranking-semanal';
import { EscaparateHojaComponent } from '../../escaparate-moiskimdo/interior/escaparate-hoja.component';
import { AreaCabezaComponent, PoseMaki, imagenMaki } from '../comun/area-cabeza.component';
import { AreaService, EstadoCarga } from '../comun/area.service';
import { AreaAvisoMakiComponent } from '../comun/aviso-maki.component';
import { AreaDeporteIconoComponent } from '../comun/deporte-icono.component';
import { AreaCargandoComponent } from '../comun/esqueletos.component';
import { AreaSelectorPersonaComponent } from '../comun/selector-persona.component';
import { PeriodoClasificacion, VistaClasificacion, vistaClasificacion } from '../logica/clasificacion';
import { nombreDeporteArea } from '../logica/nombre-deporte';
import { textoRacha } from '../logica/rallitas';
import { tituloYVolumenReto } from '../logica/reto-diario';
import { AreaAyudaRetoComponent } from './ayuda-reto.component';
import { RETO_DE_HOY } from './reto-de-hoy';

/** Lo que pinta la pantalla: esqueletos de las dos hojas, el aviso de error, la cuenta sin alumno o las hojas. */
type VistaReto = 'cargando' | 'error' | 'sin-persona' | 'listo';

/** Lo que pinta la hoja «Clasificación»: sus filas (también mientras se recargan), esqueleto de filas o el error. */
type EstadoClasif = 'cargando' | 'error' | 'listo';

type DatosClasif = RetoDiarioRankingSemanal | RetoDiarioRankingGeneral;

/** Algo atado a una persona (el fallo al guardar, el salto de Maki): se olvida al elegir a otra y al cambiar de día. */
interface DePersona<T> {
  readonly alumnoId: number;
  readonly valor: T;
}

let siguiente = 0;

/**
 * Pantalla Reto y clasificación (boceto fase3-bloque3, `section#pag-reto`; sin pestaña propia: la navegación marca
 * Inicio). «Volver a Inicio», «El reto de Hugo» / «Tu reto» y el selector de persona; debajo, dos hojas (desde 960 px,
 * el reto a la izquierda 5/12 y la clasificación a la derecha 7/12):
 *
 * - «Reto de hoy» (papel, una chincheta): Maki «animar» (pendiente), «celebrar» (hecho) o «descansar» (sin reto); el
 *   nombre y el volumen partidos del texto; «¿Cómo se hace?» (`AreaAyudaRetoComponent`); «Hecho» → «Hecho hoy» (recibe
 *   el foco y Maki salta una vez); la racha; el fallo al guardar junto al botón, nunca emergente. En la vista previa
 *   del panel «Hecho» no guarda: va con `aria-disabled`, sin texto nuevo.
 * - «Clasificación»: el deporte con su icono; «Esta semana» / «Mejor racha» y, con más de un deporte activo, sus chips
 *   (el principal primero, como hoy); 5 filas con el puesto de la API (empates con el puesto real), «Tú» o el nombre
 *   del hijo, su puesto aparte si no está entre los 5, el ánimo y «Viendo los 5 primeros de N». Vacía (Maki
 *   «esperar») o con error (Maki «dudar» y «Volver a intentar») dentro de la hoja.
 *
 * Al pulsar «Hecho», `AreaService.completarReto` deja el estado al día y vuelve a pedir las clasificaciones del alumno;
 * mientras llegan, la lista anterior sigue a la vista. Sin cuenta atrás ni recordatorio por correo (decisión W-X).
 */
@Component({
  selector: 'app-area-reto',
  standalone: true,
  imports: [
    AreaAvisoMakiComponent,
    AreaAyudaRetoComponent,
    AreaCabezaComponent,
    AreaCargandoComponent,
    AreaDeporteIconoComponent,
    AreaSelectorPersonaComponent,
    EscaparateHojaComponent,
    NgTemplateOutlet,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './area-reto.component.html',
  styleUrl: './area-reto.component.scss',
})
export class AreaRetoComponent {
  readonly area = inject(AreaService);
  private readonly catalogo = inject(CatalogoService);
  private readonly retoDeHoy = inject(RETO_DE_HOY);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly ayuda = viewChild(AreaAyudaRetoComponent);

  /** Ids únicos de los radios y del aviso de fallo. */
  readonly ids = `reto-${++siguiente}`;
  readonly idFallo = `${this.ids}-fallo`;

  readonly titulo = computed(() => this.area.titulo('reto'));

  private readonly alumnoId = computed(() => this.area.elegida()?.id ?? null);

  // ───────── Cargas ─────────
  // Se piden fuera del seguimiento: la primera petición escribe en su propia señal.

  private readonly cargaDeportes = computed(() => {
    const id = this.alumnoId();
    return id === null ? null : untracked(() => this.area.deportes(id));
  });

  private readonly cargaEstado = computed(() => {
    const id = this.alumnoId();
    return id === null ? null : untracked(() => this.area.estadoReto(id));
  });

  private readonly deportes = computed<readonly AlumnoDeporteDTO[]>(() => {
    const estado = this.cargaDeportes()?.estado();
    return estado?.estado === 'listo' ? estado.datos : [];
  });

  readonly vista = computed<VistaReto>(() => {
    const personas = this.area.cargaPersonas();
    if (personas.estado !== 'listo') {
      return personas.estado;
    }
    const deportes = this.cargaDeportes()?.estado();
    const estado = this.cargaEstado()?.estado();
    if (!deportes || !estado) {
      return 'sin-persona';
    }
    if (deportes.estado === 'error' || estado.estado === 'error') {
      return 'error';
    }
    if (deportes.estado === 'cargando' || estado.estado === 'cargando') {
      return 'cargando';
    }
    return 'listo';
  });

  // ───────── Hoja «Reto de hoy» ─────────

  private readonly estadoReto = computed<RetoDiarioEstado | null>(() => {
    const estado = this.cargaEstado()?.estado();
    return estado?.estado === 'listo' ? estado.datos : null;
  });

  /**
   * Texto del reto de hoy, elegido siempre con el id del alumno, sus deportes ya cargados y el día del área
   * (`AreaService.hoy`): a medianoche de Madrid cambia solo, aunque la pantalla siga abierta.
   */
  readonly textoReto = computed<string | null>(() => {
    const id = this.alumnoId();
    if (id === null || this.vista() !== 'listo') {
      return null;
    }
    return this.retoDeHoy(id, this.deportes(), this.area.hoy()) || null;
  });

  readonly partes = computed(() => {
    const texto = this.textoReto();
    return texto ? tituloYVolumenReto(texto) : null;
  });

  readonly hecho = computed(() => this.estadoReto()?.completadoHoy === true);
  readonly racha = computed(() => textoRacha(this.estadoReto()?.racha));

  readonly maki = computed<string>(() => {
    const pose: PoseMaki = !this.textoReto() ? 'descansar' : this.hecho() ? 'celebrar' : 'animar';
    return imagenMaki(pose);
  });

  /** Nombre del primer deporte activo, para «Buscar un vídeo» (como la app de hoy). */
  readonly nombreDeporteBusqueda = computed<string | null>(() => {
    const activo = this.deportes().find((d) => d?.activo !== false)?.deporte;
    return activo ? this.catalogo.etiquetaDisciplina(activo) : null;
  });

  /** Alumnos con «Hecho» en vuelo: el segundo clic de esa persona se ignora; el de otra persona guarda. */
  private readonly guardando = new Set<number>();
  /** Tras salir de la pantalla el guardado sigue, pero ya no se programa nada sobre la vista. */
  private destruido = false;
  private readonly fallo = signal<DePersona<true> | null>(null);
  private readonly celebracion = signal<DePersona<true> | null>(null);

  readonly falloAlGuardar = computed(() => this.fallo()?.alumnoId === this.alumnoId());
  readonly celebra = computed(() => this.celebracion()?.alumnoId === this.alumnoId());

  // ───────── Hoja «Clasificación» ─────────

  /** Deportes activos del alumno, el principal primero y sin repetir (como `obtenerDeportesActivosParaRanking`). */
  readonly deportesActivos = computed<readonly string[]>(() => {
    const ordenados = this.deportes()
      .map((d, indice) => ({ d, indice }))
      .filter(({ d }) => d?.activo !== false && typeof d?.deporte === 'string')
      .sort((a, b) => (!!a.d.principal === !!b.d.principal ? a.indice - b.indice : a.d.principal ? -1 : 1))
      .map(({ d }) => d.deporte.trim().toUpperCase())
      .filter((codigo) => codigo.length > 0);
    return Array.from(new Set(ordenados));
  });

  readonly periodo = signal<PeriodoClasificacion>('semana');
  private readonly deporteElegido = signal<string | null>(null);

  readonly deporte = computed<string | null>(() => {
    const activos = this.deportesActivos();
    const elegido = this.deporteElegido();
    return elegido && activos.includes(elegido) ? elegido : (activos[0] ?? null);
  });

  /** Chips y título del deporte con el nombre del área («Kickboxing Light»), como Inicio y Clases (boceto 3). */
  readonly nombreDeporte = nombreDeporteArea;

  /** Las dos clasificaciones del deporte se piden a la vez (como hoy): cambiar de pestaña no espera. */
  private readonly cargasClasif = computed(() => {
    const id = this.alumnoId();
    const deporte = this.deporte();
    if (id === null || deporte === null || this.vista() !== 'listo') {
      return null;
    }
    return untracked(() => ({
      semana: this.area.clasificacion(id, 'semanal', deporte),
      general: this.area.clasificacion(id, 'general', deporte),
    }));
  });

  private readonly cargaClasif = computed(() => this.cargasClasif()?.[this.periodo()] ?? null);
  private readonly claveClasif = computed(() => `${this.alumnoId()}:${this.deporte()}:${this.periodo()}`);

  /** Últimos datos de la clasificación que se ve: siguen a la vista mientras se recarga (tras «Hecho»). */
  private readonly datosClasif = linkedSignal<
    { clave: string; estado: EstadoCarga<DatosClasif> | null },
    { clave: string; datos: DatosClasif } | null
  >({
    source: () => ({ clave: this.claveClasif(), estado: (this.cargaClasif()?.estado() ?? null) as EstadoCarga<DatosClasif> | null }),
    computation: (fuente, anterior) => {
      if (fuente.estado?.estado === 'listo') {
        return { clave: fuente.clave, datos: fuente.estado.datos };
      }
      const previo = anterior?.value ?? null;
      return fuente.estado?.estado === 'cargando' && previo?.clave === fuente.clave ? previo : null;
    },
  });

  readonly estadoClasif = computed<EstadoClasif>(() => {
    const estado = this.cargaClasif()?.estado();
    if (estado?.estado === 'error') {
      return 'error';
    }
    return this.datosClasif() ? 'listo' : 'cargando';
  });

  readonly clasif = computed<VistaClasificacion | null>(() => {
    const datos = this.datosClasif()?.datos;
    const persona = this.area.elegida();
    if (!datos || !persona) {
      return null;
    }
    return vistaClasificacion(datos, this.periodo(), {
      esFamilia: !this.area.esCuentaPropia(),
      nombreAlumno: persona.nombre,
      genero: this.area.generoElegida(),
    });
  });

  readonly etiquetaPropia = computed(() => (this.area.esCuentaPropia() ? 'Tú' : (this.area.elegida()?.nombre ?? '')));

  readonly etiquetaLista = computed(() => {
    const deporte = this.deporte();
    const nombre = deporte ? this.nombreDeporte(deporte) : '';
    return `Clasificación de ${nombre}, ${this.periodo() === 'semana' ? 'esta semana' : 'mejor racha'}`;
  });

  // ───────── Movimiento ─────────

  /** Las dos hojas «aparecen» al cambiar de persona; la primera vez no (llegan con la página). Alterna dos clases. */
  readonly animarHojas = signal<'' | 'a' | 'b'>('');
  /** La lista «aparece» al cambiar de pestaña o de deporte. */
  readonly animarLista = signal<'' | 'a' | 'b'>('');

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destruido = true));
    let anterior: number | null = null;
    effect(() => {
      const id = this.alumnoId();
      untracked(() => {
        if (anterior !== null && id !== null && id !== anterior) {
          this.periodo.set('semana');
          this.deporteElegido.set(null);
          this.animarHojas.update((v) => (v === 'a' ? 'b' : 'a'));
          this.animarLista.set('');
          // El fallo al guardar y el salto de Maki son de la persona de antes: al volver a ella no reaparecen.
          this.fallo.set(null);
          this.celebracion.set(null);
        }
        if (id !== null) {
          anterior = id;
        }
      });
    });
    // Nuevo día (medianoche de Madrid): el fallo y el salto de ayer tampoco siguen.
    let diaAnterior: string | null = null;
    effect(() => {
      const dia = this.area.hoy();
      untracked(() => {
        if (diaAnterior !== null && dia !== diaAnterior) {
          this.fallo.set(null);
          this.celebracion.set(null);
        }
        diaAnterior = dia;
      });
    });
  }

  elegirPeriodo(periodo: PeriodoClasificacion): void {
    if (periodo !== this.periodo()) {
      this.periodo.set(periodo);
      this.animarLista.update((v) => (v === 'a' ? 'b' : 'a'));
    }
  }

  elegirDeporte(codigo: string): void {
    if (codigo !== this.deporte()) {
      this.deporteElegido.set(codigo);
      this.animarLista.update((v) => (v === 'a' ? 'b' : 'a'));
    }
  }

  /**
   * «Hecho»: guarda el reto de hoy. Si sale bien, «Hecho hoy» recibe el foco y Maki salta una vez; si falla, el aviso
   * va junto al botón y el botón sigue. En la vista previa no hace nada (y el servicio tampoco escribiría).
   */
  marcarHecho(): void {
    const id = this.alumnoId();
    if (id === null || this.area.soloLectura() || this.guardando.has(id)) {
      return;
    }
    this.guardando.add(id);
    this.fallo.set(null);
    // Sin cancelar al salir de la pantalla: el guardado debe llegar igualmente.
    this.area.completarReto(id).subscribe({
      next: () => {
        this.guardando.delete(id);
        if (this.destruido || this.alumnoId() !== id) {
          return; // otra persona a la vista (o ya fuera): ni salto ni foco
        }
        this.celebracion.set({ alumnoId: id, valor: true });
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('.reto-hecho')?.focus(), {
          injector: this.injector,
        });
      },
      error: () => {
        this.guardando.delete(id);
        if (!this.destruido) {
          this.fallo.set({ alumnoId: id, valor: true });
        }
      },
    });
  }

  /** «¿Cómo se hace?»: abre la hoja; al cerrarla, el foco vuelve a `origen`. */
  abrirAyuda(origen: HTMLElement): void {
    this.ayuda()?.abrir(origen);
  }

  reintentar(): void {
    if (this.area.cargaPersonas().estado === 'error') {
      this.area.reintentarPersonas();
      return;
    }
    for (const carga of [this.cargaDeportes(), this.cargaEstado()]) {
      if (carga?.estado().estado === 'error') {
        carga.reintentar();
      }
    }
  }

  reintentarClasif(): void {
    this.cargaClasif()?.reintentar();
  }
}
