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
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';

import { CatalogoService } from '../../../../features/catalogo/catalogo.service';
import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';
import { EndpointsService } from '../../../../servicios/endpoints/endpoints.service';
import { EscaparateHojaComponent } from '../../escaparate-moiskimdo/interior/escaparate-hoja.component';
import { AreaCabezaComponent, imagenMaki } from '../comun/area-cabeza.component';
import { AreaService, EstadoCarga } from '../comun/area.service';
import { AreaAvisoMakiComponent } from '../comun/aviso-maki.component';
import { AreaCinturonComponent } from '../comun/cinturon.component';
import { AreaDeporteIconoComponent } from '../comun/deporte-icono.component';
import { AreaCargandoComponent } from '../comun/esqueletos.component';
import { AreaHojaInferiorComponent } from '../comun/hoja-inferior.component';
import { AreaSelectorPersonaComponent } from '../comun/selector-persona.component';
import { AreaVerMasComponent } from '../comun/ver-mas.component';
import { proximasConvocatorias, textoDiaMes } from '../logica/convocatorias';
import { TOPE_FILAS, filasVisibles } from '../logica/documentos';
import { FilaMaterial, filasMaterial, gruposMaterial } from '../logica/material';
import { nombreDeporteArea } from '../logica/nombre-deporte';
import { nombreGradoArea } from '../logica/nombre-grado';
import { segunGenero } from '../logica/numero';
import { mediasVisibles, textoAnimoRallitas } from '../logica/rallitas';
import { ArchivosMaterialService } from './archivos-material.service';
import { normalizarUrlsMaterial } from './material-urls';
import { AreaVisorMaterialComponent } from './visor-material.component';

/** Un grado listo para pintar: nombre del catálogo y colores del cinturón. */
interface GradoPintado {
  codigo: string;
  nombre: string;
  color1: string | null;
  color2: string | null;
}

/** Hoja «Para tu próximo cinturón» (boceto, `pintarCinturon`). */
interface VistaCinturon {
  deporte: string;
  nombreDeporte: string;
  actual: GradoPintado;
  /** Medias rallitas del cinturón de ahora; `null` sin rallitas (disciplina sin ellas, PUM/DAN o sin dato). */
  medias: number | null;
  /** El grado siguiente; `null` si no hay (último del catálogo) y `undefined` si no se sabe (el material falló). */
  siguiente: GradoPintado | null | undefined;
  /** «Examen el 23 de enero» si tiene convocatoria de ese deporte. */
  fechaExamen: string | null;
  /** «Apto» / «Apta» si es apto; si no, `null`. */
  apto: string | null;
  /** Frase de ánimo de rallitas (con «Ver mis rallitas»), solo si no es apto, hay rallitas y hay cinturón siguiente. */
  animo: string | null;
}

/** Lo que enseña el visor abierto: la fila, su posición (para el fallo y el foco) y el PDF ya descargado. */
interface VisorAbierto {
  fila: FilaMaterial;
  indice: number;
  blob: Blob | null;
}

/** Qué pinta la pantalla bajo la cabeza. */
type Vista = 'cargando' | 'error-personas' | 'error-deportes' | 'sin-deportes' | 'listo';

let siguiente = 0;

/**
 * Pantalla Examen del área de familias (boceto fase3-bloque4, pestaña `#examen`; plan A.5 y D «F5»).
 *
 * - Cabeza: «El examen de Hugo» / «Tu examen» con Maki «prepararse», el selector de persona y, con más de un deporte con
 *   material, los chips de deporte con su icono.
 * - «Para tu próximo cinturón»: los dos cinturones (el de ahora con sus rallitas → el siguiente), la fecha del examen,
 *   «Examen: Apto/Apta» o la frase de rallitas con «Ver mis rallitas». Sin siguiente, «Tu cinturón».
 * - «Material para preparar»: grupos Temario, Vídeos, Material de apoyo y repaso (`logica/material.ts`), 8 filas y
 *   «Ver más material»; el fallo al abrir o descargar se queda en la fila.
 * - Visor en la hoja inferior / diálogo de 760 px (Maki «explicar»): PDF privado o vídeo, «Descargar» solo el temario.
 *   El visor va en un `@defer`: pdf.js queda fuera del chunk de la pantalla.
 *
 * Deportes con material: activos, con grado y con material en el catálogo, el principal primero (como
 * `materiales-examen-user.component.ts`). Quien no tiene ninguno (Pilates, Defensa personal) ve el vacío (decisión
 * del propietario).
 */
