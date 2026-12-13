import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AccesoCampoComponent } from './acceso-campo.component';
import { AccesoContrasenaComponent } from './acceso-contrasena.component';

@Component({
  standalone: true,
  imports: [AccesoCampoComponent, AccesoContrasenaComponent],
  template: `
    <app-acceso-campo idCampo="fecha" etiqueta="Fecha" tipo="date" [(valor)]="fecha" />
    <app-acceso-campo idCampo="correo" etiqueta="Correo" tipo="email" [(valor)]="correo" />
    <app-acceso-contrasena idCampo="clave" etiqueta="Clave" autocompletar="new-password" [(valor)]="clave" />
  `,
})
class AnfitrionComponent {
  readonly fecha = signal('');
  readonly correo = signal('');
  readonly clave = signal('');
}

describe('campos de acceso: el DOM solo se escribe con lo que viene de fuera', () => {
  let fixture: ComponentFixture<AnfitrionComponent>;
  let anfitrion: AnfitrionComponent;
  const input = (id: string) => fixture.nativeElement.querySelector(`#${id}`) as HTMLInputElement;

  function teclear(id: string, valor: string): void {
    const el = input(id);
    el.value = valor;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(AnfitrionComponent);
    anfitrion = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('no reescribe el input de fecha al borrar un segmento (value pasa a vacío por fecha incompleta)', () => {
    teclear('fecha', '2015-03-14');
    // Lo que hace Chrome con 14/03/2015 y Backspace en el día: el input da '' pero conserva los demás segmentos.
    input('fecha').value = '';
    const escritura = spyOnProperty(HTMLInputElement.prototype, 'value', 'set').and.callThrough();
    input('fecha').dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(anfitrion.fecha()).toBe('');
    expect(escritura).not.toHaveBeenCalled();
  });

  it('tampoco reescribe el correo ni la contraseña mientras se teclea', () => {
    input('correo').value = 'a@b.es';
    input('clave').value = 'Xx123456';
    const escritura = spyOnProperty(HTMLInputElement.prototype, 'value', 'set').and.callThrough();
    input('correo').dispatchEvent(new Event('input'));
    input('clave').dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(anfitrion.correo()).toBe('a@b.es');
    expect(anfitrion.clave()).toBe('Xx123456');
    expect(escritura).not.toHaveBeenCalled();
  });

  it('un valor que llega de fuera sí se escribe: precargar y limpiar', () => {
    anfitrion.correo.set('ana@escuela.es');
    anfitrion.clave.set('Xx123456');
    fixture.detectChanges();
    expect(input('correo').value).toBe('ana@escuela.es');
    expect(input('clave').value).toBe('Xx123456');

    teclear('fecha', '2015-03-14');
    anfitrion.fecha.set('');
    anfitrion.correo.set('');
    fixture.detectChanges();
    expect(input('fecha').value).toBe('');
    expect(input('correo').value).toBe('');
  });
});
