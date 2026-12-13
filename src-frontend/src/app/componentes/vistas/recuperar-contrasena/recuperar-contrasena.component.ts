import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injector, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { AuthenticationService } from '../../../servicios/authentication/authentication.service';
import { AccesoAvisoComponent, AvisoAcceso } from '../../generales/acceso/acceso-aviso.component';
import { AccesoBotonComponent } from '../../generales/acceso/acceso-boton.component';
import { AccesoCampoComponent } from '../../generales/acceso/acceso-campo.component';
import { AccesoIconoComponent } from '../../generales/acceso/acceso-icono.component';
import { AccesoMarcoComponent } from '../../generales/acceso/acceso-marco.component';
import { AccesoResultadoComponent } from '../../generales/acceso/acceso-resultado.component';
import { CADUCIDAD_ENLACE, CORREO_MAL_ESCRITO, enfocarPrimerError, errorCorreo } from '../../generales/acceso/acceso-validacion';
import { DEMASIADOS, ErrorHttp, SIN_CONEXION } from '../../generales/acceso/avisos-acceso';

/**
 * `/recuperar-contrasena`, común a todas las escuelas (boceto `fase4-acceso/boceto-acceso.html`). El servidor responde
 * 200 exista o no la cuenta, y el resultado es el mismo en los dos casos: nunca dice si el correo está.
 */
@Component({
  selector: 'app-recuperar-contrasena',
  standalone: true,
  imports: [
    RouterLink,
    AccesoMarcoComponent,
    AccesoAvisoComponent,
    AccesoBotonComponent,
    AccesoCampoComponent,
    AccesoIconoComponent,
    AccesoResultadoComponent,
  ],
  templateUrl: './recuperar-contrasena.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecuperarContrasenaComponent {
  private readonly authService = inject(AuthenticationService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly documento = inject(DOCUMENT);

  protected readonly caducidad = CADUCIDAD_ENLACE;
  protected readonly correo = signal('');
  protected readonly errorCorreo = signal('');
  protected readonly aviso = signal<AvisoAcceso | null>(null);
  protected readonly enviando = signal(false);
  /** Correo con el que se ha pedido el enlace: con él, la hoja es «Te hemos enviado un correo». */
  protected readonly enviadoA = signal<string | null>(null);

  protected enviar(evento: Event): void {
    evento.preventDefault();
    if (this.enviando()) {
      return;
    }
    this.aviso.set(null);
    if (this.rechazarCorreo(errorCorreo(this.correo()))) {
      return;
    }

    this.enviando.set(true);
    const correo = this.correo().trim();
    this.authService.solicitarResetContrasena(correo).subscribe({
      next: () => {
        this.enviando.set(false);
        this.enviadoA.set(correo);
      },
      error: (error: ErrorHttp | null) => {
        this.enviando.set(false);
        if (error?.status === 400) {
          // El único 400 (`PasswordResetEmailRequest`): un correo que el servidor da por mal escrito.
          this.rechazarCorreo(CORREO_MAL_ESCRITO);
        } else {
          this.aviso.set(
            error?.status === 429 ? DEMASIADOS : { titulo: 'No hemos podido enviar el correo.', texto: SIN_CONEXION }
          );
        }
      },
    });
  }

  protected irAlLogin(): void {
    void this.router.navigate(['/login']);
  }

  /** Pone el mensaje bajo el campo y lleva allí el foco. Devuelve si había alguno. */
  private rechazarCorreo(mensaje: string): boolean {
    this.errorCorreo.set(mensaje);
    return enfocarPrimerError(this.documento, this.injector, [['p-correo', mensaje]]);
  }
}
