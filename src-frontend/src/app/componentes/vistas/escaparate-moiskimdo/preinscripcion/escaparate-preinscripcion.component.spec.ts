import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, Subject, of, throwError } from 'rxjs';

import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { CatalogoService } from '../../../../features/catalogo/catalogo.service';
import { CATALOGO_PUBLICO_TAEMOI } from '../../../../features/catalogo/testing/catalogo.fixtures';
import { PreinscripcionService } from '../../../../features/preinscripcion/preinscripcion.service';
import { PageScrollService } from '../../../../servicios/generales/page-scroll.service';
import { RelojManual } from '../formularios/testing/reloj-avion.testing';
import { RIZO_MS, RELOJ_AVION, SALIDA_MS, VUELTA_MS } from '../formularios/vuelo-avion';
import { AVISO_FALTAN, AVISO_SIN_NORMAS, EscaparatePreinscripcionComponent } from './escaparate-preinscripcion.component';

/** Claves del cuerpo que enviaba el formulario anterior (`getRawValue()` + `firmaBase64`), en su orden. */
const CLAVES_CUERPO = [
  'deporte',
  'turnoIds',
  'nombre',
  'apellidos',
  'dni',
  'fechaNacimiento',
  'direccion',
  'telefono',
  'telefono2',
  'email',
  'observaciones',
  'tutorNombre',
  'tutorDni',
  'tieneDiscapacidad',
  'consentimientoFotografico',
  'aceptacionNormas',
  'firmanteNombre',
  'firmaBase64',
];

/**
 * Cuerpo que enviaba el formulario anterior (`vistas/preinscripcion`, ya retirado) con los datos de `rellenarAdulto()`:
 * su `getRawValue()` más `firmaBase64`, copiado de su salida antes de retirarlo. Fija la paridad del cuerpo campo a
 * campo; la firma se compara aparte porque es la imagen del lienzo.
 */
const CUERPO_ADULTO = {
  deporte: 'PILATES',
  turnoIds: [5],
  nombre: 'Ana',
  apellidos: 'Pérez',
  dni: '12345678Z',
  fechaNacimiento: '1990-01-01',
  direccion: 'Calle Principal 1',
  telefono: '612345678',
  telefono2: '',
  email: 'ana@example.com',
  observaciones: '',
  tutorNombre: '',
  tutorDni: '',
  tieneDiscapacidad: false,
  consentimientoFotografico: false,
  aceptacionNormas: true,
  firmanteNombre: 'Ana Pérez',
};

/** Como {@link CUERPO_ADULTO}, con los datos de `rellenarMenor()` (menor sin DNI propio y con responsable legal). */
const CUERPO_MENOR = {
  deporte: 'TAEKWONDO',
  turnoIds: [11, 12],
  nombre: 'Lucía',
  apellidos: 'Romero Díaz',
  dni: '',
  fechaNacimiento: '2016-03-14',
  direccion: 'Calle Real 12, 41806 Umbrete',
  telefono: '+34 612 345 678',
  telefono2: '611234567',
  email: 'familia.romero@ejemplo.es',
  observaciones: 'Prefiere la tarde.',
  tutorNombre: 'Ana Díaz Pérez',
  tutorDni: '12345678Z',
  tieneDiscapacidad: false,
  consentimientoFotografico: true,
  aceptacionNormas: true,
  firmanteNombre: 'Ana Díaz Pérez',
};

const NORMAS_CORTAS = { deporte: 'PILATES', version: 1, contenido: { normas: ['Norma uno'], importes: 'Pago presencial' } };
const NORMAS_LARGAS = {
  deporte: 'TAEKWONDO',
  version: 1,
  contenido: { normas: Array.from({ length: 30 }, (_, i) => `Norma número ${i + 1}, lo bastante larga para ocupar la caja.`) },
};

