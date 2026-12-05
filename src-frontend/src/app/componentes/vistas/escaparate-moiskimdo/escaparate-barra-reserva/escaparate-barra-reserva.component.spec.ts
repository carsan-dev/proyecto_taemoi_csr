import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import { EscaparateBarraReservaComponent } from './escaparate-barra-reserva.component';

@Component({
  standalone: true,
  imports: [EscaparateBarraReservaComponent],
  template: `@if (montada()) {
    <app-escaparate-barra-reserva [visible]="visible()" />
  }`,
})
class AnfitrionComponent {
  readonly montada = signal(true);
  readonly visible = signal(false);
}

describe('EscaparateBarraReservaComponent', () => {
  const marcada = () => document.body.classList.contains('con-barra-reserva');

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: EscaparateReservaService, useValue: { irAReserva: jasmine.createSpy('irAReserva') } }],
    });
  });

  afterEach(() => document.body.classList.remove('con-barra-reserva'));

  it('marca el body mientras se ve (el aviso de cookies sube encima) y lo desmarca al ocultarse o desmontarse', () => {
    const fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.detectChanges();
    expect(marcada()).withContext('oculta').toBeFalse();
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    expect(marcada()).withContext('a la vista').toBeTrue();
    fixture.componentInstance.visible.set(false);
    fixture.detectChanges();
    expect(marcada()).withContext('oculta otra vez').toBeFalse();
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    fixture.componentInstance.montada.set(false);
    fixture.detectChanges();
    expect(marcada()).withContext('desmontada').toBeFalse();
  });

  it('«Pide tu clase gratis» va a la reserva', () => {
    const fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.barra button')!.click();
    expect(TestBed.inject(EscaparateReservaService).irAReserva).toHaveBeenCalledTimes(1);
  });
});
