import { DOCUMENT } from '@angular/common';
import { Component, ElementRef, Input, OnDestroy, OnInit, ViewEncapsulation, inject } from '@angular/core';

import { AcentoEscuelaDirective } from '../acento-escuela.directive';
import { AceptacionClaseGratis } from './aceptaciones-clase-gratis.service';
import { fechaMadrid, horaMadrid, numeroVale } from './clases-gratis-vista';
import { DetalleAceptacionComponent } from './detalle-aceptacion.component';

/** La clase que pone `imprimirJustificante` en `<body>` mientras dura la impresión. */
export const CLASE_IMPRIMIENDO = 'pn-imprime-justificante';

/**
 * La hoja limpia del justificante («Imprimir justificante», boceto aprobado): el mismo detalle que el panel lateral, sin
 * cabecera de la app, navegación, velo ni botones. Su elemento va directamente bajo `<body>` mientras existe; en pantalla
 * no se ve nunca y en papel solo se ve ella, y solo con `CLASE_IMPRIMIENDO` en `<body>` (un Ctrl+P normal imprime la
 * página como siempre). Sin encapsular: sus reglas de impresión tocan `<body>`.
 */
@Component({
  selector: 'pn-justificante-impresion',
  standalone: true,
  imports: [AcentoEscuelaDirective, DetalleAceptacionComponent],
  encapsulation: ViewEncapsulation.None,
  template: `
    <article class="pn pn-justificante" pnAcento aria-hidden="true">
      <h1 class="pn-justificante__titulo">Aceptación N.º {{ numeroVale(aceptacion.numero) }}</h1>
      <p class="pn-justificante__desc">Aceptada el {{ fechaMadrid(aceptacion.aceptadaEn) }} a las {{ horaMadrid(aceptacion.aceptadaEn) }}</p>
      <pn-detalle-aceptacion [aceptacion]="aceptacion" />
    </article>
  `,
  styles: `
    pn-justificante-impresion {
      display: none;
    }

    @media print {
      body.pn-imprime-justificante > *:not(pn-justificante-impresion) {
        display: none !important;
      }

      body.pn-imprime-justificante > pn-justificante-impresion {
        display: block;
      }

      body.pn-imprime-justificante {
        background: #fff !important;
      }

      .pn-justificante {
        max-width: 720px;
        margin: 0 auto;
        background: #fff;
        color: var(--pn-tinta);
        font: var(--pn-cuerpo);
      }

      .pn-justificante__titulo {
        margin: 0;
        font: 700 1.25rem/1.25 var(--pn-fuente-titulo);
        font-variant-numeric: tabular-nums;
      }

      .pn-justificante__desc {
        margin: 4px 0 18px;
        padding-bottom: 14px;
        border-bottom: 1px solid var(--pn-linea);
        font: var(--pn-secundario);
        color: var(--pn-tinta-2);
        font-variant-numeric: tabular-nums;
      }

      .pn-justificante blockquote,
      .pn-justificante section {
        break-inside: avoid;
      }
    }
  `,
})
export class JustificanteImpresionComponent implements OnInit, OnDestroy {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly documento = inject(DOCUMENT);

  @Input({ required: true }) aceptacion!: AceptacionClaseGratis;

  readonly numeroVale = numeroVale;
  readonly fechaMadrid = fechaMadrid;
  readonly horaMadrid = horaMadrid;

  ngOnInit(): void {
    this.documento.body.appendChild(this.elemento.nativeElement);
  }

  ngOnDestroy(): void {
    limpiarImpresionPendiente();
    this.elemento.nativeElement.remove();
  }
}

/** Limpieza de la impresión en curso (clase de `<body>` y `afterprint`), para no acumular listeners ni dejar la clase. */
let limpiezaPendiente: (() => void) | null = null;

/** Quita ya la clase de `<body>` y el `afterprint` de la impresión en curso, si la hay. */
export function limpiarImpresionPendiente(): void {
  limpiezaPendiente?.();
}

/**
 * Abre la hoja de impresión del navegador (también «Guardar como PDF») con solo el justificante: pone `CLASE_IMPRIMIENDO`
 * en `<body>` y la quita en `afterprint`, o en `ngOnDestroy` si ese evento no llega. No se quita al volver de `print()`:
 * en navegadores donde `print()` no bloquea (Chrome Android) el diálogo sigue abierto y la hoja se pintaría sin la clase.
 * Solo se quita al volver de `print()` si lanza una excepción. Siempre hay a lo sumo un `afterprint` pendiente.
 */
export function imprimirJustificante(documento: Document): void {
  const ventana = documento.defaultView;
  if (!ventana) {
    return;
  }
  limpiarImpresionPendiente();
  const cuerpo = documento.body;
  const quitar = () => {
    cuerpo.classList.remove(CLASE_IMPRIMIENDO);
    ventana.removeEventListener('afterprint', quitar);
    if (limpiezaPendiente === quitar) {
      limpiezaPendiente = null;
    }
  };
  limpiezaPendiente = quitar;
  cuerpo.classList.add(CLASE_IMPRIMIENDO);
  ventana.addEventListener('afterprint', quitar);
  try {
    ventana.print();
  } catch (error) {
    quitar();
    throw error;
  }
}
