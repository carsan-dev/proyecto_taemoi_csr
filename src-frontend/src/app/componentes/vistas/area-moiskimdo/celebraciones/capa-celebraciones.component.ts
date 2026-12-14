import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';

import { TipoCelebracion } from './celebraciones';
import { TextosMomento } from './momento-textos';

export interface MomentoVisible {
  readonly tipo: TipoCelebracion;
  readonly textos: TextosMomento;
}

/**
 * Capa fija a pantalla completa de las celebraciones (boceto `boceto-celebraciones`), colgada de `<body>`: el lienzo del
 * confeti y, mientras dura, el momento. El confeti va entre el papel y los textos, así que todo comparte plano. Solo
 * pinta el marcado; abrir, mover y cerrar es cosa de `director.ts`.
 */
@Component({
  selector: 'app-area-capa-celebraciones',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './capa-celebraciones.component.html',
  styleUrl: './capa-celebraciones.component.scss',
})
export class CapaCelebracionesComponent {
  readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly momento = signal<MomentoVisible | null>(null);
  readonly palabras = computed(() => this.momento()?.textos.titulo.split(' ') ?? []);

  readonly makiCumpleanos = 'assets/media/escaparate/maki-cumpleanos-3d-800.webp';
  readonly makiCinturon = 'assets/media/escaparate/maki-celebrar-3d-800.webp';
}
