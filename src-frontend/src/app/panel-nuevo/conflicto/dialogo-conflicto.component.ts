import {
  AfterViewChecked,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';

import { seguirAcento } from '../acento-escuela.directive';
import { BotonOcupadoComponent } from '../carga/boton-ocupado.component';
import { DialogoPlataformaComponent } from '../plataforma/dialogo-plataforma.component';
import type { Eleccion, Elecciones } from './comparar-edicion';
import type { ValorDeDato } from './conflicto-edicion.service';

export interface DatoEnConflicto {
  readonly clave: string;
  readonly etiqueta: string;
  readonly mio: ValorDeDato;
  readonly ahora: ValorDeDato;
}

export type VistaConflicto =
  | {
      readonly tipo: 'eleccion';
      readonly datos: readonly DatoEnConflicto[];
      readonly otrosCambios: boolean;
      /** Ya eligió y, mientras tanto, volvió a cambiar: se le dice por qué se le pregunta de nuevo. */
      readonly otraVez?: boolean;
    }
  /** No se pudo releer lo que guardó la otra persona. */
  | { readonly tipo: 'fallo' };

let siguienteId = 0;

/**
 * Ventana de la edición simultánea (pieza 5; boceto-aviso-conflicto.html, propuesta A): por cada dato que cambiaron las
 * dos personas, «Lo tuyo» o «Lo que hay ahora, de otra persona». Nada viene elegido. Solo pinta y pregunta: la lleva
 * `ConflictoEdicionService`.
 */
@Component({
  selector: 'pn-dialogo-conflicto',
  standalone: true,
  imports: [BotonOcupadoComponent, DialogoPlataformaComponent],
  templateUrl: './dialogo-conflicto.component.html',
  styleUrls: ['./dialogo-conflicto.component.scss'],
  host: { class: 'pn pn-capa' },
})
export class DialogoConflictoComponent implements OnChanges, AfterViewChecked {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly acento = seguirAcento();

  @Input({ required: true }) vista!: VistaConflicto;
  @Input({ required: true }) volver = '';
  @Input() guardando = false;
  @Input() releyendo = false;
  @Output() readonly guardar = new EventEmitter<Elecciones>();
  @Output() readonly reintentar = new EventEmitter<void>();
  @Output() readonly cerrar = new EventEmitter<void>();

  @ViewChild('inicio', { static: true }) private inicio!: ElementRef<HTMLElement>;

  readonly id = `pn-conflicto-${++siguienteId}`;
  readonly opciones: readonly { valor: Eleccion; quien: string }[] = [
    { valor: 'mio', quien: 'Lo tuyo' },
    { valor: 'ahora', quien: 'Lo que hay ahora, de otra persona' },
  ];
  elecciones: Record<string, Eleccion> = {};
  falta = '';
  private llevarAlInicio = false;

  get datos(): readonly DatoEnConflicto[] {
    return this.vista.tipo === 'eleccion' ? this.vista.datos : [];
  }

  get listo(): boolean {
    return this.vista.tipo === 'eleccion' && !this.primeroSinElegir;
  }

  private get primeroSinElegir(): DatoEnConflicto | undefined {
    return this.datos.find((dato) => !this.elecciones[dato.clave]);
  }

  ngOnChanges(cambios: SimpleChanges): void {
    const vista = cambios['vista'];
    if (!vista) {
      return;
    }
    // Otra ronda enseña otros valores: lo elegido antes no vale para ellos.
    this.elecciones = {};
    this.falta = '';
    this.llevarAlInicio = !vista.firstChange;
  }

  ngAfterViewChecked(): void {
    if (this.llevarAlInicio) {
      this.llevarAlInicio = false;
      this.inicio.nativeElement.focus({ preventScroll: true });
      this.inicio.nativeElement.scrollIntoView({ block: 'start' });
    }
  }

  elegir(clave: string, eleccion: Eleccion): void {
    this.elecciones[clave] = eleccion;
    this.falta = '';
  }

  alGuardar(): void {
    if (this.guardando || this.vista.tipo !== 'eleccion') {
      return;
    }
    const pendiente = this.primeroSinElegir;
    if (pendiente) {
      this.falta = `Elige una opción en «${pendiente.etiqueta}».`;
      const indice = this.datos.indexOf(pendiente);
      this.host.nativeElement.querySelector<HTMLElement>(`#${this.id}-${indice} input`)?.focus();
      return;
    }
    this.guardar.emit({ ...this.elecciones });
  }
}
