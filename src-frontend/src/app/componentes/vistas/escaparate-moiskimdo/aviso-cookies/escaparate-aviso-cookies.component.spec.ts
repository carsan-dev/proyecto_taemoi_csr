import { Component } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { CLASE_WEB } from '../marca-web';
import { EscaparateAvisoCookiesComponent, MS_SALIDA_AVISO } from './escaparate-aviso-cookies.component';

@Component({
  standalone: true,
  imports: [EscaparateAvisoCookiesComponent],
  template: `<app-escaparate-aviso-cookies (rechazar)="rechazos = rechazos + 1" (aceptar)="aceptados = aceptados + 1" />`,
})
class AnfitrionComponent {
  rechazos = 0;
  aceptados = 0;
}

@Component({ standalone: true, template: '' })
class VaciaComponent {}

describe('EscaparateAvisoCookiesComponent (aviso de cookies de la web de Moiskimdo)', () => {
  let harness: RouterTestingHarness;

  const el = () => harness.routeNativeElement as HTMLElement;
  const aviso = () => el().querySelector<HTMLElement>('section.aviso-cookies')!;
  const texto = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const anfitrion = () => harness.routeDebugElement!.componentInstance as AnfitrionComponent;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: AnfitrionComponent },
          { path: 'politica-privacidad', component: VaciaComponent },
          { path: 'politica-cookies', component: VaciaComponent },
        ]),
      ],
    });
    harness = await RouterTestingHarness.create('/');
  });

  it('región con nombre, sin diálogo ni capa: no atrapa el foco', () => {
    expect(aviso().id).toBe('cookie-consent');
    expect(aviso().getAttribute('role')).toBe('region');
    expect(aviso().getAttribute('aria-label')).toBe('Aviso de cookies');
    expect(aviso().hasAttribute('aria-modal')).toBeFalse();
    expect(el().querySelector('[role=dialog]')).toBeNull();
  });

  it('textos del aviso de siempre con «Un momento…» a mano encima del título', () => {
    expect(texto(aviso().querySelector('.mano-aviso'))).toBe('Un momento…');
    expect(texto(aviso().querySelector('h2'))).toBe('Cookies y privacidad');
    expect(texto(aviso().querySelector('.texto-aviso'))).toBe(
      'Usamos cookies de análisis para mejorar la experiencia. Puedes aceptarlas o rechazarlas en cualquier momento.'
    );
  });

  it('chincheta y Maki decorativas; Maki es la del cierre', () => {
    expect(aviso().querySelector('.chincheta')!.getAttribute('aria-hidden')).toBe('true');
    const maki = aviso().querySelector<HTMLImageElement>('img.maki-aviso')!;
    expect(maki.getAttribute('src')).toBe('assets/media/escaparate/maki-invitar-3d-240.webp');
    expect(maki.getAttribute('alt')).toBe('');
    expect(maki.getAttribute('width')).toBe('512');
    expect(maki.getAttribute('height')).toBe('512');
  });

  it('enlaces a privacidad y cookies por el router, sin recargar la página', async () => {
    const enlaces = Array.from(aviso().querySelectorAll<HTMLAnchorElement>('.enlaces-aviso a'));
    expect(enlaces.map(texto)).toEqual(['Política de privacidad', 'Política de cookies']);
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(['/politica-privacidad', '/politica-cookies']);
    enlaces[1].click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/politica-cookies');
  });

  it('dos botones del mismo peso, en orden: «Rechazar» (contorno) y «Aceptar analíticas» (negro)', () => {
    const botones = Array.from(aviso().querySelectorAll<HTMLButtonElement>('.acciones-aviso-cookies > button'));
    expect(botones.map(texto)).toEqual(['Rechazar', 'Aceptar analíticas']);
    expect(botones.map((b) => b.type)).toEqual(['button', 'button']);
    expect(botones.map((b) => b.id)).toEqual(['cookie-consent-reject', 'cookie-consent-accept']);
    expect(botones[0].classList).toContain('boton-contorno');
    expect(botones[1].classList).toContain('boton-negro');
  });

  it('cada botón avisa de su elección y no hay botón de cerrar', () => {
    aviso().querySelector<HTMLButtonElement>('#cookie-consent-reject')!.click();
    expect(anfitrion().rechazos).toBe(1);
    expect(anfitrion().aceptados).toBe(0);
    aviso().querySelector<HTMLButtonElement>('#cookie-consent-accept')!.click();
    expect(anfitrion().aceptados).toBe(1);
    expect(aviso().querySelectorAll('button').length).toBe(2);
  });

  describe('en la web (pieza 8 del boceto de movimiento)', () => {
    beforeEach(() => document.body.classList.add(CLASE_WEB));
    afterEach(() => document.body.classList.remove(CLASE_WEB));

    it('al elegir sale por donde entró y avisa al acabar, una sola vez', fakeAsync(() => {
      aviso().querySelector<HTMLButtonElement>('#cookie-consent-accept')!.click();
      harness.detectChanges();
      expect(aviso().classList).toContain('saliendo');
      expect(anfitrion().aceptados).withContext('mientras sale').toBe(0);
      aviso().querySelector<HTMLButtonElement>('#cookie-consent-reject')!.click();
      tick(MS_SALIDA_AVISO);
      expect(anfitrion().aceptados).toBe(1);
      expect(anfitrion().rechazos).withContext('el segundo toque no cuenta').toBe(0);
    }));
  });

  it('mientras está montado lo dice (el botón flotante de WhatsApp espera); al irse, deja de decirlo', async () => {
    const servicio = TestBed.inject(AvisoCookiesService);
    expect(servicio.enPantalla()).toBeTrue();
    await harness.navigateByUrl('/politica-cookies');
    expect(servicio.enPantalla()).toBeFalse();
  });
});
