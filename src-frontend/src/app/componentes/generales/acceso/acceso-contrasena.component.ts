import { ChangeDetectionStrategy, Component, ElementRef, computed, input, model, viewChild } from '@angular/core';

import { AccesoIconoComponent } from './acceso-icono.component';
import { REGLAS_CONTRASENA } from './acceso-validacion';
import { sincronizarValor } from './sincronizar-valor';

/**
 * Campo de contraseña de las pantallas de acceso. Con `conReglas` enseña los requisitos y los marca al escribir; con
 * `igualA` (la otra contraseña) dice si coinciden. Para dos campos con un solo «Mostrar», los dos comparten `visible` y
 * el segundo lleva `[conBoton]="false"`.
 */
@Component({
  selector: 'app-acceso-contrasena',
  standalone: true,
  imports: [AccesoIconoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'campo' },
  template: `
    <label [for]="idCampo()">{{ etiqueta() }}</label>
    <div class="clave" [class.sin-boton]="!conBoton()">
      <input
        [type]="visible() ? 'text' : 'password'"
        [id]="idCampo()"
        [name]="idCampo()"
        [attr.autocomplete]="autocompletar()"
        autocapitalize="none"
        spellcheck="false"
        [attr.aria-invalid]="error() ? 'true' : null"
        [attr.aria-describedby]="descripcion()"
        #entrada
        (input)="escribir($event)"
      />
      @if (conBoton()) {
        <button
          type="button"
          class="mostrar"
          [attr.aria-label]="visible() ? 'Ocultar la contraseña' : 'Mostrar la contraseña'"
          (click)="visible.set(!visible())"
        >
          <app-acceso-icono [nombre]="visible() ? 'ojoNo' : 'ojo'" /><span>{{ visible() ? 'Ocultar' : 'Mostrar' }}</span>
        </button>
      }
    </div>
    @if (conReglas()) {
      <p class="ayuda" [id]="'a-' + idCampo()">La contraseña necesita:</p>
      <ul class="requisitos" [id]="'r-' + idCampo()">
        @for (regla of reglas(); track regla.texto) {
          <li [class.ok]="regla.cumplida" [class.mal]="!regla.cumplida && error()">
            <app-acceso-icono [nombre]="regla.cumplida ? 'tic' : error() ? 'equis' : 'punto'" /><span>{{ regla.texto }}</span
            ><span class="vh">{{ regla.cumplida ? ' (cumplido)' : ' (falta)' }}</span>
          </li>
        }
      </ul>
    }
    @if (verCoincide()) {
      <p class="coincide" [class.ok]="coincide()" [id]="'c-' + idCampo()">
        <app-acceso-icono [nombre]="coincide() ? 'tic' : 'punto'" /><span>{{
          coincide() ? 'Coinciden' : 'Todavía no coinciden'
        }}</span>
      </p>
    }
    @if (error()) {
      <p class="error" [id]="'e-' + idCampo()"><app-acceso-icono nombre="error" /><span>{{ error() }}</span></p>
    }
  `,
})
export class AccesoContrasenaComponent {
  readonly idCampo = input.required<string>();
  readonly etiqueta = input.required<string>();
  readonly autocompletar = input.required<'current-password' | 'new-password'>();
  readonly conBoton = input(true);
  readonly conReglas = input(false);
  readonly igualA = input<string | null>(null);
  readonly valor = model('');
  readonly error = model('');
  readonly visible = model(false);
  private readonly entrada = viewChild<ElementRef<HTMLInputElement>>('entrada');

  constructor() {
    sincronizarValor(this.entrada, this.valor);
  }

  protected readonly reglas = computed(() =>
    REGLAS_CONTRASENA.map((regla) => ({ texto: regla.texto, cumplida: regla.cumple(this.valor()) }))
  );
  protected readonly coincide = computed(() => this.valor() === this.igualA());
  protected readonly verCoincide = computed(() => this.igualA() !== null && this.valor().length > 0 && !this.error());
  protected readonly descripcion = computed(() => {
    const id = this.idCampo();
    return (
      [this.conReglas() && `a-${id} r-${id}`, this.verCoincide() && `c-${id}`, this.error() && `e-${id}`]
        .filter(Boolean)
        .join(' ') || null
    );
  });

  protected escribir(evento: Event): void {
    this.error.set('');
    this.valor.set((evento.target as HTMLInputElement).value);
  }
}
