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
});
