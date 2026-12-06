import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { EscaparatePrimeraClaseComponent } from './escaparate-primera-clase.component';

describe('EscaparatePrimeraClaseComponent', () => {
  it('«Cómo es la clase de:» enlaza las cinco clases, Acondicionamiento físico la última', () => {
    TestBed.configureTestingModule({ imports: [EscaparatePrimeraClaseComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(EscaparatePrimeraClaseComponent);
    fixture.detectChanges();
    const enlaces = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('.como a'));
    expect(enlaces.map((a) => [a.textContent?.trim(), a.getAttribute('href')])).toEqual([
      ['Taekwondo', '/taekwondo'],
      ['Kickboxing Light', '/kickboxing'],
      ['Pilates Balance', '/pilates'],
      ['Defensa personal femenina', '/defensa-personal-femenina'],
      ['Acondicionamiento físico', '/acondicionamiento-fisico'],
    ]);
  });
});
