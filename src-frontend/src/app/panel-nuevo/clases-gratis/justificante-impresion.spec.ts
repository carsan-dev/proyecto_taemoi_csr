import {
  CLASE_IMPRIMIENDO,
  imprimirJustificante,
  limpiarImpresionPendiente,
} from './justificante-impresion.component';

describe('imprimirJustificante', () => {
  afterEach(() => {
    limpiarImpresionPendiente();
    document.body.classList.remove(CLASE_IMPRIMIENDO);
  });

  it('pone la clase durante print() y la deja al volver, hasta afterprint', () => {
    let durante = false;
    spyOn(window, 'print').and.callFake(() => {
      durante = document.body.classList.contains(CLASE_IMPRIMIENDO);
    });

    imprimirJustificante(document);

    expect(durante).toBeTrue();
    expect(document.body.classList).toContain(CLASE_IMPRIMIENDO);
    window.dispatchEvent(new Event('afterprint'));
    expect(document.body.classList).not.toContain(CLASE_IMPRIMIENDO);
  });

  it('una impresión que no bloquea (print() vuelve al momento) mantiene la clase hasta afterprint', () => {
    spyOn(window, 'print');

    imprimirJustificante(document);

    expect(document.body.classList).toContain(CLASE_IMPRIMIENDO);
    window.dispatchEvent(new Event('afterprint'));
    expect(document.body.classList).not.toContain(CLASE_IMPRIMIENDO);
  });

  it('la quita aunque print() falle', () => {
    spyOn(window, 'print').and.throwError('bloqueado');

    expect(() => imprimirJustificante(document)).toThrow();

    expect(document.body.classList).not.toContain(CLASE_IMPRIMIENDO);
  });

  it('no acumula listeners de afterprint entre impresiones', () => {
    spyOn(window, 'print');
    const alta = spyOn(window, 'addEventListener').and.callThrough();
    const baja = spyOn(window, 'removeEventListener').and.callThrough();

    imprimirJustificante(document);
    imprimirJustificante(document);

    const altas = alta.calls.allArgs().filter(([tipo]) => tipo === 'afterprint').length;
    const bajas = baja.calls.allArgs().filter(([tipo]) => tipo === 'afterprint').length;
    expect(altas).toBe(2);
    expect(altas - bajas).withContext('solo queda un afterprint pendiente').toBe(1);
  });

  it('limpiarImpresionPendiente quita la clase si print() no ha vuelto', () => {
    spyOn(window, 'print').and.callFake(() => {
      limpiarImpresionPendiente();
      expect(document.body.classList).not.toContain(CLASE_IMPRIMIENDO);
    });

    imprimirJustificante(document);
  });
});
