import { DOCUMENT, Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  OnDestroy,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthenticationService, DatosInvitacion } from '../../../servicios/authentication/authentication.service';
import type { AvisoAcceso } from '../../generales/acceso/acceso-aviso.component';
import { AccesoMarcoComponent } from '../../generales/acceso/acceso-marco.component';
import { AccesoNuevaContrasenaComponent } from '../../generales/acceso/acceso-nueva-contrasena.component';
import { AccesoResultadoComponent } from '../../generales/acceso/acceso-resultado.component';
import {
  ErrorHttp,
  avisoNuevaContrasena,
  esEnlaceCaducado,
  mensajeServidor,
  textoReintentar,
} from '../../generales/acceso/avisos-acceso';

const RUTA = '/crear-contrasena';

type Estado = 'cargando' | 'formulario' | 'caducado' | 'sinComprobar' | 'sinAcceso';

/**
 * «Crea tu contraseña» (pieza E8-6, D8-13): la página del enlace de invitación, común a todas las escuelas (boceto
 * `fase4-acceso/boceto-acceso.html`). El token sale de la barra en cuanto se lee y, mientras dura la página, el
 * navegador no manda la URL como referrer (revisión F6). Al crearla se entra directo, sin aviso.
 */
@Component({
  selector: 'app-crear-contrasena',
  standalone: true,
  imports: [RouterLink, AccesoMarcoComponent, AccesoNuevaContrasenaComponent, AccesoResultadoComponent],
  templateUrl: './crear-contrasena.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CrearContrasenaComponent implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly meta = inject(Meta);
  private readonly auth = inject(AuthenticationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly documento = inject(DOCUMENT);

  private token = '';
  protected readonly estado = signal<Estado>('cargando');
  protected readonly datos = signal<DatosInvitacion | null>(null);
  protected readonly creando = signal(false);
  protected readonly aviso = signal<AvisoAcceso | null>(null);
  protected readonly textoFallo = signal('');
  protected readonly textoSinAcceso = signal('');

  /**
   * El token sale de la barra en el constructor, antes de que se cree el marco: este pide `/api/publico/escuela` y esa
   * petición lleva la URL del documento como Referer. Fuera de la barra al momento y también del estado del router: una
   * navegación cancelada no lo restaura (F2).
   */
  constructor() {
    this.meta.updateTag({ name: 'referrer', content: 'no-referrer' });
    this.token = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    this.location.replaceState(RUTA);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    if (this.token) {
      this.comprobarEnlace();
    } else {
      this.estado.set('caducado');
    }
  }

  ngOnDestroy(): void {
    this.meta.removeTag("name='referrer'");
  }

  protected reintentar(): void {
    this.comprobarEnlace();
    // El botón pulsado desaparece: el foco pasa al título mientras se comprueba.
    afterNextRender(() => this.documento.getElementById('h1-acceso')?.focus(), { injector: this.injector });
  }

  /** Solo un 400 dice que el enlace no vale; un corte de red, un 429 o un 5xx se puede reintentar (F4). */
  private comprobarEnlace(): void {
    this.estado.set('cargando');
    this.auth
      .datosInvitacion(this.token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (datos) => {
          this.datos.set(datos);
          this.estado.set('formulario');
        },
        error: (error: ErrorHttp | null) => {
          this.textoFallo.set(textoReintentar(error));
          this.estado.set(error?.status === 400 ? 'caducado' : 'sinComprobar');
        },
      });
  }

  protected crear(contrasena: string, email: string): void {
    this.creando.set(true);
    this.auth
      .aceptarInvitacion(this.token, contrasena, email)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (roles) => this.entrar(roles),
        error: (error: ErrorHttp | null) => {
          this.creando.set(false);
          if (esEnlaceCaducado(error)) {
            this.estado.set('caducado');
          } else if (error?.status === 403) {
            // La contraseña ya está guardada: el servidor solo no abre la sesión, y dice por qué.
            this.sinAcceso(`Pero todavía no puedes entrar. ${mensajeServidor(error) || 'Habla con la escuela.'}`);
          } else {
            this.aviso.set(avisoNuevaContrasena(error, 'No se ha podido crear la contraseña.', 'Inténtalo de nuevo.'));
          }
        },
      });
  }

  /** El botón sigue ocupado hasta salir de la página: el enlace ya se ha usado y no se puede enviar otra vez. */
  private entrar(roles: string[]): void {
    this.auth
      .resolverRutaInicio(roles)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ruta) =>
          // Si la navegación se cancela (guard) o falla (el trozo no carga), el botón no se queda en «Creando…».
          this.router.navigate([ruta]).then(
            (entro) => (entro ? undefined : this.sinAccesoYaCreada()),
            () => this.sinAccesoYaCreada()
          ),
        error: () => this.sinAccesoYaCreada(),
      });
  }

  private sinAccesoYaCreada(): void {
    this.creando.set(false);
    this.sinAcceso('Ya puedes entrar con ella.');
  }

  private sinAcceso(texto: string): void {
    this.textoSinAcceso.set(texto);
    this.estado.set('sinAcceso');
  }

  protected irAlLogin(): void {
    void this.router.navigate(['/login']);
  }
}
