import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ponerTokensDePrueba } from '../capas/tokens-prueba';
import { Elecciones } from './comparar-edicion';
import { DatoEnConflicto, DialogoConflictoComponent, VistaConflicto } from './dialogo-conflicto.component';

const PRECIO: DatoEnConflicto = { clave: 'precio', etiqueta: 'Precio', mio: { texto: '35,00 €' }, ahora: { texto: '38,00 €' } };
const NOTAS: DatoEnConflicto = {
  clave: 'notas',
  etiqueta: 'Observaciones',
  mio: { texto: 'Primera línea\n<b>segunda</b>', largo: true },
  ahora: { texto: 'Sin observaciones' },
};
const eleccion = (datos: DatoEnConflicto[], otrosCambios = false): VistaConflicto => ({ tipo: 'eleccion', datos, otrosCambios });

describe('DialogoConflictoComponent (pieza 5)', () => {
  let fixture: ComponentFixture<DialogoConflictoComponent>;
  let quitarTokens: () => void;
  let guardados: Elecciones[];
  let cierres: number;
  let reintentos: number;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [DialogoConflictoComponent], providers: [provideRouter([])] });
    quitarTokens = ponerTokensDePrueba();
  });

  afterEach(() => {
    fixture?.destroy();
    quitarTokens();
  });

  function montar(vista: VistaConflicto): void {
    guardados = [];
    cierres = 0;
    reintentos = 0;
    fixture = TestBed.createComponent(DialogoConflictoComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput('vista', vista);
    fixture.componentRef.setInput('volver', 'Volver al producto');
    fixture.componentInstance.guardar.subscribe((e) => guardados.push(e));
    fixture.componentInstance.cerrar.subscribe(() => cierres++);
    fixture.componentInstance.reintentar.subscribe(() => reintentos++);
    fixture.detectChanges();
  }

  const poner = (entrada: string, valor: unknown) => {
    fixture.componentRef.setInput(entrada, valor);
    fixture.detectChanges();
  };
  const el = <E extends HTMLElement>(selector: string) => fixture.nativeElement.querySelector(selector) as E;
  const todos = <E extends HTMLElement>(selector: string) => Array.from(fixture.nativeElement.querySelectorAll(selector)) as E[];
  const guardar = () => el<HTMLButtonElement>('.conflicto__guardar');
  const volver = () => el<HTMLButtonElement>('.conflicto__volver');
  const radio = (i: number) => todos<HTMLInputElement>('input[type=radio]')[i];
  const pulsar = (e: HTMLElement) => {
    e.click();
    fixture.detectChanges();
  };

  it('enseña cada dato con sus dos opciones, sin nada elegido y con los textos del boceto', () => {
    montar(eleccion([PRECIO, NOTAS]));

    expect(el('h2').textContent!.trim()).toBe('Otra persona ha cambiado lo mismo que tú');
    expect(el('.conflicto__intro').textContent).toBe('Elige qué se guarda.');
    expect(todos('fieldset legend').map((l) => l.textContent)).toEqual(['Precio', 'Observaciones']);
    expect(todos('fieldset:first-of-type label').map((l) => l.innerText.split('\n').filter(Boolean))).toEqual([
      ['Lo tuyo', '35,00 €'],
      ['Lo que hay ahora, de otra persona', '38,00 €'],
    ]);
    expect(todos<HTMLInputElement>('input').some((r) => r.checked)).toBeFalse();
    expect(todos('[pie]').map((b) => b.textContent!.trim())).toEqual(['Volver al producto', 'Guardar']);
    expect(el<HTMLDialogElement>('dialog').open).toBeTrue();
  });

  it('dice que mis otros cambios se guardan solo si los hay', () => {
    montar(eleccion([PRECIO], true));
    expect(el('.conflicto__intro').textContent).toBe('Elige qué se guarda. Tus otros cambios se guardan también.');
  });

  it('si vuelve a preguntar porque ha cambiado mientras elegía, lo dice antes', () => {
    montar({ tipo: 'eleccion', datos: [PRECIO], otrosCambios: true, otraVez: true });
    expect(el('.conflicto__intro').textContent).toBe(
      'Ha vuelto a cambiar mientras elegías. Elige qué se guarda. Tus otros cambios se guardan también.'
    );
  });

  it('el foco empieza en el contenido y Tab llega a la primera opción', () => {
    montar(eleccion([PRECIO]));
    expect(document.activeElement).toBe(el('.conflicto'));
    expect(el('.conflicto').compareDocumentPosition(radio(0)) & Node.DOCUMENT_POSITION_CONTAINED_BY).toBeTruthy();
  });

  it('conserva los saltos de línea y no interpreta el texto como HTML', () => {
    montar(eleccion([NOTAS]));
    const valor = el('.conflicto__valor');
    expect(valor.textContent).toBe('Primera línea\n<b>segunda</b>');
    expect(valor.children.length).toBe(0);
    expect(getComputedStyle(valor).whiteSpace).toBe('pre-wrap');
  });

  it('sin elegir, «Guardar» no emite: dice qué falta y lleva el foco a ese grupo', () => {
    montar(eleccion([PRECIO, NOTAS]));
    expect(guardar().getAttribute('aria-disabled')).toBe('true');
    expect(guardar().disabled).toBeFalse();
    pulsar(radio(0));
    expect(guardar().getAttribute('aria-disabled')).toBe('true');

    pulsar(guardar());

    expect(guardados).toEqual([]);
    expect(el('[role=alert]').textContent).toBe('Elige una opción en «Observaciones».');
    expect(document.activeElement).toBe(radio(2));
    expect(radio(2).checked).toBeFalse();

    pulsar(radio(3));
    expect(el('[role=alert]').textContent).toBe('');
    expect(guardar().hasAttribute('aria-disabled')).toBeFalse();
    pulsar(guardar());
    expect(guardados).toEqual([{ precio: 'mio', notas: 'ahora' }]);
  });

  it('cambiar de idea deja solo la última elección', () => {
    montar(eleccion([PRECIO]));
    pulsar(radio(0));
    pulsar(radio(1));
    expect([radio(0).checked, radio(1).checked]).toEqual([false, true]);
    pulsar(guardar());
    expect(guardados).toEqual([{ precio: 'ahora' }]);
  });

  it('Esc, el velo, la X y «Volver» cierran sin guardar', () => {
    montar(eleccion([PRECIO]));
    const dialogo = el<HTMLDialogElement>('dialog');
    dialogo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(cierres).toBe(1);
    dialogo.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 3, clientY: 3 }));
    expect(cierres).toBe(2);
    el('[aria-label=Cerrar]').click();
    expect(cierres).toBe(3);
    volver().click();
    expect(cierres).toBe(4);
    expect(guardados).toEqual([]);
  });

  it('mientras guarda dice «Guardando…», no se cierra, no cambia y no vuelve a guardar', () => {
    montar(eleccion([PRECIO]));
    pulsar(radio(0));
    guardar().focus();
    poner('guardando', true);

    expect(guardar().textContent!.trim()).toBe('Guardando…');
    expect(guardar().getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).withContext('conserva el foco').toBe(guardar());
    el('dialog').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    el('dialog').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 3, clientY: 3 }));
    el('[aria-label=Cerrar]').click();
    volver().click();
    guardar().click();
    fixture.componentInstance.alGuardar();
    expect([cierres, guardados.length]).toEqual([0, 0]);
    expect(radio(1).matches(':disabled')).toBeTrue();
  });

  it('otra ronda borra lo elegido y devuelve el foco al principio', () => {
    montar(eleccion([PRECIO]));
    pulsar(radio(0));
    guardar().focus();

    poner('vista', eleccion([{ ...PRECIO, ahora: { texto: '40,00 €' } }]));

    expect(todos<HTMLInputElement>('input').some((r) => r.checked)).toBeFalse();
    expect(todos('.conflicto__valor')[1].textContent).toBe('40,00 €');
    expect(document.activeElement).toBe(el('.conflicto'));
    pulsar(guardar());
    expect(guardados).toEqual([]);
  });

  it('si no se pudo releer, lo dice, deja reintentar y «Guardar» no hace nada', () => {
    montar({ tipo: 'fallo' });
    expect(el('.conflicto__fallo p').textContent).toBe(
      'No se ha podido ver lo que ha guardado la otra persona. Lo que has escrito sigue aquí.'
    );
    expect(todos('input').length).toBe(0);
    expect(guardar().getAttribute('aria-disabled')).toBe('true');
    pulsar(guardar());
    expect(guardados).toEqual([]);

    const reintentar = el<HTMLButtonElement>('.conflicto__fallo button');
    expect(reintentar.textContent!.trim()).toBe('Reintentar');
    pulsar(reintentar);
    poner('releyendo', true);
    pulsar(reintentar);
    expect(reintentos).withContext('ocupado no atiende otro clic').toBe(1);
    volver().click();
    expect(cierres).withContext('releer no impide salir').toBe(1);
  });

  it('con contenido largo se desplaza el cuerpo y el pie queda a la vista', () => {
    const largo = { texto: 'Una línea de observaciones\n'.repeat(80), largo: true };
    montar(eleccion([{ ...NOTAS, mio: largo, ahora: largo }]));
    const cuerpo = el('.dp__cuerpo');
    expect(cuerpo.scrollHeight).toBeGreaterThan(cuerpo.clientHeight);
    expect(guardar().getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(el('h2').getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
  });
});
