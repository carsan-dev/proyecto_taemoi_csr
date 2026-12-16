import { ChangeDetectionStrategy, Component } from '@angular/core';
import { fakeAsync, TestBed, tick, flushMicrotasks } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PdfViewerComponent } from './pdf-viewer.component';
import { ScrollLockService } from '../../../servicios/generales/scroll-lock.service';

describe('PdfViewerComponent', () => {
  it('navega y limita zoom; libera render, worker y expansión al cerrar', fakeAsync(() => {
    const fixture = TestBed.createComponent(PdfViewerComponent); fixture.detectChanges();
    const component = fixture.componentInstance;
    const internals = component as any;
    internals.pdf = {};
    component.totalPaginasPdf = 3;
    spyOn(component, 'programarRender');
    component.irAPaginaAnteriorPdf(); expect(component.paginaActualPdf).toBe(1);
    component.irAPaginaSiguientePdf(); expect(component.paginaActualPdf).toBe(2);
    component.irAPaginaSiguientePdf(); component.irAPaginaSiguientePdf(); expect(component.paginaActualPdf).toBe(3);
    component.irAPaginaAnteriorPdf(); expect(component.paginaActualPdf).toBe(2);
    for (let i = 0; i < 30; i++) { component.aumentarZoomPdf(); }
    expect(component.getZoomPdfPorcentaje()).toBe(220);
    for (let i = 0; i < 30; i++) { component.reducirZoomPdf(); }
    expect(component.getZoomPdfPorcentaje()).toBe(75);
    const cancel = jasmine.createSpy(); const destroy = jasmine.createSpy().and.resolveTo();
    internals.renderTask = { cancel }; internals.loadingTask = { destroy };
    component.toggleVisorExpandido();
    expect(TestBed.inject(ScrollLockService).activeLocks).toBe(1);
    fixture.destroy(); flushMicrotasks();
    expect(cancel).toHaveBeenCalled(); expect(destroy).toHaveBeenCalled();
    expect(TestBed.inject(ScrollLockService).activeLocks).toBe(0);
  }));
  it('descarta conversión Blob pendiente al sustituir o cerrar', fakeAsync(() => {
    const fixture = TestBed.createComponent(PdfViewerComponent); fixture.detectChanges();
    const component = fixture.componentInstance;
    let resolve!: (value: ArrayBuffer) => void;
    component.blob = { arrayBuffer: () => new Promise<ArrayBuffer>(r => resolve = r) } as Blob;
    component.ngOnChanges();
    component.blob = null; component.ngOnChanges();
    resolve(new ArrayBuffer(0)); flushMicrotasks();
    expect((component as any).loadingTask).toBeUndefined();
    expect(component.errorVisorPdf).toBeNull();
    component.blob = { arrayBuffer: () => new Promise<ArrayBuffer>(r => resolve = r) } as Blob;
    component.ngOnChanges(); fixture.destroy();
    resolve(new ArrayBuffer(0)); flushMicrotasks();
    expect((component as any).loadingTask).toBeUndefined();
  }));
  it('un getPage antiguo no renderiza tras sustituir documento', fakeAsync(() => {
    const fixture = TestBed.createComponent(PdfViewerComponent); fixture.detectChanges();
    const component = fixture.componentInstance;
    let resolve!: (value: unknown) => void;
    (component as any).pdf = { getPage: () => new Promise(r => resolve = r) };
    component.programarRender(); tick(20); flushMicrotasks();
    component.blob = null; component.ngOnChanges();
    const render = jasmine.createSpy(); resolve({ render }); flushMicrotasks();
    expect(render).not.toHaveBeenCalled(); fixture.destroy();
  }));
  it('menú contextual opcional y error de render visible', fakeAsync(() => {
    const fixture = TestBed.createComponent(PdfViewerComponent); fixture.detectChanges();
    const component = fixture.componentInstance;
    const normal = new Event('contextmenu', { cancelable: true }); component.onBloquearDescargaContenido(normal);
    expect(normal.defaultPrevented).toBeFalse();
    component.bloquearMenuContextual = true;
    const protectedEvent = new Event('contextmenu', { cancelable: true }); component.onBloquearDescargaContenido(protectedEvent);
    expect(protectedEvent.defaultPrevented).toBeTrue();
    (component as any).pdf = { getPage: () => Promise.reject(new Error('render')) };
    component.programarRender(); tick(20); flushMicrotasks();
    expect(component.errorVisorPdf).toContain('renderizar'); expect(component.cargandoPaginaPdf).toBeFalse();
    fixture.destroy();
  }));
});

function pdfMinimo(): Blob {
  const stream = '0 0 1 rg 10 10 100 100 re f';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([out], { type: 'application/pdf' });
}

@Component({
  selector: 'app-host-onpush-visor', standalone: true, imports: [PdfViewerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-pdf-viewer [blob]="blob" titulo="T" />`,
})
class HostOnPushComponent { blob: Blob | null = pdfMinimo(); }

describe('PdfViewerComponent bajo un host OnPush', () => {
  it('quita el velo de carga cuando la página ya se pintó', async () => {
    const fixture = TestBed.createComponent(HostOnPushComponent);
    fixture.detectChanges();
    const viewer = fixture.debugElement.query(By.directive(PdfViewerComponent)).componentInstance as PdfViewerComponent;
    const inicio = Date.now();
    while (Date.now() - inicio < 5000) {
      if (viewer.errorVisorPdf) { break; }
      if ((viewer as any).pdf && !viewer.cargandoPaginaPdf) { break; }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    expect(viewer.errorVisorPdf).toBeNull();
    expect((viewer as any).pdf).toBeTruthy();
    expect(viewer.cargandoPaginaPdf).toBeFalse();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.pdf-canvas-loading')).toBeNull();
    fixture.destroy();
  }, 10000);
});
