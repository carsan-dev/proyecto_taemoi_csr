import { TestBed } from '@angular/core/testing';

import { EscaparateMoiskimdoComponent } from './escaparate-moiskimdo.component';

describe('EscaparateMoiskimdoComponent', () => {
  it('se crea y pinta el h1', () => {
    const fixture = TestBed.createComponent(EscaparateMoiskimdoComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
    expect(fixture.nativeElement.querySelector('main h1').textContent).toContain('Pasa al tatami.');
  });
});
