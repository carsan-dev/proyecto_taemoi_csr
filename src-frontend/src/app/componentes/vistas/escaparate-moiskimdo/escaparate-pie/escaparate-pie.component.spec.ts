import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { EscaparatePieComponent } from './escaparate-pie.component';

describe('EscaparatePieComponent', () => {
  it('«Configurar cookies» está en la línea legal, tras «Cookies», y reabre el aviso', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const reabrir = spyOn(TestBed.inject(AvisoCookiesService), 'reabrir');
    const fixture = TestBed.createComponent(EscaparatePieComponent);
    fixture.detectChanges();

    const legal = (fixture.nativeElement as HTMLElement).querySelector('.legal')!;
    const textos = Array.from(legal.querySelectorAll('a, button')).map((e) => e.textContent!.trim());
    expect(textos.indexOf('Configurar cookies')).toBe(textos.indexOf('Cookies') + 1);

    const boton = Array.from(legal.querySelectorAll('button')).find((b) => b.textContent!.trim() === 'Configurar cookies')!;
    boton.click();
    expect(reabrir).toHaveBeenCalledTimes(1);
  });

  it('«Clases»: los cinco deportes, Horarios, Tarifas, Preinscripción y Eventos', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(EscaparatePieComponent);
    fixture.detectChanges();

    const columna = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('h3')).find(
      (h) => h.textContent!.trim() === 'Clases'
    )!.parentElement!;
    const enlaces = Array.from(columna.querySelectorAll('a'));
    expect(enlaces.map((a) => [a.textContent!.trim(), a.getAttribute('href')])).toEqual([
      ['Taekwondo', '/taekwondo'],
      ['Kickboxing Light', '/kickboxing'],
      ['Pilates Balance', '/pilates'],
      ['Defensa personal femenina', '/defensa-personal-femenina'],
      ['Acondicionamiento físico', '/acondicionamiento-fisico'],
      ['Horarios', '/horarios'],
      ['Tarifas', '/tarifas'],
      ['Preinscripción', '/preinscripcion'],
      ['Eventos', '/eventos'],
    ]);
  });

  it('la firma: escudo de 56 px decorativo y diferido delante del nombre en texto', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(EscaparatePieComponent);
    fixture.detectChanges();

    const firma = (fixture.nativeElement as HTMLElement).querySelector('h3.firma')!;
    const escudo = firma.querySelector<HTMLImageElement>('img.escudo')!;
    expect(firma.firstElementChild).toBe(escudo);
    expect(escudo.getAttribute('alt')).toBe('');
    expect(escudo.getAttribute('loading')).toBe('lazy');
    expect([escudo.getAttribute('width'), escudo.getAttribute('height')]).toEqual(['56', '56']);
    expect(escudo.getAttribute('srcset')).toBe(
      'assets/media/logo-moiskimdo-112.webp 1x, assets/media/logo-moiskimdo-224.webp 2x'
    );
    expect(firma.textContent!.trim()).toBe("Moi's Kim Do");
  });
});
