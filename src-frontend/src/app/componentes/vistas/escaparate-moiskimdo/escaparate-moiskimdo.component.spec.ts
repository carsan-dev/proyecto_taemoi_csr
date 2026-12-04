import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';

import { AuthenticationService } from '../../../servicios/authentication/authentication.service';
import { reiniciarRedireccionEscaparate } from '../../../servicios/generales/redireccion-escaparate.service';
import { EscaparateMoiskimdoComponent } from './escaparate-moiskimdo.component';
import { EscaparateReservaService } from './escaparate-reserva.service';

describe('EscaparateMoiskimdoComponent', () => {
  let router: Router;
  let navegar: jasmine.Spy;
  let roles$: Subject<string[]>;

  async function montar(logueado = false) {
    roles$ = new Subject<string[]>();
    await TestBed.configureTestingModule({
      imports: [EscaparateMoiskimdoComponent],
      providers: [
        provideRouter([{ path: '**', component: EscaparateMoiskimdoComponent }]),
        {
          provide: AuthenticationService,
          useValue: {
            comprobarLogueado: () => logueado,
            usuarioLogueadoCambio: new Subject<boolean>(),
            rolesCambio: roles$,
            getRolesActuales: () => ['ROLE_ADMIN'],
            resolverRutaInicio: () => of('/adminpage'),
          },
        },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    navegar = spyOn(router, 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(EscaparateMoiskimdoComponent);
    fixture.detectChanges();
    roles$.next(['ROLE_ADMIN']);
    return fixture;
  }

  beforeEach(() => reiniciarRedireccionEscaparate());
  afterEach(() => reiniciarRedireccionEscaparate());

  it('pinta todos los bloques con un solo h1 y los encabezados de cada uno', async () => {
    const raiz: HTMLElement = (await montar()).nativeElement;
    expect(raiz.querySelectorAll('h1').length).toBe(1);
    expect(raiz.querySelector('h1')?.textContent).toContain("Moi's Kim Do");
    const h2 = Array.from(raiz.querySelectorAll('h2')).map((h) => h.textContent?.trim());
    expect(h2).toEqual([
      '¿Quién viene?',
      'Así es tu primera clase',
      'Conoce a quienes te van a enseñar',
      'Lo que dicen quienes entrenan aquí',
      '¿Qué grupo te encaja?',
      'Pide tu clase de prueba gratis',
    ]);
    const texto = raiz.textContent ?? '';
    for (const esperado of [
      'Pasa al tatami.',
      '¡Anímate a probar!',
      'Retrato pendiente',
      '4,9 en Google · 50 reseñas',
      'Días y horas del grupo · pendiente',
      'Sin permanencia y sin compromiso.',
      'Prefiero WhatsApp',
    ]) {
      expect(texto).toContain(esperado);
    }
    expect(texto).not.toContain('Maqueta');
    expect(raiz.querySelectorAll('app-escaparate-cinturon').length).toBe(2);
  });

  it('la cabecera enlaza a rutas reales de la aplicación', async () => {
    const raiz: HTMLElement = (await montar()).nativeElement;
    const enlaces = Array.from(raiz.querySelectorAll('app-escaparate-cabecera nav a')).map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual(['/horarios', '/tarifas', '/contacto', '/login']);
  });

  it('deja un hueco vacío para el formulario dentro del panel de reserva', async () => {
    const raiz: HTMLElement = (await montar()).nativeElement;
    const hueco = raiz.querySelector('#reserva #reserva-formulario');
    expect(hueco).not.toBeNull();
    expect(hueco!.children.length).toBe(0);
    expect(raiz.querySelector('form')).toBeNull();
  });

  it('«Pide tu clase gratis», «Clase gratis» y la barra llevan al panel de reserva', async () => {
    const fixture = await montar();
    const raiz: HTMLElement = fixture.nativeElement;
    const panel = raiz.querySelector<HTMLElement>('#reserva')!;
    const scroll = spyOn(panel, 'scrollIntoView');
    const botones = Array.from(raiz.querySelectorAll('button')).filter((b) =>
      ['Pide tu clase gratis', 'Clase gratis'].includes(b.textContent?.trim() ?? '')
    );
    expect(botones.length).toBe(3);
    botones.forEach((b) => b.click());
    expect(scroll).toHaveBeenCalledTimes(3);
  });

  it('«Probar gratis →» deja la clase elegida en el estado compartido', async () => {
    const fixture = await montar();
    const raiz: HTMLElement = fixture.nativeElement;
    const reserva = fixture.debugElement.injector.get(EscaparateReservaService);
    raiz.querySelector<HTMLElement>('#reserva')!.scrollIntoView = () => undefined;
    raiz.querySelectorAll<HTMLButtonElement>('button.probar')[0].click();
    expect(reserva.clase()).toBe('tkd-inf');
    expect(reserva.quien()).toBe('peque');
  });

  it('con sesión de gestión va a su panel, igual que la home de hoy', async () => {
    await montar(true);
    expect(navegar).toHaveBeenCalledWith(['/adminpage']);
  });

  it('sin sesión no redirige', async () => {
    await montar(false);
    expect(navegar).not.toHaveBeenCalled();
  });
});
