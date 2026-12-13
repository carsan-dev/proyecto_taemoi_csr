import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, Injector, OnInit, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationStart, Router, RouterLink } from '@angular/router';
import { Subscription, catchError, filter, from, of, switchMap, take } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { AuthenticationService } from '../../../servicios/authentication/authentication.service';
import { AccesoAvisoComponent, AvisoAcceso } from '../../generales/acceso/acceso-aviso.component';
import { AccesoBotonComponent } from '../../generales/acceso/acceso-boton.component';
import { AccesoCampoComponent } from '../../generales/acceso/acceso-campo.component';
import { AccesoContrasenaComponent } from '../../generales/acceso/acceso-contrasena.component';
import { AccesoIconoComponent } from '../../generales/acceso/acceso-icono.component';
import { AccesoMarcoComponent } from '../../generales/acceso/acceso-marco.component';
import { AccesoResultadoComponent } from '../../generales/acceso/acceso-resultado.component';
import {
  CADUCIDAD_ENLACE,
  enfocarPrimerError,
  errorContrasenaNueva,
  errorCorreo,
  errorRepetida,
} from '../../generales/acceso/acceso-validacion';
import { avisoEntrar, avisoGoogle, avisoRegistro } from './avisos-login';

type Modo = 'entrar' | 'crear-cuenta';

/**
 * `/login`, común a todas las escuelas (boceto `fase4-acceso/boceto-acceso.html`): «Entrar» y «Crear cuenta» en dos
 * pestañas de la misma hoja. La marca la pone `app-acceso-marco`. Todo mensaje va dentro de la hoja.
 */
