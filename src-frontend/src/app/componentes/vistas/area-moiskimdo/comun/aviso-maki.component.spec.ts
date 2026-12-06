import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AreaAvisoMakiComponent } from './aviso-maki.component';

describe('AreaAvisoMakiComponent (aviso de error o de vacío)', () => {
  let fixture: ComponentFixture<AreaAvisoMakiComponent>;

  function montar(entradas: Record<string, unknown>): HTMLElement {
    TestBed.configureTestingModule({ imports: [AreaAvisoMakiComponent] });
    fixture = TestBed.createComponent(AreaAvisoMakiComponent);
    for (const [k, v] of Object.entries(entradas)) {
      fixture.componentRef.setInput(k, v);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('error suelto: hoja propia con Maki «dudar» decorativa, h2, texto y «Volver a intentar»', () => {
    const raiz = montar({
      pose: 'dudar',
      titulo: 'No hemos podido cargar tus clases.',
      texto: 'Comprueba tu conexión.',
      textoReintentar: 'Volver a intentar',
    });
    let reintentos = 0;
    fixture.componentInstance.reintentar.subscribe(() => reintentos++);
    expect(raiz.querySelector('app-escaparate-hoja')).not.toBeNull();
    const maki = raiz.querySelector('img.maki-aviso')!;
    expect(maki.getAttribute('src')).toBe('assets/media/escaparate/maki-dudar-3d.webp');
    expect(maki.getAttribute('alt')).toBe('');
    expect(maki.getAttribute('aria-hidden')).toBe('true');
    expect(raiz.querySelector('h2')?.textContent?.trim()).toBe('No hemos podido cargar tus clases.');
    expect(raiz.querySelector('.aviso-sub')?.textContent?.trim()).toBe('Comprueba tu conexión.');
    const boton = raiz.querySelector<HTMLButtonElement>('button.boton-negro')!;
    expect(boton.textContent?.trim()).toBe('Volver a intentar');
    boton.click();
    expect(reintentos).toBe(1);
  });

  it('vacío sin botón: sin «Volver a intentar»', () => {
    const raiz = montar({ pose: 'descansar', titulo: 'Aún no tienes clases asignadas.', texto: 'Pregunta en recepción.' });
    expect(raiz.querySelector('button')).toBeNull();
    expect(raiz.querySelector('img')?.getAttribute('src')).toContain('maki-descansar-3d.webp');
  });

  it('dentro de otra hoja: sin hoja propia y con el titular en h3 (o p)', () => {
    let raiz = montar({ pose: 'esperar', titulo: 'Aún nadie ha hecho el reto esta semana.', enHoja: true });
    expect(raiz.querySelector('app-escaparate-hoja')).toBeNull();
    expect(raiz.querySelector('h3')?.textContent?.trim()).toBe('Aún nadie ha hecho el reto esta semana.');
    expect(raiz.querySelector('h2')).toBeNull();
    TestBed.resetTestingModule();
    raiz = montar({ pose: 'esperar', titulo: 'Aún no hay material para tu cinturón.', enHoja: true, encabezado: 'p' });
    expect(raiz.querySelector('p.aviso-titulo')?.textContent?.trim()).toBe('Aún no hay material para tu cinturón.');
  });

  it('alerta: role="alert" solo en el titular (el botón queda fuera); por defecto, sin alerta', () => {
    let raiz = montar({
      pose: 'dudar',
      titulo: 'No hemos podido cargar el material de examen.',
      textoReintentar: 'Volver a intentar',
      enHoja: true,
      encabezado: 'p',
      alerta: true,
    });
    const alertas = raiz.querySelectorAll('[role="alert"]');
    expect(alertas.length).toBe(1);
    expect(alertas[0].classList).toContain('aviso-titulo');
    expect(alertas[0].querySelector('button')).toBeNull();
    TestBed.resetTestingModule();
    raiz = montar({ pose: 'dudar', titulo: 'No hemos podido cargar tus clases.' });
    expect(raiz.querySelector('[role="alert"]')).toBeNull();
  });

  it('centrado: la hoja suelta lleva la clase del aviso centrado a todo el ancho; por defecto, no', () => {
    let raiz = montar({ pose: 'leer', titulo: 'Aún no hay documentos.', centrado: true });
    expect(raiz.querySelector('app-escaparate-hoja')?.classList).toContain('centrado');
    expect(raiz.querySelector('.aviso-maki')?.classList).toContain('centrado');
    TestBed.resetTestingModule();
    raiz = montar({ pose: 'leer', titulo: 'Aún no hay documentos.' });
    expect(raiz.querySelector('app-escaparate-hoja')?.classList).not.toContain('centrado');
    expect(raiz.querySelector('.aviso-maki')?.classList).not.toContain('centrado');
  });

  it('con icono en lugar de Maki (Inicio): icono grande decorativo y sin imagen', () => {
    const raiz = montar({ icono: 'error', titulo: 'No hemos podido cargar tus datos.', textoReintentar: 'Volver a intentarlo' });
    expect(raiz.querySelector('img')).toBeNull();
    expect(raiz.querySelector('svg.icono-grande')?.getAttribute('aria-hidden')).toBe('true');
  });
});