@Component({
  selector: 'app-area-examen',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    EscaparateHojaComponent,
    AreaCabezaComponent,
    AreaSelectorPersonaComponent,
    AreaAvisoMakiComponent,
    AreaCargandoComponent,
    AreaDeporteIconoComponent,
    AreaHojaInferiorComponent,
    AreaVerMasComponent,
    AreaCinturonComponent,
    AreaVisorMaterialComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './area-examen.component.html',
  styleUrl: './area-examen.component.scss',
})
export class AreaExamenComponent {
  readonly area = inject(AreaService);
  private readonly catalogo = inject(CatalogoService);
  private readonly endpoints = inject(EndpointsService);
  private readonly archivos = inject(ArchivosMaterialService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Hoy (las convocatorias pasadas no cuentan). Reemplazable en los tests. */
  ahora: () => Date = () => new Date();

  readonly titulo = computed(() => this.area.titulo('examen'));
  readonly makiVisor = imagenMaki('explicar');
  /** Nombre del grupo de radios de deporte (único en la página). */
  readonly idDeporte = `examen-deporte-${++siguiente}`;
  readonly topeFilas = TOPE_FILAS;

  private readonly hoja = viewChild.required<AreaHojaInferiorComponent>('hojaVisor');

  // ───────── Cargas ─────────
  // `untracked`: pedir una carga la primera vez escribe su estado (`cargando`); no puede ocurrir dentro del `computed`.

  private readonly persona = computed(() => this.area.elegida());

  private readonly recursoDeportes = computed(() => {
    const p = this.persona();
    return p ? untracked(() => this.area.deportes(p.id)) : null;
  });

  private readonly recursoConvocatorias = computed(() => {
    const p = this.persona();
    return p ? untracked(() => this.area.convocatorias(p.id)) : null;
  });

  /** Deportes con material, el principal primero. */
  readonly deportes = computed<AlumnoDeporteDTO[]>(() => {
    const carga = this.recursoDeportes()?.estado();
    if (carga?.estado !== 'listo') return [];
    return carga.datos
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => !!item?.deporte && !!item.grado && item.activo !== false && this.catalogo.tieneMaterialExamen(item.deporte))
      .sort((a, b) => (!!a.item.principal === !!b.item.principal ? a.index - b.index : a.item.principal ? -1 : 1))
      .map(({ item }) => item);
  });

  /** El deporte que se pide con los chips; vuelve al primero al cambiar de persona (como el boceto). */
  private readonly deporteEscogido = linkedSignal<number | undefined, string | null>({
    source: () => this.persona()?.id,
    computation: () => null,
  });

  readonly deporte = computed<AlumnoDeporteDTO | null>(() => {
    const lista = this.deportes();
    return lista.find((d) => d.deporte === this.deporteEscogido()) ?? lista[0] ?? null;
  });

  private readonly recursoMaterial = computed(() => {
    const p = this.persona();
    const d = this.deporte();
    return p && d ? untracked(() => this.area.material(p.id, d.deporte)) : null;
  });

  readonly cargaMaterial = computed(() => this.recursoMaterial()?.estado() ?? null);

  /** El material con sus URL ya armadas (llegan sin normalizar). */
  private readonly material = computed(() => {
    const carga = this.cargaMaterial();
    const p = this.persona();
    const d = this.deporte();
    if (carga?.estado !== 'listo' || !p || !d) return null;
    return normalizarUrlsMaterial(carga.datos, p.id, d.deporte, this.endpoints);
  });

  readonly vista = computed<Vista>(() => {
    const personas = this.area.cargaPersonas();
    if (personas.estado === 'cargando') return 'cargando';
    if (personas.estado === 'error') return 'error-personas';
    if (!this.persona()) return 'sin-deportes';
    const deportes = this.recursoDeportes()?.estado();
    if (!deportes || deportes.estado === 'cargando') return 'cargando';
    if (deportes.estado === 'error') return 'error-deportes';
    if (!this.deporte()) return 'sin-deportes';
    if (this.cargaMaterial()?.estado === 'cargando' || this.recursoConvocatorias()?.estado().estado === 'cargando') {
      return 'cargando';
    }
    return 'listo';
  });

