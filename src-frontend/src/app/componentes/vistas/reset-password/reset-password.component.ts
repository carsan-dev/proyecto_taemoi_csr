import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthenticationService } from '../../../servicios/authentication/authentication.service';
import type { AvisoAcceso } from '../../generales/acceso/acceso-aviso.component';
import { AccesoMarcoComponent } from '../../generales/acceso/acceso-marco.component';
import { AccesoNuevaContrasenaComponent } from '../../generales/acceso/acceso-nueva-contrasena.component';
import { AccesoResultadoComponent } from '../../generales/acceso/acceso-resultado.component';
import { CADUCAN_PRONTO } from '../../generales/acceso/acceso-validacion';
import { ErrorHttp, SIN_CONEXION, avisoNuevaContrasena, esEnlaceCaducado } from '../../generales/acceso/avisos-acceso';

const RUTA = '/reset-password';

/**
 * `/reset-password?token=…`, el enlace del correo de «¿Has olvidado tu contraseña?», común a todas las escuelas (boceto
 * `fase4-acceso/boceto-acceso.html`). Sin token (también al recargar) o con uno que ya no vale, solo «Este enlace ha
 * caducado».
 */
@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [RouterLink, AccesoMarcoComponent, AccesoNuevaContrasenaComponent, AccesoResultadoComponent],
  templateUrl: './reset-password.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetPasswordComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthenticationService);
  private readonly location = inject(Location);

  private token = '';
  protected readonly caducan = CADUCAN_PRONTO;
  protected readonly estado = signal<'formulario' | 'caducado' | 'hecho'>('formulario');
  protected readonly guardando = signal(false);
  protected readonly aviso = signal<AvisoAcceso | null>(null);

  /**
   * El token sale de la barra en el constructor, antes de que se cree el marco: este pide `/api/publico/escuela` y esa
   * petición lleva la URL del documento como Referer. Se hace fuera de la barra al momento y también del estado del
   * router, como en «Crea tu contraseña»: los eventos automáticos de la analítica (formularios, scroll) toman la URL del
   * documento.
   */
  constructor() {
    this.token = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    this.location.replaceState(RUTA);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    if (!this.token) {
      this.estado.set('caducado');
    }
  }

  protected guardar(contrasena: string): void {
    this.guardando.set(true);
    this.authService.resetearContrasena(this.token, contrasena).subscribe({
      next: () => this.estado.set('hecho'),
      error: (error: ErrorHttp | null) => {
        this.guardando.set(false);
        if (esEnlaceCaducado(error)) {
          this.estado.set('caducado');
        } else {
          this.aviso.set(avisoNuevaContrasena(error, 'No se ha podido cambiar la contraseña.', SIN_CONEXION));
        }
      },
    });
  }

  protected ir(ruta: string): void {
    void this.router.navigate([ruta]);
  }
}
