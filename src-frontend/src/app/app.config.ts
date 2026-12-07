import { registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es';
import { ApplicationConfig, ErrorHandler, LOCALE_ID, importProvidersFrom } from '@angular/core';
import { provideRouter, withInMemoryScrolling, withNavigationErrorHandler } from '@angular/router';

import { routes } from './app.routes';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { NgxSpinnerModule } from 'ngx-spinner';
import { bloqueoCambioEscuelaInterceptor } from './core/cambio-escuela-pestanas';
import { errorInterceptor } from './core/interceptors/error.interceptor';
import { credentialsInterceptor } from './interceptors/credentials.interceptor';
import { loadingInterceptor } from './interceptors/loading.interceptor';
import { servidorSinApiInterceptor } from './interceptors/servidor-sin-api.interceptor';
import { RecargaPorChunkErrorHandler, esErrorDeCargaDeChunk, recargarPaginaPorChunk } from './core/recarga-por-chunk';

// Decisión 258 (8b-Z): español de España para toda la aplicación (pipes de fecha, número y moneda).
registerLocaleData(localeEs, 'es-ES');

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: LOCALE_ID, useValue: 'es-ES' },
    provideRouter(
      routes,
      // RouteScrollCoordinator owns all page-level restoration. Keep Angular's
      // Scroll events enabled while disabling its competing DOM writes.
      withInMemoryScrolling({
        scrollPositionRestoration: 'disabled',
        anchorScrolling: 'disabled',
      }),
      // Decisión 173: un chunk perezoso que ya no existe tras un despliegue recarga la página una vez.
      withNavigationErrorHandler((error) => {
        if (esErrorDeCargaDeChunk(error.error)) {
          recargarPaginaPorChunk();
        }
      })
    ),
    { provide: ErrorHandler, useFactory: () => new RecargaPorChunkErrorHandler() },
    // servidorSinApiInterceptor va primero: en el prerender del build ninguna petición sale (no hay API).
    provideHttpClient(
      withFetch(),
      withInterceptors([servidorSinApiInterceptor, bloqueoCambioEscuelaInterceptor, credentialsInterceptor, loadingInterceptor, errorInterceptor])
    ),
    provideAnimationsAsync(),
    // Las 15 páginas públicas llegan prerenderizadas (app.routes.server.ts): el navegador reutiliza ese DOM. En el resto
    // de rutas (cáscara sin renderizar) no hay nada que hidratar y la app arranca como siempre.
    provideClientHydration(withEventReplay()),
    importProvidersFrom(NgxSpinnerModule.forRoot({ type: 'ball-clip-rotate' })),
  ],
};
