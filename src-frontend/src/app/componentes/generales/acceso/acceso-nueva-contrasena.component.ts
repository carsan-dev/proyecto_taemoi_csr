import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injector, inject, input, model, output, signal } from '@angular/core';

import { AccesoAvisoComponent, AvisoAcceso } from './acceso-aviso.component';
import { AccesoBotonComponent } from './acceso-boton.component';
import { AccesoContrasenaComponent } from './acceso-contrasena.component';
import { IconoAcceso } from './acceso-icono.component';
import { enfocarPrimerError, errorContrasenaNueva, errorRepetida } from './acceso-validacion';

/**
 * Formulario de contraseña nueva, el mismo en «Restablecer» y «Crear contraseña»: los dos campos con un solo «Mostrar»,
 * los requisitos y el botón. Valida al pulsar y solo emite `enviada` con una contraseña que cumple las reglas y sin otro
 * envío en marcha (`ocupado`). Lo escrito se queda mientras la pantalla no quite el formulario.
 */
@Component({
  selector: 'app-acceso-nueva-contrasena',
  standalone: true,
  imports: [AccesoAvisoComponent, AccesoBotonComponent, AccesoContrasenaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="formulario" novalidate (submit)="enviar($event)">
      @if (aviso(); as aviso) {
        <app-acceso-aviso [aviso]="aviso" />
      }
      <!-- Al cambiar la primera, el error de la segunda («no son iguales») deja de valer. -->
      <app-acceso-contrasena
        idCampo="n-clave"
        etiqueta="Contraseña nueva"
        autocompletar="new-password"
        [conReglas]="true"
        [(valor)]="contrasena"
        (valorChange)="errorRepetida.set('')"
        [(error)]="errorContrasena"
        [(visible)]="visible"
      />
      <app-acceso-contrasena
        idCampo="n-repite"
        etiqueta="Repítela"
        autocompletar="new-password"
        [conBoton]="false"
        [igualA]="contrasena()"
        [(valor)]="repetida"
        [(error)]="errorRepetida"
        [visible]="visible()"
      />
      <app-acceso-boton [texto]="texto()" [textoOcupado]="textoOcupado()" [icono]="icono()" [ocupado]="ocupado()" />
    </form>
  `,
})
export class AccesoNuevaContrasenaComponent {
  private readonly injector = inject(Injector);
  private readonly documento = inject(DOCUMENT);

  readonly texto = input.required<string>();
  readonly textoOcupado = input.required<string>();
  readonly icono = input.required<IconoAcceso>();
  readonly ocupado = input(false);
  readonly aviso = model<AvisoAcceso | null>(null);
  readonly enviada = output<string>();

  protected readonly contrasena = signal('');
  protected readonly repetida = signal('');
  protected readonly visible = signal(false);
  protected readonly errorContrasena = signal('');
  protected readonly errorRepetida = signal('');

  protected enviar(evento: Event): void {
    evento.preventDefault();
    if (this.ocupado()) {
      return;
    }
    this.aviso.set(null);
    this.errorContrasena.set(errorContrasenaNueva(this.contrasena()));
    this.errorRepetida.set(errorRepetida(this.repetida(), this.contrasena()));
    if (
      !enfocarPrimerError(this.documento, this.injector, [
        ['n-clave', this.errorContrasena()],
        ['n-repite', this.errorRepetida()],
      ])
    ) {
      this.enviada.emit(this.contrasena());
    }
  }
}
