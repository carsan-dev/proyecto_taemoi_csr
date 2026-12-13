import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { RequisitosGrado } from './requisitos-grado';

/**
 * Línea de requisitos del grado: «Tiempo» y «Apto/Apta» o «Listo/Lista», cada uno con su marca. El lector solo oye la
 * frase de `textoOculto`. Su sitio (rejilla, márgenes) lo pone quien la usa, sobre `pn-requisitos-grado`.
 */
@Component({
  selector: 'pn-requisitos-grado',
  standalone: true,
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './requisitos-grado.component.html',
  styleUrl: './requisitos-grado.component.scss',
})
export class RequisitosGradoComponent {
  readonly requisitos = input.required<RequisitosGrado>();
}
