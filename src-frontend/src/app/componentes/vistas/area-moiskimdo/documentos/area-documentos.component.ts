import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Observable } from 'rxjs';

import { Documento } from '../../../../interfaces/documento';
import { EscaparateHojaComponent } from '../../escaparate-moiskimdo/interior/escaparate-hoja.component';
import { AreaCabezaComponent } from '../comun/area-cabeza.component';
import { AreaService } from '../comun/area.service';
import { AreaAvisoMakiComponent } from '../comun/aviso-maki.component';
import { AreaCargandoComponent } from '../comun/esqueletos.component';
import { AreaSelectorPersonaComponent } from '../comun/selector-persona.component';
import { AreaVerMasComponent } from '../comun/ver-mas.component';
import {
  IconoDocumento,
  TipoLegible,
  esPrevisualizable,
  filasVisibles,
  iconoDocumento,
  tipoLegible,
} from '../logica/documentos';
import { DocumentosDescargaService } from './documentos-descarga.service';

/** Lo que pinta la hoja: esqueletos, aviso de error, vacío con Maki o la lista. */
type VistaDocumentos = 'cargando' | 'error' | 'vacio' | 'lista';

/** Una fila de la lista (`ul.documentos > li`). */
interface FilaDocumento {
  readonly documento: Documento;
  readonly tipo: TipoLegible;
  readonly icono: IconoDocumento;
  readonly ver: boolean;
  /** Llegó con «Ver más documentos»: aparece. */
  readonly nueva: boolean;
}

/** Algo atado a una persona: al elegir a otra se olvida solo (el «Ver más» y el fallo de una fila). */
interface DePersona<T> {
  readonly alumnoId: number;
  readonly valor: T;
}

/**
 * Pantalla Documentos (boceto fase3-bloque2, `section#pag-documentos`): «Documentos de Hugo» / «Tus documentos», el
 * selector de persona y una hoja con una fila por documento (icono, nombre, tipo legible, «Ver» solo en los
 * previsualizables y «Descargar» siempre). Con más de 8, «Viendo 8 de 13» y «Ver más documentos» (sin carga
 * automática, decisión W-X). Si abrir o descargar falla, el aviso va en la fila (`role="alert"`), nunca emergente.
 */
@Component({
  selector: 'app-area-documentos',
  standalone: true,
  imports: [
    AreaAvisoMakiComponent,
    AreaCabezaComponent,
    AreaCargandoComponent,
    AreaSelectorPersonaComponent,
    AreaVerMasComponent,
    EscaparateHojaComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './area-documentos.component.html',
  styleUrl: './area-documentos.component.scss',
})
export class AreaDocumentosComponent {
  readonly area = inject(AreaService);
  private readonly descarga = inject(DocumentosDescargaService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly titulo = computed(() => this.area.titulo('documentos'));

  private readonly alumnoId = computed(() => this.area.elegida()?.id ?? null);

  /** La carga de la persona elegida. Se pide fuera del seguimiento: la primera petición escribe en su propia señal. */
  private readonly carga = computed(() => {
    const id = this.alumnoId();
    return id === null ? null : untracked(() => this.area.documentos(id));
  });

  private readonly documentos = computed<readonly Documento[]>(() => {
    const estado = this.carga()?.estado();
    return estado?.estado === 'listo' ? estado.datos : [];
  });

  readonly vista = computed<VistaDocumentos>(() => {
    const personas = this.area.cargaPersonas();
    if (personas.estado !== 'listo') {
      return personas.estado;
    }
    const estado = this.carga()?.estado();
    if (!estado) {
      // Cuenta sin alumno vinculado: no hay de quién enseñar documentos.
      return 'vacio';
    }
    if (estado.estado !== 'listo') {
      return estado.estado;
    }
    return estado.datos.length ? 'lista' : 'vacio';
  });

  /** Desde qué fila se ve todo tras «Ver más documentos» (por persona). */
  private readonly verTodasDesde = signal<DePersona<number> | null>(null);
  /** Documento cuya acción ha fallado (por persona): su fila lleva el aviso. */
  private readonly fallo = signal<DePersona<number> | null>(null);

  private delElegido<T>(valor: DePersona<T> | null): T | null {
    return valor && valor.alumnoId === this.alumnoId() ? valor.valor : null;
  }

  readonly total = computed(() => this.documentos().length);
  readonly visibles = computed(() => filasVisibles(this.total(), this.delElegido(this.verTodasDesde()) !== null));

  readonly filas = computed<readonly FilaDocumento[]>(() => {
    const desde = this.delElegido(this.verTodasDesde());
    return this.documentos()
      .slice(0, this.visibles())
      .map((documento, i) => {
        const tipo = tipoLegible(documento.tipo, documento.nombre);
        return {
          documento,
          tipo,
          icono: iconoDocumento(tipo),
          ver: esPrevisualizable(documento.tipo),
          nueva: desde !== null && i >= desde,
        };
      });
  });

  readonly documentoFallido = computed(() => this.delElegido(this.fallo()));

  /**
   * La hoja «aparece» al cambiar de persona (A.1 punto 4); la primera no anima: llega con la página. Se alterna entre
   * dos clases con la misma animación para que vuelva a empezar en cada cambio sin rehacer la hoja.
   */
  readonly animarHoja = signal<'' | 'a' | 'b'>('');

  constructor() {
    // Al elegir a otra persona: se olvidan el «Ver más» y el fallo de la fila, y su hoja aparece.
    let anterior: number | null = null;
    effect(() => {
      const id = this.alumnoId();
      untracked(() => {
        if (anterior !== null && id !== null && id !== anterior) {
          this.verTodasDesde.set(null);
          this.fallo.set(null);
          this.animarHoja.update((v) => (v === 'a' ? 'b' : 'a'));
        }
        if (id !== null) {
          anterior = id;
        }
      });
    });
  }

  /**
   * «Volver a intentar»: pide otra vez lo que falló. El botón desaparece al recargar, así que el foco pasa al `h1` de la
   * pantalla (estable) en vez de perderse, como en Clases.
   */
  reintentar(): void {
    if (this.area.cargaPersonas().estado === 'error') {
      this.area.reintentarPersonas();
    } else {
      this.carga()?.reintentar();
    }
    this.host.nativeElement.querySelector<HTMLElement>('#h1-documentos')?.focus({ preventScroll: true });
  }

  ver(documento: Documento): void {
    this.accion(documento, (id) => this.descarga.ver(id, documento));
  }

  descargar(documento: Documento): void {
    this.accion(documento, (id) => this.descarga.descargar(id, documento));
  }

  /** «Ver más documentos»: enseña el resto y lleva el foco al primer botón de la primera fila nueva (boceto). */
  verMas(): void {
    const id = this.alumnoId();
    if (id === null) {
      return;
    }
    const antes = this.visibles();
    this.verTodasDesde.set({ alumnoId: id, valor: antes });
    afterNextRender(
      () => {
        const fila = this.host.nativeElement.querySelectorAll<HTMLElement>('ul.documentos > li')[antes];
        fila?.querySelector<HTMLButtonElement>('button')?.focus();
      },
      { injector: this.injector }
    );
  }

  private accion(documento: Documento, peticion: (alumnoId: number) => Observable<void>): void {
    const id = this.alumnoId();
    if (id === null) {
      return;
    }
    if (this.delElegido(this.fallo()) === documento.id) {
      this.fallo.set(null);
    }
    peticion(id).subscribe({
      error: () => this.fallo.set({ alumnoId: id, valor: documento.id }),
    });
  }
}