  /** Clave de lo que se ve: persona y deporte. Al cambiar, las hojas aparecen otra vez (boceto, `animar`). */
  readonly claveVista = computed(() => `${this.persona()?.id ?? ''}:${this.deporte()?.deporte ?? ''}`);

  // ───────── Hoja «Para tu próximo cinturón» ─────────

  readonly cinturon = computed<VistaCinturon | null>(() => {
    const d = this.deporte();
    if (!d) return null;
    const carga = this.cargaMaterial();
    const listo = carga?.estado === 'listo' ? carga.datos : null;
    const codigoActual = listo?.gradoActual || d.grado || '';
    const codigoSiguiente = carga?.estado === 'listo' ? (listo?.siguienteGrado ?? null) : undefined;
    const siguienteGrado =
      codigoSiguiente === undefined ? undefined : codigoSiguiente === null ? null : this.gradoPintado(d.deporte, codigoSiguiente);
    const medias = mediasVisibles({ grado: codigoActual, mediasRallas: d.mediasRallas, aplicaRallas: d.aplicaRallas });
    const genero = this.area.generoElegida();
    const apto = d.aptoParaExamen === true;
    return {
      deporte: d.deporte,
      nombreDeporte: nombreDeporteArea(d.deporte),
      actual: this.gradoPintado(d.deporte, codigoActual),
      medias,
      siguiente: siguienteGrado,
      fechaExamen: this.fechaExamen(d.deporte),
      apto: apto ? segunGenero(genero, 'Apto', 'Apta', 'Puede examinarse') : null,
      animo: !apto && medias !== null && siguienteGrado ? textoAnimoRallitas(medias, genero) : null,
    };
  });

  // ───────── Hoja «Material para preparar» ─────────

  readonly filas = computed(() => {
    const m = this.material();
    const d = this.deporte();
    const nombreSiguiente = m?.siguienteGrado && d ? (this.catalogo.grado(d.deporte, m.siguienteGrado)?.nombre ?? null) : null;
    return filasMaterial(m, nombreSiguiente);
  });

  /** «Ver más material» enseña el resto; vuelve a 8 al cambiar de persona o de deporte. */
  private readonly todas = linkedSignal<string, boolean>({ source: this.claveVista, computation: () => false });
  readonly visibles = computed(() => filasVisibles(this.filas().length, this.todas()));
  readonly grupos = computed(() => gruposMaterial(this.filas(), this.visibles()));

  /** Fila con el aviso «No se ha podido abrir…» (una a la vez, como el boceto). */
  readonly fallo = linkedSignal<string, number | null>({ source: this.claveVista, computation: () => null });
  /**
   * Fila cuyo PDF se está pidiendo para el visor (no se abre dos veces). Se olvida al cambiar de persona o de deporte:
   * la respuesta de antes se descarta (`ver`).
   */
  readonly abriendo = linkedSignal<string, number | null>({ source: this.claveVista, computation: () => null });

  // ───────── Visor ─────────

  readonly visor = signal<VisorAbierto | null>(null);
  /** «Descargar» del visor falló: el aviso va dentro del visor, que tapa la fila. */
  readonly falloEnVisor = signal(false);

  constructor() {
    let primera = true;
    effect(() => {
      this.claveVista();
      if (primera) {
        primera = false;
        return;
      }
      afterNextRender(() => this.reaparecer(), { injector: this.injector });
    });
  }

  elegirDeporte(deporte: string): void {
    this.deporteEscogido.set(deporte);
  }

  verMas(): void {
    const primeroNuevo = this.visibles();
    this.todas.set(true);
    afterNextRender(
      () => {
        const raiz = globalThis.document;
        const destino =
          raiz?.querySelector<HTMLElement>(`#hoja-material button[data-fila="${primeroNuevo}"]`) ??
          raiz?.getElementById(`fila-material-${primeroNuevo}`);
        destino?.focus();
      },
      { injector: this.injector }
    );
  }

