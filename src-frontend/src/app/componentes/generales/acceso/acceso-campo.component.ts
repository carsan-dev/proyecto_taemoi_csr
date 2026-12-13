import { ChangeDetectionStrategy, Component, ElementRef, computed, input, model, viewChild } from '@angular/core';

import { AccesoIconoComponent } from './acceso-icono.component';
import { sincronizarValor } from './sincronizar-valor';

/**
 * Campo de texto, correo o fecha de las pantallas de acceso, con su ayuda y su error debajo. Al escribir, el error se
 * quita solo. Uso: `<app-acceso-campo idCampo="correo" etiqueta="Correo electrónico" tipo="email"
 * autocompletar="username" [(valor)]="correo" [(error)]="errorCorreo" />`.
 */
@Component({
  selector: 'app-acceso-campo',
  standalone: true,
  imports: [AccesoIconoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'campo' },
  template: `
    <label [for]="idCampo()">{{ etiqueta() }}</label>
    <input
      [type]="tipo()"
      [id]="idCampo()"
      [name]="idCampo()"
      [attr.autocomplete]="autocompletar()"
      [attr.inputmode]="tipo() === 'email' ? 'email' : null"
      [attr.spellcheck]="tipo() === 'email' ? 'false' : null"
      [attr.aria-invalid]="error() ? 'true' : null"
      [attr.aria-describedby]="descripcion()"
      #entrada
      (input)="escribir($event)"
    />
    @if (ayuda()) {
      <p class="ayuda" [id]="'a-' + idCampo()">{{ ayuda() }}</p>
    }
    @if (error()) {
      <p class="error" [id]="'e-' + idCampo()"><app-acceso-icono nombre="error" /><span>{{ error() }}</span></p>
    }
  `,
})
export class AccesoCampoComponent {
  readonly idCampo = input.required<string>();
  readonly etiqueta = input.required<string>();
  readonly tipo = input<'email' | 'text' | 'date'>('text');
  readonly autocompletar = input<string | null>(null);
  readonly ayuda = input('');
  readonly valor = model('');
  readonly error = model('');
  private readonly entrada = viewChild<ElementRef<HTMLInputElement>>('entrada');

  constructor() {
    sincronizarValor(this.entrada, this.valor);
  }

  protected readonly descripcion = computed(
    () =>
      [this.ayuda() && `a-${this.idCampo()}`, this.error() && `e-${this.idCampo()}`].filter(Boolean).join(' ') || null
  );

  protected escribir(evento: Event): void {
    this.error.set('');
    this.valor.set((evento.target as HTMLInputElement).value);
  }
}
