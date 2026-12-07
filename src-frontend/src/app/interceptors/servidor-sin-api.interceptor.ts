import { isPlatformServer } from '@angular/common';
import { HttpInterceptorFn } from '@angular/common/http';
import { PLATFORM_ID, inject } from '@angular/core';
import { EMPTY } from 'rxjs';

/**
 * Primero de la cadena. En el prerender del build (`outputMode: "static"`) no hay API ni red: ninguna petición sale,
 * termina vacía y sin error (si saliera, el build daría `fetch failed` y la ruta podría quedarse sin escribir). Los
 * datos (horarios, eventos, sesión) se piden después en el navegador, como siempre. En el navegador no hace nada.
 */
export const servidorSinApiInterceptor: HttpInterceptorFn = (req, next) =>
  isPlatformServer(inject(PLATFORM_ID)) ? EMPTY : next(req);
