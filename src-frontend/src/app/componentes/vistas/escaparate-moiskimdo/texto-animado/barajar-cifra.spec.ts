import { fakeAsync, tick } from '@angular/core/testing';

import { MS_BARAJAR, MS_PASO_BARAJAR, barajar, digitosAlAzar } from './barajar-cifra';

describe('barajar cifras (tarifas)', () => {
  it('los dígitos al azar tienen el mismo largo y respetan lo que no es dígito', () => {
    const azar = () => 0.71;
    expect(digitosAlAzar('32', azar)).toBe('77');
    expect(digitosAlAzar('1.250', azar)).toBe('7.777');
    expect(digitosAlAzar('25').length).toBe(2);
  });

  it(`baraja ${MS_BARAJAR} ms en pasos de ${MS_PASO_BARAJAR} ms y termina (sin pintar la cifra falsa al final)`, fakeAsync(() => {
    const pintadas: string[] = [];
    const fin = jasmine.createSpy('fin');
    barajar('30', (t) => pintadas.push(t), fin, () => 0.5);
    expect(pintadas).toEqual(['55']);
    tick(MS_BARAJAR - MS_PASO_BARAJAR);
    expect(fin).not.toHaveBeenCalled();
    tick(MS_PASO_BARAJAR);
    expect(fin).toHaveBeenCalledTimes(1);
    expect(pintadas.length).toBe(Math.ceil(MS_BARAJAR / MS_PASO_BARAJAR));
    tick(1000);
    expect(fin).toHaveBeenCalledTimes(1);
  }));

  it('se puede parar a mitad: no termina ni deja temporizadores', fakeAsync(() => {
    const fin = jasmine.createSpy('fin');
    const parar = barajar('30', () => undefined, fin);
    tick(100);
    parar();
    tick(1000);
    expect(fin).not.toHaveBeenCalled();
  }));
});
