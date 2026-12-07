import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { EscaparateGruposComponent } from './escaparate-grupos.component';
import { EscaparateGruposService } from './escaparate-grupos.service';
import { precioTexto, tarifaDe } from '../tarifas/tarifas';

describe('EscaparateGruposComponent', () => {
  let http: HttpTestingController;
  let contextos: boolean[];

  function montar() {
    contextos = [];
    TestBed.configureTestingModule({
      imports: [EscaparateGruposComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(
          withInterceptors([
            (req, next) => {
              contextos.push(req.context.get(ERROR_HANDLED_LOCALLY));
              return next(req);
            },
          ])
        ),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(EscaparateGruposComponent);
    fixture.detectChanges();
    return fixture;
  }

  const horas = (f: { nativeElement: HTMLElement }) =>
    Array.from(f.nativeElement.querySelectorAll<HTMLElement>('.horas'));

  it('mientras carga deja el hueco sin texto ni «pendiente»', () => {
    const f = montar();
    const h = horas(f);
    expect(h.length).toBe(6);
    h.forEach((e) => {
      expect(e.textContent?.trim()).toBe('');
      expect(e.classList).toContain('horas-hueco');
    });
    http.expectOne((r) => r.url.endsWith('/turnos/dto'));
  });

  it('pide sin credenciales y con ERROR_HANDLED_LOCALLY', () => {
    montar();
    const req = http.expectOne((r) => r.url.endsWith('/turnos/dto'));
    expect(req.request.withCredentials).toBeFalse();
    expect(contextos).toEqual([true]);
  });

  it('pinta los horarios reales y «Consulta el horario» en las filas sin turnos', () => {
    const f = montar();
    http.expectOne((r) => r.url.endsWith('/turnos/dto')).flush([
      { diaSemana: 'Lunes', horaInicio: '17:00', horaFin: '18:00', tipoGrupo: 'Taekwondo Primer Turno Lunes', rangoEdadMin: 4, rangoEdadMax: 12 },
      { diaSemana: 'Miércoles', horaInicio: '17:00', horaFin: '18:00', tipoGrupo: 'Taekwondo Primer Turno Miércoles', rangoEdadMin: 4, rangoEdadMax: 12 },
      { diaSemana: 'Martes', horaInicio: '19:00', horaFin: '20:00', tipoGrupo: 'Pilates Martes' },
      { diaSemana: 'Jueves', horaInicio: '19:00', horaFin: '20:00', tipoGrupo: 'Taekwondo Competición', rangoEdadMin: 13 },
    ]);
    f.detectChanges();
    const h = horas(f);
    expect(h[0].textContent?.trim()).toBe('L y X 17:00–18:00');
    expect(h[0].getAttribute('aria-label')).toBe('Lunes y miércoles de 17:00 a 18:00');
    expect(h[3].textContent?.trim()).toBe('M 19:00–20:00');
    for (const i of [1, 2, 4]) {
      const a = h[i].querySelector('a');
      expect(a?.textContent?.trim()).toBe('Consulta el horario');
      expect(a?.getAttribute('href')).toBe('/horarios');
    }
    // Acondicionamiento físico, sin grupo en la base: su horario fijo, por la misma vía que el resto.
    expect(h[5].textContent?.trim()).toBe('V 19:00–20:30 · S 10:00–11:30');
    expect(f.nativeElement.textContent).not.toContain('pendiente');
  });

  it('la sexta fila es Acondicionamiento físico, desde 12 años y con el precio de tarifas.ts', () => {
    const f = montar();
    http.expectOne((r) => r.url.endsWith('/turnos/dto')).flush([]);
    f.detectChanges();
    const filas = Array.from((f.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.filas li'));
    expect(filas.length).toBe(6);
    const ultima = filas[5];
    expect(ultima.querySelector('b')?.textContent?.trim()).toBe('Acondicionamiento físico');
    expect(ultima.querySelector('small')?.textContent?.trim()).toBe('desde 12 años');
    expect(ultima.querySelector('.precio')?.textContent?.trim()).toBe(precioTexto(tarifaDe('acondicionamiento')));
    expect(ultima.querySelector('.precio')?.textContent?.trim()).toBe('desde 20 €/mes');
  });

  it('la línea «La escuela abre» da el horario real, el mismo que el JSON-LD de index.html', () => {
    const f = montar();
    expect(f.nativeElement.querySelector('.abre')?.textContent?.trim()).toBe(
      'La escuela abre: L 17:00–21:05 · M 10:00–11:15 y 17:00–20:30 · X 17:00–21:05 · J 10:00–11:15 y 17:00–20:00 · V 19:00–20:30 · S 10:00–11:30'
    );
    http.expectOne((r) => r.url.endsWith('/turnos/dto'));
  });

  it('con la lista vacía todas las filas enlazan a /horarios', () => {
    const f = montar();
    http.expectOne((r) => r.url.endsWith('/turnos/dto')).flush([]);
    f.detectChanges();
    expect(f.nativeElement.querySelectorAll('.horas a[href="/horarios"]').length).toBe(6);
  });

  it('con error de red muestra «Consulta el horario» y no lanza nada más', () => {
    const f = montar();
    http.expectOne((r) => r.url.endsWith('/turnos/dto')).error(new ProgressEvent('error'));
    f.detectChanges();
    expect(f.nativeElement.querySelectorAll('.horas a[href="/horarios"]').length).toBe(6);
    expect(contextos).toEqual([true]);
  });

  it('el servicio comparte una sola petición entre quienes piden los turnos y reintenta tras un fallo', () => {
    montar();
    const servicio = TestBed.inject(EscaparateGruposService);
    const recibidos: unknown[] = [];
    servicio.turnos().subscribe((t) => recibidos.push(t));
    servicio.turnos().subscribe((t) => recibidos.push(t));
    // La del componente y las dos de aquí son una sola petición.
    http.expectOne((r) => r.url.endsWith('/turnos/dto')).flush([]);
    expect(recibidos.length).toBe(2);
    servicio.turnos().subscribe((t) => recibidos.push(t));
    http.expectNone((r) => r.url.endsWith('/turnos/dto'));
    expect(recibidos.length).toBe(3);
  });

  it('un fallo de red no se guarda: la siguiente llamada vuelve a pedir', () => {
    montar();
    http.expectOne((r) => r.url.endsWith('/turnos/dto')).error(new ProgressEvent('error'));
    let n = 0;
    TestBed.inject(EscaparateGruposService).turnos().subscribe(() => n++);
    http.expectOne((r) => r.url.endsWith('/turnos/dto')).flush([]);
    expect(n).toBe(1);
  });
});
