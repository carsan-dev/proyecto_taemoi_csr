import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import {
  NavegacionPreviaService,
  PaginaVisitada,
  registrarNavegacion,
  volverAtras,
} from './navegacion-previa.service';

@Component({ standalone: true, template: '' })
class PaginaVacia {}

describe('NavegacionPreviaService · regla de «Volver»', () => {
  describe('volverAtras', () => {
    it('sin página anterior en la aplicación (entrada directa o desde fuera) va al inicio', () => {
      expect(volverAtras(null)).toBeFalse();
    });

    it('con una página anterior pública de la aplicación vuelve atrás', () => {
      expect(volverAtras({ url: '/horarios', privada: false })).toBeTrue();
    });

    it('si la anterior es privada (sesión caducada, se llegó echado) va al inicio para no entrar en bucle', () => {
      expect(volverAtras({ url: '/alumnos', privada: true })).toBeFalse();
    });
  });

  describe('registrarNavegacion', () => {
    const inicio: PaginaVisitada = { url: '/', privada: false };
    const acceso: PaginaVisitada = { url: '/login', privada: false };

    it('una navegación nueva deja la actual como anterior', () => {
      expect(registrarNavegacion({ actual: inicio, previa: null }, acceso, 'empuja')).toEqual({
        actual: acceso,
        previa: inicio,
      });
    });

    it('una que reemplaza la entrada del historial no cambia la anterior (quitar el token de la barra)', () => {
      const sinToken: PaginaVisitada = { url: '/reset-password', privada: false };
      const estado = { actual: { url: '/reset-password?token=x', privada: false }, previa: null };
      expect(registrarNavegacion(estado, sinToken, 'reemplaza')).toEqual({ actual: sinToken, previa: null });
    });

    it('con atrás o adelante del navegador no se sabe cuál es la anterior: se olvida', () => {
      expect(registrarNavegacion({ actual: inicio, previa: inicio }, acceso, 'historial')).toEqual({
        actual: acceso,
        previa: null,
      });
    });
  });

  describe('con el router', () => {
    let router: Router;
    let servicio: NavegacionPreviaService;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            { path: '', component: PaginaVacia },
            { path: 'horarios', component: PaginaVacia },
            { path: 'login', component: PaginaVacia },
            { path: 'alumnos', component: PaginaVacia, data: { requiredRoles: ['ROLE_ADMIN'] } },
            { path: 'mi-caja', component: PaginaVacia, canActivate: [() => true] },
          ]),
        ],
      });
      router = TestBed.inject(Router);
      servicio = TestBed.inject(NavegacionPreviaService);
      servicio.iniciar();
    });

    it('entrada directa a /login: «Volver» va al inicio', async () => {
      await router.navigateByUrl('/login');
      expect(servicio.anterior).toBeNull();
      expect(servicio.vuelveAtras()).toBeFalse();
    });

    it('desde una página pública de la aplicación: «Volver» vuelve atrás', async () => {
      await router.navigateByUrl('/horarios');
      await router.navigateByUrl('/login');
      expect(servicio.anterior).toEqual({ url: '/horarios', privada: false });
      expect(servicio.vuelveAtras()).toBeTrue();
    });

    it('desde una página privada (requiredRoles o guard): «Volver» va al inicio', async () => {
      await router.navigateByUrl('/alumnos');
      await router.navigateByUrl('/login');
      expect(servicio.anterior?.privada).toBeTrue();
      expect(servicio.vuelveAtras()).toBeFalse();

      await router.navigateByUrl('/mi-caja');
      await router.navigateByUrl('/login');
      expect(servicio.anterior).toEqual({ url: '/mi-caja', privada: true });
      expect(servicio.vuelveAtras()).toBeFalse();
    });

    it('una navegación con replaceUrl no cuenta como página anterior', async () => {
      await router.navigateByUrl('/login');
      await router.navigateByUrl('/login?x=1', { replaceUrl: true });
      expect(servicio.anterior).toBeNull();
    });

    it('iniciar dos veces no duplica el registro', async () => {
      servicio.iniciar();
      await router.navigateByUrl('/horarios');
      await router.navigateByUrl('/login');
      expect(servicio.anterior?.url).toBe('/horarios');
    });
  });
});