@Component({
  selector: 'app-vista-login',
  standalone: true,
  imports: [
    RouterLink,
    AccesoMarcoComponent,
    AccesoAvisoComponent,
    AccesoBotonComponent,
    AccesoCampoComponent,
    AccesoContrasenaComponent,
    AccesoIconoComponent,
    AccesoResultadoComponent,
  ],
  templateUrl: './vista-login.component.html',
  styleUrl: './vista-login.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VistaLoginComponent implements OnInit {
  private readonly authService = inject(AuthenticationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly documento = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  /** Espera a que se confirme una sesión ya abierta. Cerrada, ya no redirige. */
  private esperaSesion = new Subscription();
  /** La redirección de una sesión ya abierta está en marcha: la pantalla se va. */
  private redirigiendo = false;

  protected readonly caducidad = CADUCIDAD_ENLACE;
  protected readonly modo = signal<Modo>('entrar');

  protected readonly correo = signal('');
  protected readonly contrasena = signal('');
  protected readonly recordarme = signal(false);
  protected readonly errorCorreo = signal('');
  protected readonly errorContrasena = signal('');
  protected readonly avisoEntrar = signal<AvisoAcceso | null>(null);
  protected readonly entrando = signal(false);

  protected readonly registroCorreo = signal('');
  protected readonly registroFecha = signal('');
  protected readonly registroContrasena = signal('');
  protected readonly registroRepetida = signal('');
  protected readonly registroVisible = signal(false);
  protected readonly errorRegistroCorreo = signal('');
  protected readonly errorRegistroFecha = signal('');
  protected readonly errorRegistroContrasena = signal('');
  protected readonly errorRegistroRepetida = signal('');
  protected readonly avisoRegistro = signal<AvisoAcceso | null>(null);
  protected readonly registroEnviando = signal(false);
  /** Correo al que se ha enviado el enlace: con él, la hoja es «Revisa tu correo». */
  protected readonly registroEnviadoA = signal<string | null>(null);

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      if (params['modo'] === 'registro') {
        this.modo.set('crear-cuenta');
        if (typeof params['email'] === 'string') {
          this.registroCorreo.set(params['email'].trim().toLowerCase());
        }
      }
      if (params['error']) {
        this.avisoEntrar.set(avisoGoogle(params['error']));
      }
    });

    // Al volver de Google con un error se queda aquí: redirigir se llevaría el aviso.
    if (!this.avisoEntrar()) {
      this.redirigirConSesionAbierta();
    }
  }

  protected cambiarModo(modo: Modo): void {
    if (modo === this.modo()) {
      return;
    }
    this.modo.set(modo);
    // Lo escrito se queda; los mensajes del otro formulario, no.
    this.avisoEntrar.set(null);
    this.avisoRegistro.set(null);
  }

  /** Flechas, Inicio y Fin entre las dos pestañas, con el foco en la elegida. */
  protected alPulsarTecla(evento: KeyboardEvent): void {
    let modo: Modo;
    switch (evento.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        modo = this.modo() === 'entrar' ? 'crear-cuenta' : 'entrar';
        break;
      case 'Home':
        modo = 'entrar';
        break;
      case 'End':
        modo = 'crear-cuenta';
        break;
      default:
        return;
    }
    evento.preventDefault();
    this.cambiarModo(modo);
    this.documento.getElementById(`pestana-${modo}`)?.focus();
  }

  protected login(evento: Event): void {
    evento.preventDefault();
    if (this.entrando() || this.redirigiendo) {
      return;
    }
    this.avisoEntrar.set(null);
    this.errorCorreo.set(errorCorreo(this.correo()));
    this.errorContrasena.set(this.contrasena() ? '' : 'Escribe tu contraseña.');
    if (
      enfocarPrimerError(this.documento, this.injector, [
        ['correo', this.errorCorreo()],
        ['clave', this.errorContrasena()],
      ])
    ) {
      return;
    }

    this.esperaSesion.unsubscribe();
    this.entrando.set(true);
    this.authService
      .login({ email: this.correo().trim(), contrasena: this.contrasena(), rememberMe: this.recordarme() })
      .subscribe({
        next: (roles) => this.redirigirTrasEntrar(roles),
        error: (error) => {
          this.entrando.set(false);
          this.avisoEntrar.set(avisoEntrar(error));
        },
      });
  }

  protected solicitarRegistro(evento: Event): void {
    evento.preventDefault();
    if (this.registroEnviando()) {
      return;
    }
    const fechaNacimiento = this.normalizarFechaNacimiento(this.registroFecha());
    this.avisoRegistro.set(null);
    this.errorRegistroCorreo.set(errorCorreo(this.registroCorreo()));
    this.errorRegistroFecha.set(fechaNacimiento ? '' : 'Elige la fecha de nacimiento del alumno.');
    this.errorRegistroContrasena.set(errorContrasenaNueva(this.registroContrasena()));
    this.errorRegistroRepetida.set(errorRepetida(this.registroRepetida(), this.registroContrasena()));
    if (
      enfocarPrimerError(this.documento, this.injector, [
        ['r-correo', this.errorRegistroCorreo()],
        ['r-fecha', this.errorRegistroFecha()],
        ['r-clave', this.errorRegistroContrasena()],
        ['r-repite', this.errorRegistroRepetida()],
      ])
    ) {
      return;
    }

    this.esperaSesion.unsubscribe();
    this.registroEnviando.set(true);
    const email = this.registroCorreo().trim();
    this.authService.solicitarRegistro({ email, fechaNacimiento, contrasena: this.registroContrasena() }).subscribe({
      next: () => {
        this.registroEnviando.set(false);
        this.registroEnviadoA.set(email);
        for (const campo of [this.registroCorreo, this.registroFecha, this.registroContrasena, this.registroRepetida]) {
          campo.set('');
        }
        this.registroVisible.set(false);
      },
      error: (error) => {
        this.registroEnviando.set(false);
        this.avisoRegistro.set(avisoRegistro(error));
      },
    });
  }

  /** «Entendido» tras «Revisa tu correo»: a «Entrar», con el foco en su título. */
  protected cerrarEnviado(): void {
    this.registroEnviadoA.set(null);
    this.cambiarModo('entrar');
    afterNextRender(() => this.documento.getElementById('h1-acceso')?.focus(), { injector: this.injector });
  }

  protected loginWithGoogle(): void {
    // Redirect to Google OAuth2 authorization endpoint
    this.esperaSesion.unsubscribe();
    this.setRememberMeCookie();
    const baseUrl = environment.apiUrl.replaceAll('/api', '');
    globalThis.location.href = `${baseUrl}/oauth2/authorization/google`;
  }

  /**
   * Con la sesión ya abierta, directo a su sitio: en el acto si está confirmada, o cuando responda el servidor (carga
   * directa por URL o marcador). Deja de esperar si antes se envía un formulario o se empieza a ir a otra página. Si
   * los roles no llegan o no llevan a ninguna pantalla propia, se queda en el formulario.
   */
  private redirigirConSesionAbierta(): void {
    this.esperaSesion = this.authService
      .rolesDeSesionAbierta()
      .pipe(
        switchMap((roles) => this.authService.resolverRutaInicio(roles)),
        catchError(() => of('/')),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((rutaDestino) => {
        if (rutaDestino === '/') {
          return;
        }
        this.redirigiendo = true;
        // Sin dejar /login detrás: «Atrás» volvería aquí y otra vez al destino.
        void this.router.navigate([rutaDestino], { replaceUrl: true }).finally(() => (this.redirigiendo = false));
      });
    this.router.events
      .pipe(
        filter((evento) => evento instanceof NavigationStart),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.esperaSesion.unsubscribe());
  }

  /**
   * Tras entrar con contraseña, el selector de escuela (en diferido, fuera del bundle inicial) decide si antes se pasa
   * por «Tras entrar» (dos escuelas o más). Si no se puede cargar o falla, el destino de siempre. El botón sigue ocupado
   * hasta que acaba la navegación: no se puede enviar dos veces. Si ni siquiera se sabe el destino, se suelta y avisa.
   */
  private redirigirTrasEntrar(roles: string[]) {
    this.authService
      .resolverRutaInicio(roles)
      .pipe(
        switchMap((ruta) =>
          from(import('../../../panel-nuevo/selector-escuela/selector-escuela.service')).pipe(
            switchMap(({ SelectorEscuelaService }) => this.injector.get(SelectorEscuelaService).destinoTrasEntrar(ruta)),
            catchError(() => of(ruta))
          )
        )
      )
      .subscribe({
        next: (rutaDestino) => {
          void this.router.navigate([rutaDestino]).finally(() => this.entrando.set(false));
        },
        error: () => {
          this.entrando.set(false);
          this.avisoEntrar.set(avisoEntrar(null));
        },
      });
  }

  private setRememberMeCookie(): void {
    if (typeof document === 'undefined') {
      return;
    }
    const maxAge = this.recordarme() ? 60 * 5 : 0;
    const value = this.recordarme() ? 'true' : '';
    let cookie = `rememberMe=${value}; path=/; max-age=${maxAge}; SameSite=Lax`;
    if (globalThis.location?.protocol === 'https:') {
      cookie += '; Secure';
    }
    document.cookie = cookie;
  }

  private normalizarFechaNacimiento(valor: string | Date): string {
    if (!valor) {
      return '';
    }
    if (valor instanceof Date) {
      if (Number.isNaN(valor.getTime())) {
        return '';
      }
      return valor.toISOString().slice(0, 10);
    }
    let texto = valor.toString().trim();
    if (!texto) {
      return '';
    }
    if (texto.startsWith('"') && texto.endsWith('"') && texto.length > 1) {
      texto = texto.slice(1, -1);
    }
    const indexT = texto.indexOf('T');
    return indexT > 0 ? texto.slice(0, indexT) : texto;
  }
}