  /**
   * «Ver»: el vídeo abre el visor al momento; el PDF se descarga antes (si falla, el aviso va en la fila). Si mientras
   * llega se cambia de persona o de deporte, la respuesta se descarta: ni visor ni aviso en lo que se ve ahora.
   */
  ver(fila: FilaMaterial, indice: number, origen: HTMLElement): void {
    if (this.abriendo() !== null || !fila.urlVer) return;
    this.fallo.set(null);
    if (fila.tipo === 'video') {
      this.abrirVisor({ fila, indice, blob: null }, origen);
      return;
    }
    const clave = this.claveVista();
    // También si se volvió a la misma vista: `abriendo` se olvidó al cambiar y ya no es esta fila.
    const vigente = () => this.claveVista() === clave && this.abriendo() === indice;
    this.abriendo.set(indice);
    this.archivos
      .blob(fila.urlVer)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          if (!vigente()) return;
          this.abriendo.set(null);
          this.abrirVisor({ fila, indice, blob }, origen);
        },
        error: () => {
          if (!vigente()) return;
          this.abriendo.set(null);
          this.fallo.set(indice);
        },
      });
  }

  /** «Descargar» (solo el temario), desde la fila o desde el visor. */
  descargar(fila: FilaMaterial, indice: number, desdeVisor: boolean): void {
    const url = fila.urlDescargar;
    if (!url) return;
    this.fallo.set(null);
    this.falloEnVisor.set(false);
    this.archivos
      .blob(url)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => this.archivos.guardar(blob, this.nombreDescarga(fila)),
        error: () => {
          if (this.archivos.esIOS()) {
            this.archivos.abrirDirecto(url);
          } else if (desdeVisor) {
            this.falloEnVisor.set(true);
          } else {
            this.fallo.set(indice);
          }
        },
      });
  }

  /** El vídeo no carga: se cierra el visor (el foco vuelve a «Ver») y el aviso queda en la fila. */
  alFallarVideo(): void {
    const abierto = this.visor();
    this.hoja().cerrar();
    if (abierto) this.fallo.set(abierto.indice);
  }

  alCerrarVisor(): void {
    this.visor.set(null);
    this.falloEnVisor.set(false);
  }

  /** Chips del deporte con el nombre del área («Kickboxing Light»), como Inicio y Clases (boceto 4). */
  nombreDeporte(codigo: string): string {
    return nombreDeporteArea(codigo);
  }

  reintentarDeportes(): void {
    this.recursoDeportes()?.reintentar();
  }

  reintentarMaterial(): void {
    this.recursoMaterial()?.reintentar();
  }

  /** ¿La fila lleva ese botón? (`logica/material.ts` decide las acciones). */
  incluye(fila: FilaMaterial, accion: 'ver' | 'descargar'): boolean {
    return fila.acciones.includes(accion);
  }

  /** Las hojas visibles repiten su aparición (0,24 s, la curva de entrada de la web); quietas con movimiento reducido. */
  private reaparecer(): void {
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    this.host.nativeElement.querySelectorAll<HTMLElement>('.rejilla-examen > app-escaparate-hoja').forEach((hoja) =>
      hoja.animate?.(
        [
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 240, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
      )
    );
  }

  private abrirVisor(abierto: VisorAbierto, origen: HTMLElement): void {
    this.falloEnVisor.set(false);
    this.visor.set(abierto);
    this.hoja().abrir(origen);
  }

  private gradoPintado(deporte: string, codigo: string): GradoPintado {
    const g = this.catalogo.grado(deporte, codigo);
    return { codigo, nombre: g?.nombre ? nombreGradoArea(g.nombre) : codigo, color1: g?.color1 ?? null, color2: g?.color2 ?? null };
  }

  private fechaExamen(deporte: string): string | null {
    const carga: EstadoCarga<unknown> | undefined = this.recursoConvocatorias()?.estado();
    if (carga?.estado !== 'listo') return null;
    const proxima = proximasConvocatorias(carga.datos as never, this.ahora()).find(
      (c) => (c.convocatoria.deporte ?? '').toUpperCase() === deporte.toUpperCase()
    );
    return proxima ? `Examen el ${textoDiaMes(proxima.fecha)}` : null;
  }

  /** «Temario para cinturón amarillo-naranja.pdf»: el título sin caracteres prohibidos y la extensión del fichero. */
  private nombreDescarga(fila: FilaMaterial): string {
    const base = fila.titulo.replace(/\s*\/\s*/g, '-').replace(/[\\:*?"<>|]/g, '-').trim() || 'Temario';
    const nombre = fila.documento?.fileName ?? '';
    const punto = nombre.lastIndexOf('.');
    const extension = punto > 0 && punto < nombre.length - 1 ? nombre.slice(punto + 1).toLowerCase() : 'pdf';
    return `${base}.${extension}`;
  }
}
