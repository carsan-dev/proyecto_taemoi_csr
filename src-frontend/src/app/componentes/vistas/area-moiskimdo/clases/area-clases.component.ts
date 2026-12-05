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

import { EscaparateHojaComponent } from '../../escaparate-moiskimdo/interior/escaparate-hoja.component';
import { EventoApi } from '../../escaparate-moiskimdo/eventos/eventos-escaparate';
import { EventosPublicosService } from '../../escaparate-moiskimdo/eventos/eventos-publicos.service';
import { AreaCabezaComponent } from '../comun/area-cabeza.component';
import { AreaService } from '../comun/area.service';
import { AreaAvisoMakiComponent } from '../comun/aviso-maki.component';
import { AreaDeporteIconoComponent } from '../comun/deporte-icono.component';
import { AreaCargandoComponent } from '../comun/esqueletos.component';
import { AreaSelectorPersonaComponent } from '../comun/selector-persona.component';
import { AreaVerMasComponent } from '../comun/ver-mas.component';
import { nombreDeporteArea } from '../logica/nombre-deporte';
import { DiaClasesSemana, semanaDeClases } from '../logica/turnos-semana';
import { FechaClases, proximasFechas } from './fechas-clases';

/** Fechas que se ven de entrada en «Próximas fechas»; el resto, tras «Ver más fechas». */
export const FECHAS_POR_TANDA = 5;

/** Lo que pinta la pantalla: esqueletos, aviso de error, vacío o las hojas. */
type VistaClases =
  | { readonly estado: 'cargando' }
  | { readonly estado: 'error' }
  | { readonly estado: 'vacio' }
  | { readonly estado: 'listo'; readonly dias: readonly DiaClasesSemana[]; readonly personaId: number };

/**
 * Pantalla Clases del área de familias (boceto fase3-bloque2, `section#pag-clases`).
 *
 * - «Esta semana»: un día por cada día con clase (igual en móvil y escritorio); en cada clase la hora, «Próxima» u «Hoy»
 *   en la siguiente desde ahora (la misma que «Tu próxima clase» de Inicio) y el icono, el deporte y el grupo.
 * - «Próximas fechas»: exámenes del alumno y eventos de la escuela; la hoja no sale si no hay fechas. Es secundaria: si
 *   sus datos fallan o tardan, la pantalla no se bloquea (sale lo que haya llegado; el boceto no dibuja error ahí).
 *   Enseña las 5 más cercanas y, si hay más, el contador y «Ver más fechas» (`AreaVerMasComponent`, como Documentos).
 * - Estados: cargando (esqueletos con `aria-busy`), vacío (Maki «descansar») y error (Maki «dudar» + «Volver a
 *   intentar»). Nunca avisos emergentes. No hay acciones sobre turnos (el boceto no dibuja ninguna).
 */
