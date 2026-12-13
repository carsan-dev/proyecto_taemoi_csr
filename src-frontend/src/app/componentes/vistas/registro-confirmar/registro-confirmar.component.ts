import { DOCUMENT, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injector, afterNextRender, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthenticationService } from '../../../servicios/authentication/authentication.service';
import { AccesoMarcoComponent } from '../../generales/acceso/acceso-marco.component';
import { AccesoResultadoComponent } from '../../generales/acceso/acceso-resultado.component';
import { CADUCAN_PRONTO } from '../../generales/acceso/acceso-validacion';
import { ErrorHttp, mensajeServidor, textoReintentar } from '../../generales/acceso/avisos-acceso';

const RUTA = '/registro-confirmar';

type Estado = 'confirmando' | 'confirmada' | 'yaExiste' | 'caducado' | 'rechazada' | 'fallo';

/** Motivos de `RegistroServiceImpl.confirmarRegistro` que solo puede arreglar la escuela, en lenguaje claro. */
const RECHAZOS: readonly [RegExp, string][] = [
  [/alumno no encontrado/i, 'No encontramos la ficha del alumno de esta cuenta.'],
  [/ya tiene usuario asociado/i, 'El alumno ya tiene otra cuenta.'],
];

/**
 * `/registro-confirmar?token=…`, el enlace del correo de «Crear cuenta», común a todas las escuelas (boceto
 * `fase4-acceso/boceto-acceso.html`). Confirmar gasta el token: si se pierde la respuesta y se reintenta, el servidor
 * dice «caducado» aunque la cuenta ya esté activa; por eso ese texto vale para los dos casos.
 */
@Component({
  selector: 'app-registro-confirmar',
  standalone: true,
  imports: [RouterLink, AccesoMarcoComponent, AccesoResultadoComponent],
  templateUrl: './registro-confirmar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegistroConfirmarComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthenticationService);
  private readonly location = inject(Location);
  private readonly injector = inject(Injector);
  private readonly documento = inject(DOCUMENT);

  private token = '';
  protected readonly caducan = CADUCAN_PRONTO;
  protected readonly estado = signal<Estado>('confirmando');
  protected readonly motivo = signal('');

  /**
   * El token sale de la barra en el constructor, antes de que se cree el marco: este pide `/api/publico/escuela` y esa
   * petición lleva la URL del documento como Referer. Fuera de la barra al momento y también del estado del router,
   * como en «Nueva contraseña»: los eventos automáticos de la analítica toman la URL del documento.
   */
  constructor() {
    this.token = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    this.location.replaceState(RUTA);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    if (this.token) {
      this.confirmar();
    } else {
      this.estado.set('caducado');
    }
  }

  protected reintentar(): void {
    this.confirmar();
    // El botón pulsado desaparece: el foco pasa al título mientras se confirma.
    afterNextRender(() => this.documento.getElementById('h1-acceso')?.focus(), { injector: this.injector });
  }

  private confirmar(): void {
    this.estado.set('confirmando');
    this.authService.confirmarRegistro(this.token).subscribe({
      next: () => this.estado.set('confirmada'),
      error: (error: ErrorHttp | null) => this.contarError(error),
    });
  }

  private contarError(error: ErrorHttp | null): void {
    if (error?.status !== 400) {
      this.motivo.set(textoReintentar(error));
      this.estado.set('fallo');
      return;
    }
    const mensaje = mensajeServidor(error);
    const rechazo = RECHAZOS.find(([patron]) => patron.test(mensaje));
    if (rechazo) {
      this.motivo.set(rechazo[1]);
      this.estado.set('rechazada');
    } else {
      this.estado.set(/ya existe una cuenta/i.test(mensaje) ? 'yaExiste' : 'caducado');
    }
  }

  protected irAlLogin(): void {
    void this.router.navigate(['/login']);
  }

  protected crearOtraVez(): void {
    void this.router.navigate(['/login'], { queryParams: { modo: 'registro' } });
  }
}
