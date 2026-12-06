import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import { EscaparateHojaComponent } from './escaparate-hoja.component';
import { CLASE_WEB } from '../marca-web';
import { EscaparateInteriorComponent } from './escaparate-interior.component';
import { EscaparateReservaInteriorService } from './escaparate-reserva-interior.service';

@Component({
  standalone: true,
  imports: [EscaparateInteriorComponent, EscaparateHojaComponent],
  template: `
    <app-escaparate-interior
      titulo="Prueba"
      entrada="Una línea de entrada."
      idTitulo="h1-prueba"
      [enlacesCierre]="[{ texto: 'Ver tarifas →', ruta: '/tarifas' }, { texto: 'Contactar →', ruta: '/contacto' }]"
      [barraReserva]="barra"
      [conCierre]="cierre"
    >
      <p cabeza class="en-cabeza">Filtro</p>
      <app-escaparate-hoja><p class="dentro">Contenido</p></app-escaparate-hoja>
      <app-escaparate-hoja [papel]="true"><p>Otra</p></app-escaparate-hoja>
    </app-escaparate-interior>
  `,
})
class PaginaInteriorComponent {
  barra = true;
  cierre = true;
}

@Component({ standalone: true, template: '' })
class VaciaComponent {}

describe('EscaparateInteriorComponent (marco de las páginas interiores)', () => {
  let harness: RouterTestingHarness;

  const el = () => harness.routeNativeElement as HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: VaciaComponent },
          { path: 'horarios', component: PaginaInteriorComponent },
          { path: 'tarifas', component: VaciaComponent },
        ]),
      ],
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/horarios');
  });

  it('cabecera de la home, sólida, con la marca enlazando a la home y la página actual con aria-current', () => {
    const cabecera = el().querySelector('app-escaparate-cabecera header')!;
    expect(cabecera.classList).toContain('es-solida');
    expect(cabecera.querySelector('a.marca')!.getAttribute('href')).toBe('/');
    const actuales = Array.from(cabecera.querySelectorAll('[aria-current=page]')).map((a) => a.textContent!.trim());
    expect(actuales).toEqual(['Horarios', 'Horarios']);
  });

  it('título sobre el tablón con la sección etiquetada, entrada y contenido proyectado en la cabeza y en las hojas', () => {
    const h1 = el().querySelector('h1')!;
    expect(h1.textContent).toBe('Prueba');
    expect(el().querySelector('section.pagina')!.getAttribute('aria-labelledby')).toBe('h1-prueba');
    expect(h1.id).toBe('h1-prueba');
    expect(el().querySelector('.entrada')!.textContent).toBe('Una línea de entrada.');
    expect(el().querySelector('.cabeza .en-cabeza')).not.toBeNull();
    expect(el().querySelector('.contenido app-escaparate-hoja .dentro')).not.toBeNull();
  });

  it('el h1 se revela por palabras con máscara: texto entero en aria-label y cada trozo oculto a lectores', () => {
    const h1 = el().querySelector('h1')!;
    expect(h1.getAttribute('aria-label')).toBe('Prueba');
    const mascaras = Array.from(h1.querySelectorAll('.mascara'));
    expect(mascaras.length).toBe(1);
    expect(mascaras.every((m) => m.getAttribute('aria-hidden') === 'true')).toBeTrue();
    expect(h1.querySelector('.mascara > .trozo')!.textContent).toBe('Prueba');
  });

  it('las entradillas se enfocan: la de la cabeza va tras su h1 y la del cierre espera a verse', () => {
    const h1 = el().querySelector('h1')!;
    expect(h1.nextElementSibling!.classList).toContain('entrada');
    expect(el().querySelector('app-escaparate-cierre .linea')!.hasAttribute('escaparatealver')).toBeTrue();
  });

  it('cada hoja lleva dos chinchetas decorativas; la de papel, su clase', () => {
    const hojas = el().querySelectorAll('app-escaparate-hoja');
    expect(hojas[0].querySelectorAll('.chincheta[aria-hidden=true]').length).toBe(2);
    expect(hojas[1].classList).toContain('papel');
  });

  it('las hojas que llegan con la página se cuelgan por orden; las que llegan después, no (pieza 1)', () => {
    const hojas = Array.from(el().querySelectorAll<HTMLElement>('app-escaparate-hoja'));
    expect(hojas.map((h) => h.style.getPropertyValue('--i'))).toEqual(['0', '1']);
    // Cada una se cuelga o, si quedó por debajo de la pantalla, espera a que se baje (pieza 2).
    expect(hojas.every((h) => h.classList.contains('cuelga') || h.classList.contains('revela'))).toBeTrue();
    const interior = harness.routeDebugElement!.query(By.directive(EscaparateInteriorComponent))
      .componentInstance as EscaparateInteriorComponent;
    expect(interior.turnoDeHoja()).withContext('ya pintada la página').toBeNull();
  });

  it('marca el body como web mientras se ve (el aviso de cookies lo lee) y lo desmarca al irse', async () => {
    expect(document.body.classList).toContain(CLASE_WEB);
    await harness.navigateByUrl('/tarifas');
    expect(document.body.classList).not.toContain(CLASE_WEB);
  });

  it('cierre: cartel, «Pide tu clase gratis» a la reserva de la home y los enlaces de la página', () => {
    const cierre = el().querySelector('app-escaparate-cierre')!;
    expect(cierre.querySelector('h2')!.textContent).toBe('La primera clase es gratis para todos.');
    expect(cierre.querySelector('a.boton')!.getAttribute('href')).toBe('/#reserva');
    expect(cierre.querySelector('a.boton')!.classList).withContext('botón principal: sube al pasar el ratón').toContain('eleva');
    expect(Array.from(cierre.querySelectorAll('.otros a')).map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Ver tarifas →', '/tarifas'],
      ['Contactar →', '/contacto'],
    ]);
    // La flecha va aparte (avanza al pasar el ratón) y no se lee.
    const flechas = Array.from(cierre.querySelectorAll('.otros a > .flecha-t'));
    expect(flechas.map((f) => [f.textContent, f.getAttribute('aria-hidden')])).toEqual([
      ['→', 'true'],
      ['→', 'true'],
    ]);
    expect(cierre.querySelector('img.maki')!.getAttribute('src')).toContain('maki-invitar');
  });

  it('el botón flotante de WhatsApp sale con el scroll y, con el cierre (y su Maki) a la vista, solo se esconde su Maki', () => {
    const interior = harness.routeDebugElement!.query(By.directive(EscaparateInteriorComponent))
      .componentInstance as EscaparateInteriorComponent;
    const flotante = () => el().querySelector('app-escaparate-whatsapp .flotante')!;
    expect(flotante().classList).withContext('sin scroll').not.toContain('es-visible');
    interior.flotanteVisible.set(true);
    harness.detectChanges();
    expect(flotante().classList).toContain('es-visible');
    interior.cierreVisible.set(true);
    harness.detectChanges();
    expect(flotante().classList).withContext('el botón se queda').toContain('es-visible');
    expect(flotante().classList).toContain('sin-maki');
    interior.cierreVisible.set(false);
    harness.detectChanges();
    expect(flotante().classList).not.toContain('sin-maki');
  });

  it('pie de la home y barra fija del móvil, oculta al llegar (no tabulable)', () => {
    expect(el().querySelector('app-escaparate-pie footer')).not.toBeNull();
    const barra = el().querySelector('app-escaparate-barra-reserva .barra')!;
    expect(barra.classList).not.toContain('es-visible');
    expect(barra.hasAttribute('inert')).toBeTrue();
  });

  it('sin barra cuando la página no la quiere (Contacto)', async () => {
    const pagina = harness.routeDebugElement!.componentInstance as PaginaInteriorComponent;
    pagina.barra = false;
    harness.fixture.componentRef.changeDetectorRef.markForCheck();
    harness.detectChanges();
    expect(el().querySelector('app-escaparate-barra-reserva')).toBeNull();
  });

  it('sin cierre cuando la página no lo quiere (legales): tras el contenido va el pie', () => {
    const pagina = harness.routeDebugElement!.componentInstance as PaginaInteriorComponent;
    pagina.cierre = false;
    pagina.barra = false;
    harness.fixture.componentRef.changeDetectorRef.markForCheck();
    harness.detectChanges();
    expect(el().querySelector('app-escaparate-cierre')).toBeNull();
    expect(el().querySelector('app-escaparate-pie footer')).not.toBeNull();
  });

  it('«Clase gratis» de la cabecera navega a la reserva de la home', async () => {
    const router = TestBed.inject(Router);
    el().querySelector<HTMLButtonElement>('.menu button.boton')!.click();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/#reserva');
  });
});

describe('EscaparateReservaInteriorService', () => {
  it('irAReserva navega a la home con el fragmento #reserva', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), EscaparateReservaInteriorService] });
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const servicio: EscaparateReservaService = TestBed.inject(EscaparateReservaInteriorService);
    servicio.irAReserva();
    expect(navigate).toHaveBeenCalledOnceWith(['/'], { fragment: 'reserva' });
  });
});