describe('EscaparatePreinscripcionComponent', () => {
  let harness: RouterTestingHarness;
  let component: EscaparatePreinscripcionComponent;
  let http: HttpTestingController;
  let catalogo$: Observable<unknown>;
  let scroll: jasmine.SpyObj<PageScrollService>;
  /** Avión del botón: sin vuelo (movimiento reducido) salvo en los tests que lo hacen volar. */
  let reloj: RelojManual;

  const el = () => harness.routeNativeElement as HTMLElement;
  const q = <T extends Element = HTMLElement>(sel: string) => el().querySelector<T>(sel);
  const todos = (sel: string) => Array.from(el().querySelectorAll<HTMLElement>(sel));
  const texto = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const pintar = () => harness.detectChanges();
  const fotograma = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

  const fin = (sufijo: string) => (r: { url: string; method: string }) => r.method === 'GET' && r.url.endsWith(sufijo);

  async function crear(url = '/preinscripcion', temporada: string | null = '2026-2027') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'preinscripcion', component: EscaparatePreinscripcionComponent }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CatalogoService, useValue: { cargarPublico: () => catalogo$ } },
        { provide: PageScrollService, useValue: scroll },
        { provide: RELOJ_AVION, useValue: reloj },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl(url, EscaparatePreinscripcionComponent);
    if (temporada !== null) {
      http.expectOne(fin('/preinscripciones/public/temporada')).flush({ temporada });
    }
    pintar();
  }

  const escribir = (id: string, valor: string) => {
    const campo = q<HTMLInputElement | HTMLTextAreaElement>('#' + id)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    pintar();
  };
  const salir = (id: string) => {
    q('#' + id)!.dispatchEvent(new Event('blur'));
    pintar();
  };
  const marcar = (sel: string) => {
    q<HTMLInputElement>(sel)!.click();
    pintar();
  };
  const elegirDeporte = (codigo: string) => {
    const select = q<HTMLSelectElement>('#p-deporte')!;
    select.value = codigo;
    select.dispatchEvent(new Event('change'));
    pintar();
  };
  const responderDeporte = (codigo: string, grupos: object[], configuracion: object = NORMAS_CORTAS) => {
    http.expectOne(fin(`/public/grupos/${codigo}`)).flush(grupos);
    http.expectOne(fin(`/public/configuracion/${codigo}`)).flush(configuracion);
    pintar();
  };
  const firmar = () => {
    q('#p-firma')!.dispatchEvent(new PointerEvent('pointerup'));
    pintar();
  };
  const enviar = () => {
    q<HTMLButtonElement>('button[type=submit]')!.click();
    pintar();
  };
  const post = (): TestRequest => http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/preinscripciones'));

  const GRUPOS_ADULTO = [
    {
      id: 1,
      rangoEdadMin: 18,
      rangoEdadMax: 99,
      turnos: [{ id: 5, diaSemana: 'Martes', horaInicio: '10:00', horaFin: '11:15', completo: false }],
    },
  ];
  const GRUPOS_MENOR = [
    {
      id: 2,
      rangoEdadMin: 5,
      rangoEdadMax: 12,
      turnos: [
        { id: 11, diaSemana: 'Lunes', horaInicio: '17:00', horaFin: '18:00', completo: false },
        { id: 12, diaSemana: 'Miércoles', horaInicio: '17:00', horaFin: '18:00', completo: true },
      ],
    },
  ];

  /** Formulario de adulto completo, como lo rellenaría una persona. */
  async function rellenarAdulto() {
    escribir('p-nombre', 'Ana');
    escribir('p-apellidos', 'Pérez');
    escribir('p-fecha', '1990-01-01');
    escribir('p-dni', '12345678Z');
    escribir('p-direccion', 'Calle Principal 1');
    escribir('p-telefono', '612345678');
    escribir('p-email', 'ana@example.com');
    todos('input[name=tieneDiscapacidad]')[1].click();
    pintar();
    elegirDeporte('PILATES');
    responderDeporte('PILATES', GRUPOS_ADULTO);
    marcar('input[name=turnos]');
    await fotograma();
    pintar();
    marcar('#p-normas-ok');
    escribir('p-firmante', 'Ana Pérez');
    firmar();
  }

  /** Formulario de menor con responsable legal, sin DNI propio. */
  async function rellenarMenor() {
    escribir('p-nombre', 'Lucía');
    escribir('p-apellidos', 'Romero Díaz');
    escribir('p-fecha', '2016-03-14');
    escribir('p-direccion', 'Calle Real 12, 41806 Umbrete');
    escribir('p-telefono', '+34 612 345 678');
    escribir('p-telefono2', '611234567');
    escribir('p-email', 'familia.romero@ejemplo.es');
    todos('input[name=tieneDiscapacidad]')[1].click();
    pintar();
    escribir('p-tutor-nombre', 'Ana Díaz Pérez');
    escribir('p-tutor-dni', '12345678Z');
    elegirDeporte('TAEKWONDO');
    responderDeporte('TAEKWONDO', GRUPOS_MENOR, { ...NORMAS_CORTAS, deporte: 'TAEKWONDO' });
    todos('input[name=turnos]').forEach((c) => c.click());
    pintar();
    escribir('p-observaciones', 'Prefiere la tarde.');
    await fotograma();
    pintar();
    marcar('#p-normas-ok');
    marcar('#p-imagenes');
    escribir('p-firmante', 'Ana Díaz Pérez');
    firmar();
  }

  beforeEach(() => {
    reloj = new RelojManual();
    reloj.reducir = true;
    catalogo$ = of(CATALOGO_PUBLICO_TAEMOI);
    scroll = jasmine.createSpyObj<PageScrollService>('PageScrollService', ['scrollToTopAfterNextRender']);
    scroll.scrollToTopAfterNextRender.and.returnValue(Promise.resolve(true));
  });

  afterEach(() => http?.verify());

  describe('marco y contenido', () => {
    beforeEach(async () => crear());

    it('pinta la cabeza del boceto con la temporada real y las cuatro hojas numeradas', () => {
      expect(texto(q('h1'))).toBe('Preinscripción');
      expect(texto(q('.a-mano'))).toBe('Temporada 2026-2027');
      // Frase a mano (boceto «fase2-texto-animado»): se escribe una vez al verse, 640 ms por su largo.
      expect(q('.a-mano')!.hasAttribute('escaparateescribe')).toBeTrue();
      expect((q('.a-mano') as HTMLElement).style.getPropertyValue('--dur-mano')).toBe('640ms');
      expect(texto(q('.entrada'))).toBe('Solicita tu plaza para esta temporada. Te lleva unos cinco minutos.');
      expect(todos('.paso-num').map(texto)).toEqual(['1', '2', '3', '4']);
      expect(todos('.paso-cab h2').map(texto)).toEqual(['¿Quién se apunta?', 'Clase y horarios', 'Normas', 'Firma y envío']);
      expect(q('app-escaparate-barra-reserva')).toBeNull();
      expect(q('app-escaparate-cierre')).not.toBeNull();
      expect(q('app-escaparate-pie')).not.toBeNull();
      expect(q('.submit-overlay')).toBeNull();
    });

    it('sigue el orden de campos del boceto, con etiquetas asociadas', () => {
      const ids = todos('form input[id], form select[id], form textarea[id]').map((c) => c.id);
      expect(ids).toEqual([
        'p-nombre',
        'p-apellidos',
        'p-fecha',
        'p-dni',
        'p-direccion',
        'p-telefono',
        'p-telefono2',
        'p-email',
        'p-deporte',
        'p-observaciones',
        'p-normas-ok',
        'p-imagenes',
        'p-firmante',
      ]);
      for (const id of ['p-nombre', 'p-apellidos', 'p-fecha', 'p-dni', 'p-direccion', 'p-telefono', 'p-email', 'p-deporte', 'p-firmante']) {
        expect(q(`label[for=${id}]`)).withContext(id).not.toBeNull();
      }
      expect(q('#p-telefono')!.getAttribute('aria-describedby')).toBe('a-telefono');
      expect(texto(q('legend'))).toBe('¿Tiene alguna discapacidad?');
    });

    it('la caja de firma tiene nombre accesible y el botón «Borrar firma»', () => {
      const lienzo = q('#p-firma')!;
      expect(lienzo.getAttribute('role')).toBe('img');
      expect(lienzo.getAttribute('aria-labelledby')).toBe('l-firma');
      expect(texto(q('#l-firma'))).toBe('Firma');
      expect(todos('button').some((b) => texto(b) === 'Borrar firma')).toBeTrue();
      expect(texto(q('.firma-guia'))).toBe('Firma aquí con el dedo o el ratón');
      firmar();
      expect(q('.firma-guia')!.hidden).toBeTrue();
    });

    it('cuenta los caracteres de las observaciones y limita a mil', () => {
      expect(texto(q('.contador'))).toBe('0/1000 caracteres');
      escribir('p-observaciones', 'Hola');
      expect(texto(q('.contador'))).toBe('4/1000 caracteres');
      component.form.controls.observaciones.setValue('x'.repeat(1001));
      expect(component.form.controls.observaciones.hasError('maxlength')).toBeTrue();
      component.form.controls.observaciones.markAsTouched();
      pintar();
      expect(texto(q('#e-observaciones'))).toBe('La observación no puede superar los 1.000 caracteres.');
    });

    it('no pinta texto legal ni enlace de privacidad (pendiente del propietario)', () => {
      expect(q('form a[href*="privacidad"]')).toBeNull();
      expect(q('.pendiente')).toBeNull();
    });

    it('la fecha de nacimiento lleva el máximo del boceto (hoy) sin tocar su validación', () => {
      const hoy = new Date();
      const dia = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
      expect(q('#p-fecha')!.getAttribute('max')).toBe(dia);
      // Una fecha posterior sigue pasando en el cliente, como antes: la rechaza la API (@Past).
      component.form.controls.fechaNacimiento.setValue('2999-01-01');
      expect(component.form.controls.fechaNacimiento.valid).toBeTrue();
    });

    it('el lienzo de firma no supera el límite de la API (2400×1200) en el ancho máximo', () => {
      const raiz = harness.fixture.nativeElement as HTMLElement;
      raiz.style.display = 'block';
      raiz.style.width = '4000px';
      try {
        (component as unknown as { prepararCanvas(): void }).prepararCanvas();
        const lienzo = q<HTMLCanvasElement>('#p-firma')!;
        // El envoltorio (1240 px) frena el ancho: la caja queda en su máximo, no en el de la ventana.
        expect(lienzo.getBoundingClientRect().width).toBeGreaterThan(1000);
        expect(lienzo.getBoundingClientRect().width).toBeLessThan(1240);
        expect(lienzo.width).toBeLessThanOrEqual(2400);
        expect(lienzo.height).toBeLessThanOrEqual(1200);
        expect(lienzo.height).toBe(360);
      } finally {
        raiz.style.removeProperty('display');
        raiz.style.removeProperty('width');
      }
    });
  });

  describe('errores', () => {
    beforeEach(async () => crear());

    it('no enseña errores hasta tocar el campo', () => {
      expect(todos('.error').length).toBe(0);
      q('#p-nombre')!.focus();
      salir('p-nombre');
      expect(texto(q('#e-nombre'))).toBe('Escribe tu nombre.');
      expect(q('#p-nombre')!.getAttribute('aria-invalid')).toBe('true');
      expect(q('#p-nombre')!.getAttribute('aria-describedby')).toBe('e-nombre');
      expect(q('#e-apellidos')).toBeNull();
      escribir('p-nombre', 'Ana');
      expect(q('#e-nombre')).toBeNull();
      expect(q('#p-nombre')!.getAttribute('aria-invalid')).toBe('false');
    });

    it('al enviar con huecos marca todo, avisa arriba y lleva el foco al primer campo', () => {
      enviar();
      expect(texto(q('.aviso-faltan'))).toBe(AVISO_FALTAN);
      expect(q('.aviso-faltan')!.getAttribute('role')).toBe('alert');
      expect(document.activeElement?.id).toBe('p-nombre');
      expect(texto(q('#e-nombre'))).toBe('Escribe tu nombre.');
      expect(texto(q('#e-apellidos'))).toBe('Escribe tus apellidos.');
      expect(texto(q('#e-fecha'))).toBe('Indica la fecha de nacimiento.');
      expect(texto(q('#e-dni'))).toBe('El DNI/NIE es obligatorio y debe tener un formato válido.');
      expect(texto(q('#e-direccion'))).toBe('Escribe tu dirección.');
      expect(texto(q('#e-telefono'))).toBe('Introduce nueve dígitos; puedes añadir el prefijo +34.');
      expect(q('#e-telefono2')).toBeNull();
      expect(texto(q('#e-email'))).toBe('Escribe un correo válido.');
      expect(texto(q('#e-discapacidad'))).toBe('Selecciona una opción.');
      expect(texto(q('#e-deporte'))).toBe('Elige un deporte.');
      expect(texto(q('#e-normas'))).toBe('Tienes que aceptar las normas.');
      expect(texto(q('#e-firmante'))).toBe('Escribe el nombre de quien firma.');
      expect(texto(q('#e-firma'))).toBe('Falta la firma.');
      expect(q('#p-telefono')!.getAttribute('aria-describedby')).toBe('a-telefono e-telefono');
      expect(q('.firma-caja')!.classList).toContain('invalido');
      expect(q('.chips')!.classList).toContain('invalido');
    });

    it('el foco va al primer campo con error, no siempre al primero', () => {
      escribir('p-nombre', 'Ana');
      escribir('p-apellidos', 'Pérez');
      enviar();
      expect(document.activeElement?.id).toBe('p-fecha');
    });

    it('el aviso se va cuando ya no queda nada en rojo', async () => {
      enviar();
      expect(q('.aviso-faltan')).not.toBeNull();
      await rellenarAdulto();
      expect(q('.aviso-faltan')).toBeNull();
      expect(todos('.error').length).toBe(0);
      enviar();
      post().flush({ referencia: 'PRE-1', plazaAsignada: true, tokenDocumento: 't' });
    });

    it('menor: DNI opcional con su mensaje, y el responsable con los suyos', () => {
      escribir('p-fecha', '2016-03-14');
      expect(texto(q('label[for=p-dni]'))).toBe('DNI/NIE (opcional para menores)');
      expect(texto(q('.tutor h3'))).toBe('Responsable legal');
      enviar();
      expect(q('#e-dni')).toBeNull();
      expect(texto(q('#e-tutorNombre'))).toBe('Escribe el nombre y apellidos del responsable.');
      expect(texto(q('#e-tutorDni'))).toBe('Introduce un DNI/NIE válido.');
      escribir('p-dni', 'X12');
      expect(texto(q('#e-dni'))).toBe('Si lo indicas, debe tener un formato válido.');
    });
  });

  describe('lógica de siempre', () => {
    it('muestra normas recibidas como objeto y mantiene bloqueada su aceptación', async () => {
      await crear();
      component.form.controls.deporte.setValue('PILATES');
      component.cambiarDeporte();
      responderDeporte('PILATES', [], NORMAS_CORTAS);
      expect(component.configuracion?.contenido.normas).toEqual(['Norma uno']);
      expect(component.form.controls.aceptacionNormas.disabled).toBeTrue();
      expect(texto(q('.normas'))).toContain('Pago presencial');
      expect(texto(q('.normas li'))).toBe('Norma uno');
    });

    it('habilita aceptación al alcanzar el final de las normas', async () => {
      await crear();
      component.form.controls.deporte.setValue('PILATES');
      component.cambiarDeporte();
      responderDeporte('PILATES', [], NORMAS_CORTAS);
      component.comprobarLecturaNormas({ scrollTop: 700, clientHeight: 300, scrollHeight: 1000 } as HTMLElement);
      expect(component.form.controls.aceptacionNormas.enabled).toBeTrue();
    });

    it('casilla de normas deshabilitada hasta el final del scroll, con la pista que cambia', async () => {
      await crear();
      elegirDeporte('TAEKWONDO');
      responderDeporte('TAEKWONDO', [], NORMAS_LARGAS);
      await fotograma();
      pintar();
      const caja = q('.normas-contenido')!;
      expect(caja.scrollHeight).toBeGreaterThan(caja.clientHeight);
      expect(q<HTMLInputElement>('#p-normas-ok')!.disabled).toBeTrue();
      expect(texto(q('.pista'))).toBe('Lee las normas hasta el final para poder aceptarlas.');
      expect(q('#p-normas-ok')!.getAttribute('aria-describedby')).toBe('pista-normas');
      caja.scrollTop = caja.scrollHeight;
      caja.dispatchEvent(new Event('scroll'));
      pintar();
      expect(q<HTMLInputElement>('#p-normas-ok')!.disabled).toBeFalse();
      expect(texto(q('.pista'))).toBe('Gracias. Ya puedes aceptarlas.');
      expect(q('.pista')!.classList).toContain('lista');
    });

    it('normaliza contenido JSON serializado', async () => {
      await crear();
      component.form.controls.deporte.setValue('TAEKWONDO');
      component.cambiarDeporte();
      responderDeporte('TAEKWONDO', [], { deporte: 'TAEKWONDO', version: 1, contenido: '{"normas":["Norma uno"]}' });
      expect(component.normasDisponibles).toBeTrue();
    });

    it('mantiene aceptación y envío bloqueados cuando falla la carga', async () => {
      await crear();
      elegirDeporte('KICKBOXING');
      http.expectOne(fin('/public/grupos/KICKBOXING')).flush([]);
      http.expectOne(fin('/public/configuracion/KICKBOXING')).flush(null, { status: 500, statusText: 'Error' });
      pintar();
      expect(component.errorNormas).toContain('No se pudieron cargar');
      expect(texto(q('.normas-error'))).toContain('No se pudieron cargar las normas.');
      expect(component.form.controls.aceptacionNormas.disabled).toBeTrue();
      expect(component.normasDisponibles).toBeFalse();
      enviar();
      expect(texto(q('.aviso-faltan'))).toBe(AVISO_SIN_NORMAS);
    });

    it('mantiene las normas bloqueadas hasta seleccionar actividad', async () => {
      await crear();
      expect(component.form.controls.deporte.value).toBe('');
      expect(component.form.controls.aceptacionNormas.disabled).toBeTrue();
      expect(component.normasDisponibles).toBeFalse();
      expect(texto(q('.normas'))).toBe('Selecciona una actividad para consultar sus normas.');
    });

    it('permite DNI vacío al menor y exige responsable legal', async () => {
      await crear();
      component.form.controls.fechaNacimiento.setValue('2015-01-01');
      component.form.controls.dni.setValue('');
      expect(component.form.controls.dni.valid).toBeTrue();
      expect(component.form.controls.tutorNombre.invalid).toBeTrue();
      expect(component.form.controls.tutorDni.invalid).toBeTrue();
      component.form.controls.tutorNombre.setValue('María García');
      component.form.controls.tutorDni.setValue('12345678Z');
      expect(component.form.controls.tutorNombre.valid).toBeTrue();
      expect(component.form.controls.tutorDni.valid).toBeTrue();
    });

    it('exige DNI y respuesta de discapacidad a una persona adulta', async () => {
      await crear();
      component.form.controls.fechaNacimiento.setValue('1990-01-01');
      component.form.controls.dni.setValue('');
      pintar();
      expect(q('.tutor')).toBeNull();
      expect(component.form.controls.dni.invalid).toBeTrue();
      expect(component.form.controls.tieneDiscapacidad.invalid).toBeTrue();
      component.form.controls.dni.setValue('12345678Z');
      component.form.controls.tieneDiscapacidad.setValue(false);
      expect(component.form.controls.dni.valid).toBeTrue();
      expect(component.form.controls.tieneDiscapacidad.valid).toBeTrue();
    });

    it('muestra solo grupos compatibles con la edad', async () => {
      await crear();
      component.form.controls.fechaNacimiento.setValue('2016-01-01');
      component.form.controls.deporte.setValue('TAEKWONDO');
      component.cambiarDeporte();
      responderDeporte('TAEKWONDO', [
        { id: 1, rangoEdadMin: 5, rangoEdadMax: 12, turnos: [{ id: 11, diaSemana: 'Lunes', horaInicio: '17:00', horaFin: '18:00' }] },
        { id: 2, rangoEdadMin: 13, rangoEdadMax: 17, turnos: [{ id: 12, diaSemana: 'Martes', horaInicio: '18:00', horaFin: '19:00' }] },
      ]);
      expect(component.gruposCompatibles.map((g) => g.id)).toEqual([1]);
      expect(todos('.opcion-turno').map((t) => texto(t.querySelector('.ot-cuando')))).toEqual(['Lunes · 17:00–18:00']);
      expect(texto(q('.ot-edad'))).toBe('5–12 años');
      expect(texto(q('.plaza'))).toBe('Con plaza');
    });

    it('usa año de nacimiento para mantener toda la cohorte en el mismo grupo', async () => {
      await crear();
      component.form.controls.deporte.setValue('TAEKWONDO');
      component.cambiarDeporte();
      responderDeporte('TAEKWONDO', [
        { id: 1, rangoEdadMin: 7, rangoEdadMax: 7, turnos: [{ id: 11, diaSemana: 'Lunes', horaInicio: '17:00' }] },
        { id: 2, rangoEdadMin: 8, rangoEdadMax: 8, turnos: [{ id: 12, diaSemana: 'Lunes', horaInicio: '18:00' }] },
      ]);
      component.form.controls.fechaNacimiento.setValue('2018-01-02');
      expect(component.gruposCompatibles.map((g) => g.id)).toEqual([2]);
      component.form.controls.fechaNacimiento.setValue('2018-12-30');
      expect(component.gruposCompatibles.map((g) => g.id)).toEqual([2]);
    });

    it('pide la fecha antes de enseñar horarios y avisa si no hay compatibles', async () => {
      await crear();
      elegirDeporte('TAEKWONDO');
      responderDeporte('TAEKWONDO', GRUPOS_MENOR);
      expect(texto(q('.nota.info'))).toBe('Indica primero la fecha de nacimiento para ver los horarios de su edad.');
      escribir('p-fecha', '1950-01-01');
      expect(texto(q('.vacio-turnos'))).toBe('No hay horarios compatibles con la edad indicada.');
    });

    it('un turno por día: permite turnos de grupos distintos y reemplaza selección del mismo día', async () => {
      await crear();
      const grupos = [
        { id: 1, rangoEdadMin: 0, rangoEdadMax: 99, turnos: [{ id: 11, diaSemana: 'Lunes', horaInicio: '17:00', horaFin: '18:00' }] },
        {
          id: 2,
          rangoEdadMin: 0,
          rangoEdadMax: 99,
          turnos: [
            { id: 12, diaSemana: 'Jueves', horaInicio: '17:00', horaFin: '18:00' },
            { id: 13, diaSemana: 'lunes', horaInicio: '18:00', horaFin: '19:00' },
          ],
        },
      ];
      escribir('p-fecha', '1990-01-01');
      elegirDeporte('TAEKWONDO');
      responderDeporte('TAEKWONDO', grupos);
      const casillas = () => todos('input[name=turnos]') as HTMLInputElement[];
      casillas()[0].click();
      casillas()[1].click();
      pintar();
      expect(component.form.controls.turnoIds.value).toEqual([11, 12]);
      expect(texto(q('.resumen-turnos strong'))).toBe('2 turnos elegidos');
      casillas()[2].click();
      pintar();
      expect(component.form.controls.turnoIds.value).toEqual([12, 13]);
      expect(casillas().map((c) => c.checked)).toEqual([false, true, true]);
    });

    it('compara los días sin tildes ni mayúsculas', async () => {
      await crear();
      const normalizar = (dia: string) => (component as unknown as { normalizarDia(d: string): string }).normalizarDia(dia);
      expect(normalizar('Miércoles')).toBe('miercoles');
      expect(normalizar('SÁBADO')).toBe('sabado');
      expect(normalizar('miércoles')).toBe('miercoles');
      expect(normalizar('Lunes')).toBe('lunes');
      expect(normalizar('')).toBe('');
    });

    it('preselecciona solo el turno enlazado (?deporte=&turnoId=) tras conocer edad y grupos compatibles', async () => {
      await crear('/preinscripcion?deporte=TAEKWONDO&turnoId=12');
      expect(component.form.controls.deporte.value).toBe('TAEKWONDO');
      responderDeporte('TAEKWONDO', GRUPOS_MENOR);
      expect(component.form.controls.turnoIds.value).toEqual([]);
      escribir('p-fecha', '2016-01-01');
      expect(component.form.controls.turnoIds.value).toEqual([12]);
      expect((todos('input[name=turnos]') as HTMLInputElement[]).map((c) => c.checked)).toEqual([false, true]);
      // El turno enlazado está completo: aviso de lista de espera.
      expect(texto(q('.nota.espera'))).toContain('Este turno está completo.');
    });

    it('rechaza el turno enlazado incompatible con edad', async () => {
      await crear('/preinscripcion?deporte=TAEKWONDO&turnoId=11');
      responderDeporte('TAEKWONDO', [{ id: 1, rangoEdadMin: 5, rangoEdadMax: 12, turnos: [{ id: 11, diaSemana: 'Lunes' }] }]);
      escribir('p-fecha', '1990-01-01');
      expect(component.form.controls.turnoIds.value).toEqual([]);
      expect(component.errorHorarios).toContain('no es compatible');
      expect(texto(q('[role=alert].error'))).toBe(
        'Turno enlazado no está disponible o no es compatible con la edad indicada.',
      );
      expect(q('.nota.espera')).toBeNull();
    });

    it('mantiene enlaces antiguos de grupo sin seleccionar dos turnos del mismo día', async () => {
      await crear('/preinscripcion?deporte=TAEKWONDO&grupoId=7');
      responderDeporte('TAEKWONDO', [
        { id: 7, rangoEdadMin: 0, rangoEdadMax: 99, turnos: [{ id: 11, diaSemana: 'Lunes' }, { id: 12, diaSemana: 'lunes' }, { id: 13, diaSemana: 'Jueves' }] },
      ]);
      component.form.controls.fechaNacimiento.setValue('1990-01-01');
      expect(component.form.controls.turnoIds.value).toEqual([11, 13]);
    });
  });

  describe('envío', () => {
    it('adulto: el cuerpo es el de hoy campo a campo, con Idempotency-Key y error tratado en la página', async () => {
      await crear();
      await rellenarAdulto();
      enviar();
      const peticion = post();
      const cuerpo = peticion.request.body as Record<string, unknown>;
      expect(Object.keys(cuerpo)).toEqual(CLAVES_CUERPO);
      expect(cuerpo['firmaBase64']).toMatch(/^data:image\/png;base64,/);
      expect(cuerpo).toEqual({ ...CUERPO_ADULTO, firmaBase64: cuerpo['firmaBase64'] });
      expect(peticion.request.headers.get('Idempotency-Key')).toMatch(/^[A-Za-z0-9-]+$/);
      expect(peticion.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
      peticion.flush({ referencia: 'PRE-1', plazaAsignada: true, tokenDocumento: 't' });
    });

    it('menor con responsable: el cuerpo es el de hoy campo a campo', async () => {
      await crear();
      await rellenarMenor();
      enviar();
      const peticion = post();
      const cuerpo = peticion.request.body as Record<string, unknown>;
      expect(Object.keys(cuerpo)).toEqual(CLAVES_CUERPO);
      expect(cuerpo['firmaBase64']).toMatch(/^data:image\/png;base64,/);
      expect(cuerpo).toEqual({ ...CUERPO_MENOR, firmaBase64: cuerpo['firmaBase64'] });
      peticion.flush({ referencia: 'PRE-2', plazaAsignada: true, tokenDocumento: 't' });
    });

    it('las demás llamadas siguen con el aviso global (solo el envío se trata en la página)', async () => {
      await crear('/preinscripcion', null);
      const temporada = http.expectOne(fin('/public/temporada'));
      expect(temporada.request.context.get(ERROR_HANDLED_LOCALLY)).toBeFalse();
      temporada.flush({ temporada: '2026-2027' });
    });

    it('no envía sin firma', async () => {
      await crear();
      await rellenarAdulto();
      component.limpiarFirma();
      pintar();
      enviar();
      http.expectNone((r) => r.method === 'POST');
      expect(texto(q('#e-firma'))).toBe('Falta la firma.');
      expect(document.activeElement?.id).toBe('p-firma');
    });

    it('no envía sin aceptar las normas aunque la casilla siga bloqueada', async () => {
      await crear();
      await rellenarAdulto();
      component.form.controls.aceptacionNormas.reset({ value: false, disabled: true });
      pintar();
      enviar();
      http.expectNone((r) => r.method === 'POST');
      expect(texto(q('#e-normas'))).toBe('Tienes que aceptar las normas.');
      expect(document.activeElement).toBe(q('.normas-contenido'));
    });

    it('cambiar de deporte tras aceptar las normas vuelve a pedir la aceptación y bloquea el envío', async () => {
      await crear();
      await rellenarAdulto();
      expect(component.form.controls.aceptacionNormas.value).toBeTrue();
      elegirDeporte('TAEKWONDO');
      responderDeporte(
        'TAEKWONDO',
        [
          {
            id: 3,
            rangoEdadMin: 18,
            rangoEdadMax: 99,
            turnos: [{ id: 21, diaSemana: 'Jueves', horaInicio: '20:00', horaFin: '21:00', completo: false }],
          },
        ],
        NORMAS_LARGAS,
      );
      marcar('input[name=turnos]');
      await fotograma();
      pintar();
      const casilla = q<HTMLInputElement>('#p-normas-ok')!;
      expect(casilla.checked).toBeFalse();
      expect(casilla.disabled).toBeTrue();
      expect(component.form.controls.aceptacionNormas.value).toBeFalse();
      enviar();
      http.expectNone((r) => r.method === 'POST');
      expect(texto(q('#e-normas'))).toBe('Tienes que aceptar las normas.');
      expect(document.activeElement).toBe(q('.normas-contenido'));
    });

    it('con las normas aún cargando, el foco va a su caja y no se pierde', async () => {
      await crear();
      await rellenarAdulto();
      elegirDeporte('TAEKWONDO');
      enviar();
      http.expectNone((r) => r.method === 'POST');
      const caja = q('.normas')!;
      expect(texto(caja)).toBe('Cargando normas…');
      expect(document.activeElement).toBe(caja);
      responderDeporte('TAEKWONDO', []);
    });

    it('Enter (envío implícito) sale por «Enviar», una sola vez y con las mismas guardas', async () => {
      await crear();
      const formulario = q<HTMLFormElement>('form')!;
      const botonEnviar = q<HTMLButtonElement>('button[type=submit]')!;
      // Enter en un campo pulsa el primer botón de envío del formulario: debe ser «Enviar», no «Borrar firma».
      expect(formulario.querySelector('button:not([type=button])')).toBe(botonEnviar);
      formulario.requestSubmit(botonEnviar);
      pintar();
      http.expectNone((r) => r.method === 'POST');
      expect(texto(q('.aviso-faltan'))).toBe(AVISO_FALTAN);
      await rellenarAdulto();
      formulario.requestSubmit(botonEnviar);
      pintar();
      formulario.requestSubmit(botonEnviar);
      pintar();
      post().flush({ referencia: 'PRE-1', plazaAsignada: true, tokenDocumento: 't' });
    });

    it('un intento inválido tras un fallo quita el aviso del fallo', async () => {
      await crear();
      await rellenarAdulto();
      enviar();
      post().flush({ mensaje: 'Turno sin plaza.' }, { status: 400, statusText: 'Bad Request' });
      pintar();
      expect(q('.fallo')).not.toBeNull();
      component.limpiarFirma();
      pintar();
      enviar();
      http.expectNone((r) => r.method === 'POST');
      expect(q('.fallo')).toBeNull();
      expect(q('.mensaje-servidor')).toBeNull();
      expect(texto(q('.aviso-faltan'))).toBe(AVISO_FALTAN);
      expect(texto(q('#e-firma'))).toBe('Falta la firma.');
    });

    it('el servicio sin contexto deja el error al aviso global (otros llamadores, sin cambios)', async () => {
      await crear();
      TestBed.inject(PreinscripcionService).crear({ nombre: 'Ana' }, 'clave-1').subscribe();
      const peticion = post();
      expect(peticion.request.context.get(ERROR_HANDLED_LOCALLY)).toBeFalse();
      expect(peticion.request.headers.get('Idempotency-Key')).toBe('clave-1');
      expect(peticion.request.body).toEqual({ nombre: 'Ana' });
      peticion.flush({});
    });

    it('enviando: botón deshabilitado con aria-busy y línea de estado; sin capa', async () => {
      await crear();
      await rellenarAdulto();
      const boton = q<HTMLButtonElement>('button[type=submit]')!;
      expect(texto(boton)).toBe('Enviar preinscripción');
      expect(boton.getAttribute('aria-busy')).toBe('false');
      enviar();
      expect(boton.disabled).toBeTrue();
      expect(boton.getAttribute('aria-busy')).toBe('true');
      expect(texto(boton)).toBe('Enviando…');
      expect(q('.vivo')!.getAttribute('role')).toBe('status');
      expect(texto(q('.vivo'))).toBe('Estamos preparando tu solicitud firmada y enviándote la confirmación por correo.');
      expect(q('.submit-overlay')).toBeNull();
      // Un segundo envío mientras el primero sigue pendiente no sale.
      component.enviar();
      const peticion = post();
      peticion.flush({ referencia: 'PRE-1', plazaAsignada: true, tokenDocumento: 't' });
    });

    it('plaza asignada: la hoja sustituye al formulario, sube y enfoca su título', async () => {
      await crear();
      await rellenarAdulto();
      enviar();
      post().flush({ referencia: 'PRE-2026-0142', plazaAsignada: true, tokenDocumento: 'a b/c' });
      pintar();
      await Promise.resolve();
      await Promise.resolve();
      expect(q('form')).toBeNull();
      expect(texto(q('.hecho'))).toBe('¡Hecho!');
      expect(texto(q('#h2-resultado'))).toBe('Plaza asignada');
      expect(texto(q('.referencia'))).toBe('Referencia: PRE-2026-0142');
      expect(texto(q('.resultado .texto'))).toContain('ya cuenta en el aforo de los turnos elegidos');
      expect(scroll.scrollToTopAfterNextRender).toHaveBeenCalledOnceWith('auto');
      expect(document.activeElement).toBe(q('#h2-resultado'));
      const descarga = q<HTMLAnchorElement>('a.descargar')!;
      expect(texto(descarga)).toBe('Descargar solicitud firmada');
      expect(descarga.getAttribute('href')).toMatch(/\/preinscripciones\/PRE-2026-0142\/documento\?token=a%20b%2Fc$/);
      const volver = todos('.resultado a').find((a) => texto(a) === 'Volver al inicio')!;
      expect(volver.getAttribute('href')).toBe('/');
    });

    it('lista de espera: título y posición', async () => {
      await crear();
      await rellenarAdulto();
      enviar();
      post().flush({ referencia: 'PRE-9', plazaAsignada: false, posicionListaEspera: 3, tokenDocumento: 'tok' });
      pintar();
      expect(texto(q('#h2-resultado'))).toBe('Estás en lista de espera');
      expect(texto(q('.resultado .texto'))).toBe(
        'Todos los horarios elegidos están completos. Estás en la posición 3. Te avisamos en cuanto uno tenga plaza.',
      );
      expect(q<HTMLAnchorElement>('a.descargar')!.getAttribute('href')).toMatch(/\/PRE-9\/documento\?token=tok$/);
    });

    it('fallo con mensaje del servidor: aviso en la página, datos intactos y reintento con la misma clave', async () => {
      await crear();
      await rellenarAdulto();
      enviar();
      const primera = post();
      const clave = primera.request.headers.get('Idempotency-Key');
      primera.flush({ message: 'Ya existe una preinscripción con esos datos.' }, { status: 409, statusText: 'Conflict' });
      pintar();
      const aviso = q('.fallo')!;
      expect(aviso.getAttribute('role')).toBe('alert');
      expect(texto(aviso)).toContain('No se ha podido enviar. Tus datos siguen aquí.');
      expect(texto(q('.mensaje-servidor'))).toBe('Ya existe una preinscripción con esos datos.');
      expect(q<HTMLInputElement>('#p-nombre')!.value).toBe('Ana');
      expect(q<HTMLButtonElement>('button[type=submit]')!.disabled).toBeFalse();
      enviar();
      expect(q('.fallo')).toBeNull();
      const segunda = post();
      expect(segunda.request.headers.get('Idempotency-Key')).toBe(clave);
      segunda.flush({ mensaje: 'Turno sin plaza.' }, { status: 400, statusText: 'Bad Request' });
      pintar();
      expect(texto(q('.mensaje-servidor'))).toBe('Turno sin plaza.');
    });

    it('fallo sin mensaje: el texto por defecto del boceto', async () => {
      await crear();
      await rellenarAdulto();
      enviar();
      post().flush(null, { status: 500, statusText: 'Error' });
      pintar();
      expect(q('.mensaje-servidor')).toBeNull();
      expect(todos('.fallo p').map(texto)).toEqual([
        'No se ha podido enviar. Tus datos siguen aquí.',
        'Vuelve a intentarlo o llama al 625 752 354.',
      ]);
      expect(q('.fallo a')!.getAttribute('href')).toBe('tel:+34625752354');
    });
  });

  describe('botón con avión y hoja de resultado (piezas 6 y 7)', () => {
    const boton = () => q<HTMLButtonElement>('button[type=submit]')!;
    const ok = { referencia: 'PRE-1', plazaAsignada: true, tokenDocumento: 't' };

    beforeEach(() => (reloj.reducir = false));

    it('una sola petición; el resultado espera al primer rizo entero y a la salida del avión', async () => {
      await crear();
      await rellenarAdulto();
      const ancho = getComputedStyle(boton()).width;
      enviar();
      expect(texto(boton())).toBe('Enviando…');
      expect(boton().style.width).toBe(ancho);
      const peticion = post();
      // La respuesta llega enseguida: «Enviando…» sigue hasta acabar el rizo y salir.
      peticion.flush(ok);
      pintar();
      expect(q('form')).not.toBeNull();
      expect(boton().disabled).toBeTrue();
      // Mientras vuela, ni el botón ni el envío implícito vuelven a mandar nada.
      enviar();
      component.enviar();
      q<HTMLFormElement>('form')!.requestSubmit();
      pintar();
      http.expectNone((r) => r.method === 'POST');
      reloj.avanzar(RIZO_MS - 40);
      pintar();
      expect(q('form')).not.toBeNull();
      reloj.avanzar(SALIDA_MS + 100);
      pintar();
      await Promise.resolve();
      await Promise.resolve();
      expect(q('form')).toBeNull();
      expect(texto(q('#h2-resultado'))).toBe('Plaza asignada');
      expect(document.activeElement).toBe(q('#h2-resultado'));
      http.expectNone((r) => r.method === 'POST');
    });

    it('la hoja de resultado cae como las de la página y, con plaza, Maki celebra (imagen diferida y con medidas)', async () => {
      await crear();
      await rellenarAdulto();
      enviar();
      post().flush(ok);
      reloj.avanzar(RIZO_MS + SALIDA_MS + 100);
      pintar();
      expect(q('.resultado')!.closest('app-escaparate-hoja')!.classList).toContain('cuelga');
      const maki = q<HTMLImageElement>('.resultado img.maki-salta')!;
      expect(maki.getAttribute('src')).toBe('assets/media/escaparate/maki-celebrar-3d-240.webp');
      expect(maki.getAttribute('sizes')).toBe('80px');
      expect(maki.getAttribute('loading')).toBe('lazy');
      expect(maki.getAttribute('width')).toBe('512');
      expect(maki.getAttribute('height')).toBe('512');
      expect(maki.alt).toBe('');
    });

    it('lista de espera: sin Maki (no está decidido)', async () => {
      await crear();
      await rellenarAdulto();
      enviar();
      post().flush({ referencia: 'PRE-9', plazaAsignada: false, posicionListaEspera: 3, tokenDocumento: 'tok' });
      reloj.avanzar(RIZO_MS + SALIDA_MS + 100);
      pintar();
      expect(texto(q('#h2-resultado'))).toBe('Estás en lista de espera');
      expect(q('.maki-salta')).toBeNull();
    });

    it('fallo: el avión acaba el rizo y vuelve; después se reactiva el botón y sale el aviso en la página', async () => {
      await crear();
      await rellenarAdulto();
      enviar();
      post().flush(null, { status: 500, statusText: 'Error' });
      pintar();
      expect(q('.fallo')).toBeNull();
      expect(boton().disabled).toBeTrue();
      reloj.avanzar(RIZO_MS + VUELTA_MS + 60);
      pintar();
      expect(q('.fallo')).not.toBeNull();
      expect(boton().disabled).toBeFalse();
      expect(boton().getAttribute('aria-busy')).toBe('false');
      expect(texto(boton())).toBe('Enviar preinscripción');
      expect(boton().style.width).toBe('');
    });

    it('movimiento reducido: sin vuelo ni espera', async () => {
      reloj.reducir = true;
      await crear();
      await rellenarAdulto();
      enviar();
      post().flush(ok);
      pintar();
      expect(texto(q('#h2-resultado'))).toBe('Plaza asignada');
      expect(reloj.pedidos).toBe(0);
    });

    it('el aviso de estado va debajo del botón y sin indicador girando', async () => {
      await crear();
      await rellenarAdulto();
      enviar();
      const vivo = q('.vivo')!;
      expect(boton().compareDocumentPosition(vivo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(q('.giro')).toBeNull();
      post().flush(ok);
      reloj.avanzar(RIZO_MS + SALIDA_MS + 100);
    });
  });

  describe('actividades del catálogo público', () => {
    it('ofrece las actividades del catálogo público, por orden y con su nombre', async () => {
      catalogo$ = of({
        disciplinas: [
          { codigo: 'PILATES', nombre: 'Pilates', orden: 3 },
          { codigo: 'TAEKWONDO', nombre: 'Taekwondo', orden: 1 },
          { codigo: 'DEFENSA_PERSONAL_FEMENINA', nombre: 'Defensa Personal Femenina', orden: 4 },
          { codigo: 'KICKBOXING', nombre: 'Kickboxing', orden: 2 },
        ],
      });
      await crear();
      expect(component.deportes).toEqual([
        ['TAEKWONDO', 'Taekwondo'],
        ['KICKBOXING', 'Kickboxing'],
        ['PILATES', 'Pilates'],
        ['DEFENSA_PERSONAL_FEMENINA', 'Defensa Personal Femenina'],
      ]);
      expect(component.cargandoDeportes).toBeFalse();
      expect(todos('#p-deporte option').map(texto)).toEqual([
        'Elige un deporte',
        'Taekwondo',
        'Kickboxing',
        'Pilates',
        'Defensa Personal Femenina',
      ]);
    });

    it('segunda escuela: solo ofrece JUDO y acepta ?deporte=JUDO', async () => {
      catalogo$ = of({ disciplinas: [{ codigo: 'JUDO', nombre: 'Judo', orden: 1 }] });
      await crear('/preinscripcion?deporte=JUDO&turnoId=5');
      expect(component.deportes).toEqual([['JUDO', 'Judo']]);
      expect(component.form.controls.deporte.value).toBe('JUDO');
      responderDeporte('JUDO', []);
    });

    it('ignora ?deporte= con una disciplina que la escuela no ofrece', async () => {
      catalogo$ = of({ disciplinas: [{ codigo: 'JUDO', nombre: 'Judo', orden: 1 }] });
      await crear('/preinscripcion?deporte=TAEKWONDO');
      expect(component.form.controls.deporte.value).toBe('');
      http.expectNone(fin('/public/grupos/TAEKWONDO'));
    });

    it('muestra «Cargando» hasta recibir el catálogo y aplica entonces ?deporte=', async () => {
      const respuesta = new Subject<unknown>();
      catalogo$ = respuesta;
      await crear('/preinscripcion?deporte=JUDO');
      expect(component.cargandoDeportes).toBeTrue();
      expect(texto(q('#p-deporte option'))).toBe('Cargando actividades…');
      expect(component.deportes).toEqual([]);
      respuesta.next({ disciplinas: [{ codigo: 'JUDO', nombre: 'Judo', orden: 1 }] });
      pintar();
      expect(component.cargandoDeportes).toBeFalse();
      expect(component.form.controls.deporte.value).toBe('JUDO');
      responderDeporte('JUDO', []);
    });

    it('si falla el catálogo público, lista vacía y aviso (nunca las actividades de Taemoi)', async () => {
      catalogo$ = throwError(() => new Error('fallo'));
      await crear();
      expect(component.deportes).toEqual([]);
      expect(component.cargandoDeportes).toBeFalse();
      expect(component.errorDeportes).toBeTrue();
      expect(texto(q('#p-deporte option'))).toBe('No se pudieron cargar las actividades');
    });
  });
});
