import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';

import { CONSULTA_HOJA } from '../capas/capa-modal';
import { SALIDA_HOJA_MS, deslizarAsa } from '../hoja/asa-hoja-prueba';
import { PagoVencido } from '../../interfaces/profesor';
import { HojaRallasComponent } from './hoja-rallas.component';

describe('HojaRallasComponent (hoja de rayas, decisiones 510-513)', () => {
  let fixture: ComponentFixture<HojaRallasComponent>;
  let pasos: number[];
  let aptos: number;
  let cierres: number;

  const dialogo = () => fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
  const texto = (n: Element | null | undefined) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const paso = (p: number) => dialogo().querySelector<HTMLButtonElement>(`[data-paso="${p}"]`)!;
  const deshabilitados = () =>
    Array.from(dialogo().querySelectorAll<HTMLButtonElement>('[data-paso]')).filter((b) => b.getAttribute('aria-disabled') === 'true').map((b) => texto(b));

  const requisitos = () =>
    Array.from(dialogo().querySelectorAll<HTMLElement>('pn-requisitos-grado [data-req]')).map((r) => `${texto(r)}:${r.querySelector('svg')!.getAttribute('class')!.split('--')[1]}`);
  const avisoRequisitos = () => texto(dialogo().querySelector('pn-requisitos-grado[role="status"] .oculto'));

  function crear(medias: number, extra: Partial<{ genero: string | null; enCurso: boolean; apto: boolean; tiempo: boolean | null }> = {}): void {
    fixture = TestBed.createComponent(HojaRallasComponent);
    fixture.componentRef.setInput('nombre', 'Lucía Romero Gil');
    fixture.componentRef.setInput('nombreCorto', 'Lucía');
    fixture.componentRef.setInput('subtitulo', 'Taekwondo · Verde');
    fixture.componentRef.setInput('color1', '#008000');
    fixture.componentRef.setInput('medias', medias);
    fixture.componentRef.setInput('genero', extra.genero ?? null);
    fixture.componentRef.setInput('enCurso', extra.enCurso ?? false);
    fixture.componentRef.setInput('esApto', extra.apto ?? false);
    fixture.componentRef.setInput('cumpleTiempo', extra.tiempo === undefined ? false : extra.tiempo);
    pasos = [];
    aptos = 0;
    cierres = 0;
    fixture.componentInstance.paso.subscribe((p) => pasos.push(p));
    fixture.componentInstance.apto.subscribe(() => aptos++);
    fixture.componentInstance.cerrar.subscribe(() => cierres++);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  function cambiarMedias(medias: number): void {
    fixture.componentRef.setInput('medias', medias);
    fixture.detectChanges();
  }

  beforeEach(() => TestBed.configureTestingModule({ imports: [HojaRallasComponent] }));
  afterEach(() => {
    fixture.destroy();
    fixture.nativeElement.remove();
  });

  it('abre modal con el nombre, la disciplina y el grado, la punta grande y la cuenta', () => {
    crear(5);
    expect(dialogo().open).toBeTrue();
    expect(texto(dialogo().querySelector('h2'))).toBe('Lucía Romero Gil');
    expect(texto(dialogo().querySelector('.rallas-hoja__sub'))).toBe('Taekwondo · Verde');
    expect(dialogo().querySelector('pn-cinturon svg[data-tamano="hoja"]')).not.toBeNull();
    expect(texto(dialogo().querySelector('[data-cuenta]'))).toBe('2 y media de 5 rayas');
    expect(texto(dialogo().querySelector('.rallas-hoja__falta'))).toBe('Le faltan 2 y media para el examen.');
    expect(Array.from(dialogo().querySelectorAll('[data-paso]')).map((b) => texto(b))).toEqual(['− Una', '− Media', '+ Media', '+ Una']);
    expect(deshabilitados()).toEqual([]);
    expect(dialogo().querySelector('[data-nota]')).toBeNull();
    expect(dialogo().querySelector('[data-apto]')).toBeNull();
  });

  it('el foco empieza en el primer paso que se puede dar', () => {
    crear(0);
    expect(document.activeElement).toBe(paso(1));
  });

  it('deshabilitados del boceto (aria-disabled, siguen enfocables) con su nota', () => {
    crear(0);
    expect(deshabilitados()).toEqual(['− Una', '− Media']);
    expect(texto(dialogo().querySelector('[data-nota]'))).toBe('Aún no tiene rayas.');
    expect(paso(-2).disabled).toBeFalse();
    cambiarMedias(1);
    expect(deshabilitados()).toEqual(['− Una']);
    expect(texto(dialogo().querySelector('[data-nota]'))).toBe('Solo tiene media raya.');
    cambiarMedias(9);
    expect(deshabilitados()).toEqual(['+ Una']);
    expect(texto(dialogo().querySelector('[data-nota]'))).toBe('Solo cabe media raya más.');
    cambiarMedias(10);
    expect(deshabilitados()).toEqual(['+ Media', '+ Una']);
  });

  it('un paso habilitado se emite; uno deshabilitado no', () => {
    crear(1);
    paso(-2).click();
    paso(-1).click();
    paso(2).click();
    expect(pasos).toEqual([-1, 2]);
  });

  it('con una llamada en curso no se emite nada (sin dobles toques)', () => {
    crear(4, { enCurso: true });
    paso(1).click();
    expect(pasos).toEqual([]);
    expect(dialogo().querySelector('[role="group"]')!.getAttribute('aria-busy')).toBe('true');
  });

  it('con 10 medias: «Lucía ha completado sus 5 rayas.» y «Marcar apta para examen»', () => {
    crear(10, { genero: 'FEMENINO' });
    expect(texto(dialogo().querySelector('.rallas-hoja__completa'))).toBe('Lucía ha completado sus 5 rayas.');
    const apto = dialogo().querySelector<HTMLButtonElement>('[data-apto]')!;
    expect(texto(apto)).toBe('Marcar apta para examen');
    expect(dialogo().querySelector('.rallas-hoja__falta')).toBeNull();
    apto.click();
    expect(aptos).toBe(1);
  });

  it('sin género en la ficha: «Marcar apto para examen»', () => {
    crear(10);
    expect(texto(dialogo().querySelector('[data-apto]'))).toBe('Marcar apto para examen');
  });

  it('la fila de pasos no se mueve de 0 a 9 medias, a 320, 375 y 440 px de hoja', () => {
    crear(0);
    for (const ancho of [320, 375, 440]) {
      dialogo().style.width = `${ancho}px`;
      dialogo().style.maxWidth = 'none';
      cambiarMedias(0);
      const sinRallas = paso(1).getBoundingClientRect().top - dialogo().getBoundingClientRect().top;
      const cuenta = dialogo().querySelector('.rallas-hoja__cuenta')!.getBoundingClientRect();
      const punta = dialogo().querySelector('pn-cinturon')!.getBoundingClientRect();
      for (let m = 1; m <= 9; m++) {
        cambiarMedias(m);
        expect(paso(1).getBoundingClientRect().top - dialogo().getBoundingClientRect().top).withContext(`${ancho}px, ${m} medias`).toBe(sinRallas);
        expect(dialogo().querySelector('.rallas-hoja__cuenta')!.getBoundingClientRect().left).toBeGreaterThanOrEqual(punta.right - 1);
      }
      expect(cuenta.left).toBeGreaterThanOrEqual(punta.right - 1);
    }
  });

  it('un paso deshabilitado sigue apagado con el foco puesto', () => {
    crear(0);
    const css = getComputedStyle(paso(-2));
    const antes = [css.backgroundColor, css.color, css.borderTopColor, css.cursor];
    paso(-2).focus();
    expect(document.activeElement).toBe(paso(-2));
    expect([css.backgroundColor, css.color, css.borderTopColor, css.cursor]).toEqual(antes);
    expect(css.cursor).toBe('not-allowed');
  });

  it('Esc y la X cierran', () => {
    crear(3);
    dialogo().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    dialogo().querySelector<HTMLButtonElement>('[aria-label="Cerrar"]')!.click();
    expect(cierres).toBe(2);
  });

  it('d546: en la hoja, deslizar el asa hacia abajo cierra, como Esc', fakeAsync(() => {
    spyOn(window, 'matchMedia').and.callFake(
      (consulta: string) =>
        ({ matches: consulta === CONSULTA_HOJA, media: consulta, addEventListener: () => undefined, removeEventListener: () => undefined }) as unknown as MediaQueryList
    );
    crear(3);
    expect(dialogo().classList).toContain('rallas-hoja--hoja');
    deslizarAsa(dialogo().querySelector('.rallas-hoja__asa')!);
    tick(SALIDA_HOJA_MS);
    expect(cierres).toBe(1);
    expect(dialogo().style.transform).toBe('');
  }));

  it('con 10 medias y ya apta: sin botón, con su nota y con quitar activo', () => {
    crear(10, { genero: 'FEMENINO', apto: true });
    expect(dialogo().querySelector('[data-apto]')).toBeNull();
    expect(deshabilitados()).toEqual(['+ Media', '+ Una']);
    expect(texto(dialogo().querySelector('.rallas-hoja__nota'))).toBe('Las rayas se quedan hasta que cambie de grado.');
    paso(-1).click();
    expect(pasos).toEqual([-1]);
    fixture.componentInstance.marcarApto();
    expect(aptos).toBe(0);
  });

  it('con menos de 10 y apto, sin la nota de que se quedan', () => {
    crear(9, { apto: true });
    expect(texto(dialogo().querySelector('.rallas-hoja__nota'))).toBe('Solo cabe media raya más.');
  });

  describe('«Tiempo» y «Apto/Apta» en la cabecera (boceto-hoja-rayas-tiempo-apto)', () => {
    it('los cuatro estados, con 10 rayas o sin ellas, y nunca «Listo/Lista»', () => {
      crear(0);
      for (const medias of [0, 7, 10]) {
        for (const [genero, apto] of [[null, 'Apto'], ['FEMENINO', 'Apta']] as const) {
          for (const tiempo of [false, true]) {
            for (const esApto of [false, true]) {
              for (const [campo, valor] of Object.entries({ medias, genero, cumpleTiempo: tiempo, esApto })) fixture.componentRef.setInput(campo, valor);
              fixture.detectChanges();
              expect(requisitos()).toEqual([`Tiempo:${tiempo ? 'si' : 'no'}`, `${apto}:${esApto ? 'si' : 'no'}`]);
              expect(texto(dialogo().querySelector('.rallas-hoja__cabecera'))).not.toMatch(/list[oa]/i);
            }
          }
        }
      }
    });

    it('va bajo el subtítulo, a 14 px, y ya no hay etiqueta junto a la cuenta', () => {
      crear(10, { apto: true, tiempo: true });
      const linea = dialogo().querySelector<HTMLElement>('pn-requisitos-grado')!;
      expect(linea.previousElementSibling!.classList).toContain('rallas-hoja__sub');
      expect(getComputedStyle(linea.querySelector('svg')!).width).toBe('14px');
      expect(texto(dialogo().querySelector('.rallas-hoja__cuenta'))).toBe('5 de 5 rayas');
    });

    it('sin el dato del tiempo no se inventa: solo «Apto»', () => {
      crear(4, { tiempo: null });
      expect(requisitos()).toEqual(['Apto:no']);
      expect(avisoRequisitos()).toBe('Para pasar de grado: sin apto.');
    });

    it('al marcar apta cambia al momento y el lector lo oye una vez; las rayas no tocan el tiempo', () => {
      crear(8, { genero: 'FEMENINO', tiempo: true });
      const region = dialogo().querySelector('pn-requisitos-grado[role="status"]')!;
      cambiarMedias(10);
      expect(requisitos()).toEqual(['Tiempo:si', 'Apta:no']);
      expect(avisoRequisitos()).toBe('Para pasar de grado: tiempo cumplido; sin apto.');
      fixture.componentRef.setInput('esApto', true);
      fixture.detectChanges();
      expect(dialogo().querySelector('pn-requisitos-grado')).withContext('la misma región, con otro texto').toBe(region);
      expect(requisitos()).toEqual(['Tiempo:si', 'Apta:si']);
      expect(avisoRequisitos()).toBe('Para pasar de grado: tiempo cumplido; apta para examen.');
      const avisos = Array.from(dialogo().querySelectorAll('[role="status"]')).filter((n) => /apta/i.test(texto(n.querySelector('.oculto') ?? n)));
      expect(avisos.length).toBe(1);
    });

    it('el pago va en su propia línea, bajo «Tiempo» y «Apto», con su texto', () => {
      crear(8, { genero: 'FEMENINO', tiempo: true });
      const casos: [PagoVencido[], string, string][] = [
        [[], 'Pago al día', 'si'],
        [['MENSUALIDAD'], 'Mensualidad sin pagar', 'aviso'],
        [['EXAMEN'], 'Examen sin pagar', 'aviso'],
        [['MENSUALIDAD', 'EXAMEN'], 'Mensualidad y examen sin pagar', 'aviso'],
      ];
      for (const ancho of [320, 440]) {
        dialogo().style.width = `${ancho}px`;
        dialogo().style.maxWidth = 'none';
        for (const [pagos, esperado, marca] of casos) {
          fixture.componentRef.setInput('pagosVencidos', pagos);
          fixture.detectChanges();
          const pago = dialogo().querySelector<HTMLElement>('pn-pago-alumno')!;
          const linea = dialogo().querySelector<HTMLElement>('pn-requisitos-grado')!;
          expect(texto(pago)).toBe(esperado);
          expect(pago.querySelector('svg')!.classList).toContain(`marca--${marca}`);
          expect(getComputedStyle(pago.querySelector('svg')!).width).toBe('14px');
          expect(linea.nextElementSibling).toBe(pago);
          expect(pago.getBoundingClientRect().top).toBeGreaterThanOrEqual(linea.getBoundingClientRect().bottom);
        }
      }
    });

    it('sin el dato del pago no se pinta nada', () => {
      crear(8);
      expect(dialogo().querySelector('pn-pago-alumno')).toBeNull();
      fixture.componentRef.setInput('pagosVencidos', null);
      fixture.detectChanges();
      expect(dialogo().querySelector('pn-pago-alumno')).toBeNull();
    });

    it('el lector lee el pago una vez, fuera del aviso de los requisitos, y deber no bloquea nada', () => {
      crear(8, { tiempo: true });
      fixture.componentRef.setInput('pagosVencidos', ['MENSUALIDAD', 'EXAMEN']);
      fixture.detectChanges();
      const pago = dialogo().querySelector('pn-pago-alumno')!;
      expect(pago.closest('[role="status"]')).toBeNull();
      expect(avisoRequisitos()).toBe('Para pasar de grado: tiempo cumplido; sin apto.');
      expect(texto(dialogo()).match(/sin pagar/g)!.length).toBe(1);
      expect(deshabilitados()).toEqual([]);
      paso(2).click();
      expect(pasos).toEqual([2]);
      cambiarMedias(10);
      dialogo().querySelector<HTMLButtonElement>('[data-apto]')!.click();
      expect(aptos).toBe(1);
      expect(texto(pago)).toBe('Mensualidad y examen sin pagar');
    });

    it('los pasos no se mueven entre estados, a 320, 390 y 440 px', () => {
      crear(0);
      for (const ancho of [320, 390, 440]) {
        dialogo().style.width = `${ancho}px`;
        dialogo().style.maxWidth = 'none';
        const alturas = new Set<number>();
        for (const medias of [0, 7, 10]) {
          for (const tiempo of [false, true]) {
            for (const esApto of [false, true]) {
              for (const [campo, valor] of Object.entries({ medias, cumpleTiempo: tiempo, esApto })) fixture.componentRef.setInput(campo, valor);
              fixture.detectChanges();
              alturas.add(Math.round(paso(1).getBoundingClientRect().top - dialogo().getBoundingClientRect().top));
            }
          }
        }
        expect(alturas.size).withContext(`${ancho}px: ${[...alturas]}`).toBe(1);
      }
    });
  });
});