@Component({
  selector: 'app-area-clases',
  standalone: true,
  imports: [
    AreaCabezaComponent,
    AreaSelectorPersonaComponent,
    AreaAvisoMakiComponent,
    AreaCargandoComponent,
    AreaDeporteIconoComponent,
    AreaVerMasComponent,
    EscaparateHojaComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './area-clases.component.html',
  styleUrl: './area-clases.component.scss',
})
export class AreaClasesComponent {
  readonly area = inject(AreaService);
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly titulo = computed(() => this.area.titulo('clases'));

  /**
   * «Ahora» de la pantalla, al abrirla: marca «Próxima»/«Hoy» y deja fuera las fechas pasadas. No se refresca solo (la
   * pantalla se abre y se mira; al volver a ella se crea otra vez).
   */
  private readonly ahora = new Date();

  private readonly eventos = signal<readonly EventoApi[]>([]);

  /**
   * Cargas de la persona elegida. `AreaService` crea la carga (y escribe su estado) la primera vez que se pide: se pide
   * fuera del seguimiento del `computed`, que no admite escrituras.
   */
  private readonly turnos = computed(() => {
    const id = this.area.elegida()?.id;
    return id === undefined ? null : untracked(() => this.area.turnos(id));
  });
  private readonly convocatorias = computed(() => {
    const id = this.area.elegida()?.id;
    return id === undefined ? null : untracked(() => this.area.convocatorias(id));
  });

  readonly vista = computed<VistaClases>(() => {
    const personas = this.area.cargaPersonas();
    if (personas.estado !== 'listo') return { estado: personas.estado };
    const persona = this.area.elegida();
    const turnos = this.turnos();
    // Cuenta sin alumno vinculado: no hay clases que enseñar (el boceto no tiene otro texto para esto en Clases).
    if (!persona || !turnos) return { estado: 'vacio' };
    const carga = turnos.estado();
    if (carga.estado !== 'listo') return { estado: carga.estado };
    const dias = semanaDeClases(carga.datos, this.ahora);
    return dias.length ? { estado: 'listo', dias, personaId: persona.id } : { estado: 'vacio' };
  });

  readonly fechas = computed<readonly FechaClases[]>(() => {
    const carga = this.convocatorias()?.estado();
    const convocatorias = carga?.estado === 'listo' ? carga.datos : [];
    return proximasFechas(convocatorias, this.eventos(), this.ahora);
  });

  /** «Ver más fechas» pulsado; vuelve a la primera tanda al cambiar de persona. */
  private readonly todasLasFechas = linkedSignal<number | undefined, boolean>({
    source: () => this.area.elegida()?.id,
    computation: () => false,
  });

  readonly tandaFechas = FECHAS_POR_TANDA;
  readonly fechasVisibles = computed(() =>
    this.todasLasFechas() ? this.fechas().length : Math.min(this.fechas().length, FECHAS_POR_TANDA)
  );

  readonly dias = computed<readonly DiaClasesSemana[]>(() => {
    const vista = this.vista();
    return vista.estado === 'listo' ? vista.dias : [];
  });

  readonly nombreDeporte = nombreDeporteArea;

  private readonly rejilla = viewChild<ElementRef<HTMLElement>>('rejilla');
  private readonly injector = inject(Injector);

  constructor() {
    // Al cambiar de persona, las hojas visibles vuelven a entrar (`aparece` del boceto: 0,24 s, sube 6 px). Solo al
    // cambiar, no al llegar; quietas con movimiento reducido. Se anima la hoja que ya está, sin volver a crearla.
    const injector = inject(Injector);
    let anterior: number | null = null;
    effect(() => {
      const vista = this.vista();
      if (vista.estado !== 'listo') return;
      const cambia = anterior !== null && anterior !== vista.personaId;
      anterior = vista.personaId;
      if (cambia) afterNextRender(() => this.aparecer(), { injector });
    });


    // Los eventos son de la escuela, no del alumno: una sola petición. Si falla, la hoja sale solo con los exámenes.
    inject(EventosPublicosService)
      .lista()
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe({ next: (eventos) => this.eventos.set(eventos), error: () => undefined });
  }

  private aparecer(): void {
    const rejilla = this.rejilla()?.nativeElement;
    if (!rejilla || typeof rejilla.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    for (const hoja of Array.from(rejilla.children) as HTMLElement[]) {
      hoja.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], {
        duration: 240,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      });
    }
  }

  /** «Ver más fechas»: enseña el resto y lleva el foco a la primera fecha nueva (el botón desaparece). */
  verMasFechas(): void {
    const primeraNueva = this.fechasVisibles();
    this.todasLasFechas.set(true);
    afterNextRender(
      () => this.raiz.nativeElement.querySelectorAll<HTMLElement>('ul.fechas > li')[primeraNueva]?.focus(),
      { injector: this.injector }
    );
  }

  /**
   * «Volver a intentar»: pide otra vez lo que falló. El botón desaparece al recargar, así que el foco pasa al `h1` de la
   * pantalla (estable) en vez de perderse.
   */
  reintentar(): void {
    if (this.area.cargaPersonas().estado === 'error') {
      this.area.reintentarPersonas();
    } else {
      this.turnos()?.reintentar();
    }
    this.raiz.nativeElement.querySelector<HTMLElement>('#h1-clases')?.focus({ preventScroll: true });
  }
}
