import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AsistenciaDeAlumno, ResumenAsistenciaAlumno } from '../../interfaces/asistencia';
import { DeporteDelAlumno, FichaAlumnoProfesor, PaseCreado, SaludAlumno } from '../../interfaces/profesor';
import { AuthenticationService } from '../../servicios/authentication/authentication.service';
import { AsistenciaService } from '../../servicios/endpoints/asistencia.service';
import { ProfesorService } from '../../servicios/endpoints/profesor.service';
import { AvisosService } from '../avisos/avisos.service';
import { ConfirmacionService } from '../dialogo/confirmacion.service';
import { eur } from '../formato/formato-es';
import { OpcionesConfirmacion, ResultadoConfirmacion, ValoresDialogo } from '../dialogo/dialogo.component';
import { FichaProfesorPanelComponent, NOTA_PASE, NOTA_PASE_GESTION } from './ficha-profesor-panel.component';

function deporte(cambios: Partial<DeporteDelAlumno> = {}): DeporteDelAlumno {
  return {
    deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: { codigo: 'AMARILLO', nombre: 'Amarillo' }, fechaGrado: '2026-03-12',
    apto: true, deMisGrupos: true, admitePases: true, siguienteGrado: { codigo: 'NARANJA', nombre: 'Naranja' }, pideRojoBordado: false,
    ...cambios,
  };
}

function ficha(deportes: DeporteDelAlumno[] = [deporte()]): FichaAlumnoProfesor {
  return {
    id: 3, nombre: 'Ana', apellidos: 'Prueba Ficticia', edad: 9,
    grupos: [{ id: 4, nombre: 'Infantil lunes y miércoles', sede: null }],
    contacto: [
      { tipo: 'TUTOR', nombre: 'María', apellidos: 'Ficticia', parentesco: 'MADRE', telefono: '600 000 000' },
      { tipo: 'ALUMNO', nombre: null, apellidos: null, parentesco: null, telefono: '600 000 001' },
    ],
    deportes,
  };
}

const SALUD: SaludAlumno = {
  tieneDiscapacidad: null, discapacidadTipos: [], discapacidadOtra: null,
  alumnoId: 3, registrado: true, lesionEnfermedad: true, descripcion: 'Asma leve', impideActividad: false, impideDetalle: null, alergias: null,
};

const PASE: PaseCreado = { deporte: deporte(), cargo: { id: 9, concepto: 'Pase a Naranja (Taekwondo)', importe: 1234.5 } };

const MES_VACIO: AsistenciaDeAlumno = { presentes: 0, clases: 0, dias: [] };

describe('FichaProfesorPanelComponent', () => {
  let fixture: ComponentFixture<FichaProfesorPanelComponent>;
  let componente: FichaProfesorPanelComponent;
  let profesor: jasmine.SpyObj<ProfesorService>;
  let avisos: jasmine.SpyObj<AvisosService>;
  let asistencia: jasmine.SpyObj<AsistenciaService>;
  let navegar: jasmine.Spy;
  let opcionesDialogo: OpcionesConfirmacion | null;
  let valoresDialogo: ValoresDialogo;
  let resultadoDialogo: ResultadoConfirmacion | null;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (selector: string) => el().querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const boton = (t: string) =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.replace(/\s+/g, ' ').trim() === t);
  const bloques = () => Array.from(el().querySelectorAll('.ficha__bloque'));
  const bloqueDe = (nombre: string) => bloques().find((b) => b.querySelector('h2')?.textContent?.trim() === nombre) as HTMLElement;

  function crear(datos = ficha(), query: Record<string, string> = { grupo: '4' }, roles: string[] = ['ROLE_PROFESOR'], resumen: ResumenAsistenciaAlumno[] = []): void {
    profesor = jasmine.createSpyObj<ProfesorService>('ProfesorService', [
      'ficha', 'salud', 'actualizarApto', 'actualizarFechaGrado', 'pasarGrado',
    ]);
    profesor.ficha.and.returnValue(of(datos));
    avisos = jasmine.createSpyObj<AvisosService>('AvisosService', ['exito', 'error']);
    asistencia = jasmine.createSpyObj<AsistenciaService>('AsistenciaService', ['deAlumno', 'resumen']);
    asistencia.deAlumno.and.returnValue(of(MES_VACIO));
    asistencia.resumen.and.returnValue(of(resumen));
    opcionesDialogo = null;
    valoresDialogo = {};
    resultadoDialogo = null;
    // El diálogo del panel: ejecuta `comprobar` como lo haría al pulsar «Crear cargo» y confirma si no hay error.
    const confirmacion = {
      confirmar: async (opciones: OpcionesConfirmacion): Promise<ResultadoConfirmacion> => {
        opcionesDialogo = opciones;
        const error = await opciones.comprobar?.(valoresDialogo);
        resultadoDialogo = error ? { confirmado: false, valor: null } : { confirmado: true, valor: null, valores: valoresDialogo };
        return resultadoDialogo;
      },
    };
    TestBed.configureTestingModule({
      imports: [FichaProfesorPanelComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ProfesorService, useValue: profesor },
        { provide: AvisosService, useValue: avisos },
        { provide: AsistenciaService, useValue: asistencia },
        { provide: ConfirmacionService, useValue: confirmacion },
        { provide: AuthenticationService, useValue: { getRolesActuales: () => roles } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ alumnoId: '3' }), queryParamMap: convertToParamMap(query) } },
        },
      ],
    });
    if (query['ex']) navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(FichaProfesorPanelComponent);
    componente = fixture.componentInstance;
    fixture.detectChanges();
  }

  /** `NgForm` registra cada `ngModel` en una microtarea: hasta entonces el campo ni tiene valor ni escucha lo que se teclee. */
  async function asentarFormulario(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('pantalla propia: nombre, edad, grupos, contacto con «Llamar» y la miga al grupo; sin navegación del profesor', () => {
    crear();
    expect(texto('h1')).toBe('Ana Prueba Ficticia');
    expect(texto('.ficha__cabecera .ficha__secundario')).toBe('9 años · Infantil lunes y miércoles');
    const contactos = el().querySelectorAll('.ficha__contacto');
    expect(contactos[0].querySelector('.ficha__contacto-nombre')?.textContent?.trim()).toBe('María Ficticia');
    expect(contactos[0].querySelector('.ficha__secundario')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Madre · 600 000 000');
    expect(contactos[0].querySelector('a.ficha__boton')?.getAttribute('href')).toBe('tel:600000000');
    expect(contactos[1].querySelector('.ficha__contacto-nombre')?.textContent?.trim()).toBe('Ana Prueba Ficticia');
    const miga = el().querySelector('nav.ficha__migas a');
    expect(miga?.textContent?.trim()).toBe('Infantil lunes y miércoles');
    expect(miga?.getAttribute('href')).toBe('/mis-grupos/4');
    expect(el().textContent).not.toContain('Volver');
    expect(el().querySelector('app-navegacion-profesor')).toBeNull();
    expect(el().textContent).not.toContain('Cerrar sesión');
  });

  it('la miga cae en «Mis grupos» si no llega el grupo de origen', () => {
    crear(ficha(), {});
    expect(el().querySelector('nav.ficha__migas a')?.textContent?.trim()).toBe('Mis grupos');
    expect(el().querySelector('nav.ficha__migas a')?.getAttribute('href')).toBe('/mis-grupos');
  });

  it('no enseña NIF, email ni dirección (lo justo para el profesor)', () => {
    crear();
    expect(el().textContent).not.toMatch(/NIF|DNI|email|correo|dirección/i);
  });

  it('un bloque por deporte: los de sus grupos, luego Salud y al final los de solo lectura, sin controles', async () => {
    crear(ficha([
      deporte({ deporte: 'KICKBOXING', deporteNombre: 'Kickboxing', deMisGrupos: false, apto: true, grado: { codigo: 'BLANCO', nombre: 'Blanco' }, fechaGrado: '2026-09-15' }),
      deporte(),
    ]));
    await asentarFormulario();
    expect(bloques().map((b) => b.querySelector('h2')?.textContent?.trim())).toEqual(['Contacto', 'Asistencia', 'Taekwondo', 'Salud', 'Kickboxing']);
    const taekwondo = bloqueDe('Taekwondo');
    const kick = bloqueDe('Kickboxing');
    expect(taekwondo.textContent).not.toContain('Solo lectura');
    expect(taekwondo.textContent).toContain('Amarillo');
    expect(taekwondo.querySelector<HTMLInputElement>('input[type="date"]')!.value).toBe('2026-03-12');
    expect(kick.querySelector('.ficha__bloque-cabeza')?.lastElementChild?.textContent?.trim()).toBe('Solo lectura');
    expect(kick.querySelector('[role="switch"], button, input')).toBeNull();
    expect(kick.textContent).toContain('Blanco');
    expect(kick.textContent).toContain('15/09/2026');
    const apto = Array.from(kick.querySelectorAll('.ficha__datos > div')).find((f) => f.querySelector('dt')?.textContent?.trim() === 'Apto para examen');
    expect(apto?.querySelector('dd')?.textContent?.trim()).toBe('Sí');
  });

  it('el grado sale formateado y con la muestra de color del cinturón', () => {
    crear(ficha([deporte({ grado: { codigo: 'BLANCO_AMARILLO', nombre: 'BLANCO-AMARILLO' } })]));
    const cinto = bloqueDe('Taekwondo').querySelector<HTMLElement>('pn-cinturon.ficha__cinto')!;
    expect(cinto).not.toBeNull();
    expect(cinto.querySelectorAll('[data-franja]').length).toBe(2);
    expect(bloqueDe('Taekwondo').textContent).not.toContain('BLANCO-AMARILLO');
  });

  it('rayas (solo lectura): el cinturón con sus rayas y «2 y media de 5 rayas»', () => {
    crear(ficha([deporte({ mediasRallas: 5, aplicaRallas: true })]));
    const bloque = bloqueDe('Taekwondo');
    expect(bloque.querySelectorAll('pn-cinturon.ficha__cinto [data-ralla]').length).toBe(3);
    expect(bloque.querySelector('[data-rallas]')?.textContent?.trim()).toBe('2 y media de 5 rayas');
    expect(bloque.querySelector('[data-listo]')).toBeNull();
  });

  it('rayas: con las 5 y apto, solo «Apto» y no «Listo para examen»', () => {
    crear({ ...ficha([deporte({ mediasRallas: 10, aplicaRallas: true, apto: true })]), genero: 'FEMENINO' });
    const marcas = bloqueDe('Taekwondo').querySelectorAll('[data-listo]');
    expect(marcas.length).toBe(1);
    expect(marcas[0].textContent?.trim()).toBe('Apta');
  });

  it('rayas: con las 5, «5 de 5 rayas» y «Listo para examen»', () => {
    crear(ficha([deporte({ mediasRallas: 10, aplicaRallas: true, apto: false })]));
    expect(bloqueDe('Taekwondo').querySelector('[data-rallas]')?.textContent?.trim()).toBe('5 de 5 rayas');
    expect(bloqueDe('Taekwondo').querySelector('[data-listo]')?.textContent?.trim()).toBe('Listo para examen');
  });

  it('rayas: con las 5 y género FEMENINO, «Lista para examen»', () => {
    crear({ ...ficha([deporte({ mediasRallas: 10, aplicaRallas: true, apto: false })]), genero: 'FEMENINO' });
    expect(bloqueDe('Taekwondo').querySelector('[data-listo]')?.textContent?.trim()).toBe('Lista para examen');
  });

  it('rayas: sin usarse (PUM/DAN o disciplina apagada), ni rayas ni texto', () => {
    crear(ficha([deporte({ mediasRallas: null, aplicaRallas: false })]));
    expect(bloqueDe('Taekwondo').querySelectorAll('[data-ralla]').length).toBe(0);
    expect(bloqueDe('Taekwondo').querySelector('[data-rallas]')).toBeNull();
  });

  describe('apto', () => {
    it('el interruptor, a la izquierda de la etiqueta, es role=switch y envía el cambio; al fallar avisa con un aviso de error', () => {
      crear();
      const interruptor = () => el().querySelector<HTMLButtonElement>('[role="switch"]')!;
      expect(interruptor().firstElementChild?.classList).toContain('ficha__interruptor');
      expect(interruptor().getAttribute('aria-checked')).toBe('true');
      profesor.actualizarApto.and.returnValue(of(deporte({ apto: false })));
      interruptor().click();
      fixture.detectChanges();
      expect(profesor.actualizarApto).toHaveBeenCalledOnceWith(3, 'TAEKWONDO', false);
      expect(interruptor().getAttribute('aria-checked')).toBe('false');

      profesor.actualizarApto.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      interruptor().click();
      expect(avisos.error).toHaveBeenCalledWith('No se ha podido cambiar el apto.');
    });
  });

  describe('fecha de grado', () => {
    const campo = () => el().querySelector<HTMLInputElement>('input[type="date"]')!;
    const escribir = (valor: string) => {
      campo().value = valor;
      campo().dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    it('el campo está a la vista con «obligatorio»; Guardar y Cancelar solo aparecen al cambiarla', async () => {
      crear();
      await asentarFormulario();
      expect(texto('.ficha__etiqueta')).toBe('Fecha de grado obligatorio');
      expect(campo().value).toBe('2026-03-12');
      expect(boton('Guardar')).toBeUndefined();
      escribir('2026-05-01');
      expect(boton('Guardar')).toBeDefined();
      expect(boton('Cancelar')).toBeDefined();
      boton('Cancelar')!.click();
      fixture.detectChanges();
      await asentarFormulario();
      expect(boton('Guardar')).toBeUndefined();
      expect(campo().value).toBe('2026-03-12');
    });

    it('guarda con la fecha elegida con la misma llamada de hoy', async () => {
      crear();
      await asentarFormulario();
      const avisado = jasmine.createSpy('fechaGradoCambiada');
      fixture.componentInstance.fechaGradoCambiada.subscribe(avisado);
      profesor.actualizarFechaGrado.and.returnValue(of(deporte({ fechaGrado: '2026-05-01', apto: true })));
      escribir('2026-05-01');
      expect(avisado).not.toHaveBeenCalled();
      boton('Guardar')!.click();
      fixture.detectChanges();
      expect(profesor.actualizarFechaGrado).toHaveBeenCalledOnceWith(3, 'TAEKWONDO', '2026-05-01');
      expect(avisado).toHaveBeenCalledOnceWith({ alumnoId: 3, deporte: 'TAEKWONDO', apto: true });
      expect(profesor.ficha).withContext('relee los pagos, para que ficha y fila digan lo mismo').toHaveBeenCalledTimes(2);
      expect(boton('Guardar')).toBeUndefined();
      expect(campo().value).toBe('2026-05-01');
    });

    it('no se guarda vacía y el error sale en línea; un fallo del servidor también', async () => {
      crear();
      await asentarFormulario();
      escribir('');
      boton('Guardar')!.click();
      fixture.detectChanges();
      expect(profesor.actualizarFechaGrado).not.toHaveBeenCalled();
      expect(texto('.ficha__error')).toBe('Elige una fecha.');

      profesor.actualizarFechaGrado.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 400, error: { mensaje: 'Fecha futura' } }))
      );
      escribir('2026-05-01');
      boton('Guardar')!.click();
      fixture.detectChanges();
      expect(texto('.ficha__error')).toBe('Fecha futura');
      expect(avisos.error).not.toHaveBeenCalled();
    });
  });

  describe('pase (decisión 207)', () => {
    it('un solo botón «Proponer pase» y el diálogo pide el tipo con radios; sin tipo no se envía nada', async () => {
      crear();
      expect(boton('Proponer pase')).toBeDefined();
      expect(boton('Pase con derecho de examen')).toBeUndefined();
      boton('Proponer pase')!.click();
      await fixture.whenStable();
      expect(opcionesDialogo!.titulo).toBe('Crear cargo del pase');
      expect(opcionesDialogo!.mensaje).toEqual([{ fuerte: 'Ana Prueba Ficticia' }, ' · Taekwondo']);
      const tipo = opcionesDialogo!.campos![0];
      expect(tipo.tipo).toBe('pastillas');
      expect(tipo.opciones!.map((o) => o.texto)).toEqual(['Con derecho de examen', 'Por recompensa']);
      expect(opcionesDialogo!.destacado).toBeUndefined();
      expect(profesor.pasarGrado).not.toHaveBeenCalled();
      expect(resultadoDialogo!.confirmado).toBeFalse();
    });

    it('con el tipo elegido la petición sale con el cuerpo de la ficha de hoy y avisa con el cargo', async () => {
      crear();
      profesor.pasarGrado.and.returnValue(of(PASE));
      valoresDialogo = { 'tipo-pase': 'examen' };
      boton('Proponer pase')!.click();
      await fixture.whenStable();
      expect(opcionesDialogo!.accion).toBe('Crear cargo');
      expect(opcionesDialogo!.bloques).toContain({ tipo: 'parrafo', partes: [NOTA_PASE] });
      // Misma llamada que la ficha de hoy: (alumno, deporte, tipo, pideRojoBordado && rojoBordado).
      expect(profesor.pasarGrado).toHaveBeenCalledOnceWith(3, 'TAEKWONDO', 'examen', false);
      const [mensaje, accion] = avisos.exito.calls.mostRecent().args;
      expect(mensaje).toBe(`Cargo creado · Pase a Naranja (Taekwondo) · ${eur(1234.5)}`);
      expect(mensaje).toMatch(/1\.234,50/);
      expect(accion!.texto).toBe('Ir a Mi caja');
    });

    it('con la confirmación pendiente, pulsar «Proponer pase» varias veces abre un solo diálogo y no envía nada', async () => {
      crear();
      const confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.returnValue(new Promise(() => undefined));
      boton('Proponer pase')!.click();
      boton('Proponer pase')!.click();
      void componente.proponerPase(componente.ficha!.deportes[0]);
      await fixture.whenStable();
      expect(confirmar).toHaveBeenCalledTimes(1);
      expect(profesor.pasarGrado).not.toHaveBeenCalled();
    });

    it('«Por recompensa» usa el mismo endpoint con el tipo recompensa', async () => {
      crear();
      profesor.pasarGrado.and.returnValue(of(PASE));
      valoresDialogo = { 'tipo-pase': 'recompensa' };
      boton('Proponer pase')!.click();
      await fixture.whenStable();
      expect(profesor.pasarGrado).toHaveBeenCalledOnceWith(3, 'TAEKWONDO', 'recompensa', false);
    });

    it('la gestión lee «tesorería» y el aviso lleva a tesorería', async () => {
      crear(ficha(), { grupo: '4' }, ['ROLE_MANAGER']);
      profesor.pasarGrado.and.returnValue(of(PASE));
      valoresDialogo = { 'tipo-pase': 'examen' };
      const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      boton('Proponer pase')!.click();
      await fixture.whenStable();
      expect(opcionesDialogo!.bloques).toContain({ tipo: 'parrafo', partes: [NOTA_PASE_GESTION] });
      const accion = avisos.exito.calls.mostRecent().args[1]!;
      expect(accion.texto).toBe('Ir a tesorería');
      accion.alPulsar();
      expect(navegar).toHaveBeenCalledWith(['/tesoreriaCobros']);
    });

    it('con Rojo / Rojo bordado pide también el grado y rojoBordado=true solo si se elige', async () => {
      crear(ficha([deporte({ pideRojoBordado: true, siguienteGrado: { codigo: 'ROJO', nombre: 'Rojo' } })]));
      profesor.pasarGrado.and.returnValue(of(PASE));
      valoresDialogo = { 'tipo-pase': 'examen' };
      boton('Proponer pase')!.click();
      await fixture.whenStable();
      const grado = opcionesDialogo!.campos!.find((c) => c.id === 'grado-pase')!;
      expect(grado.opciones!.map((o) => o.texto)).toEqual(['Rojo', 'Rojo bordado']);
      expect(JSON.stringify(opcionesDialogo!.bloques)).toContain('Rojo o Rojo bordado');
      expect(profesor.pasarGrado).toHaveBeenCalledWith(3, 'TAEKWONDO', 'examen', false);

      valoresDialogo = { 'tipo-pase': 'recompensa', 'grado-pase': 'rojo-bordado' };
      boton('Proponer pase')!.click();
      await fixture.whenStable();
      expect(profesor.pasarGrado.calls.mostRecent().args).toEqual([3, 'TAEKWONDO', 'recompensa', true]);
    });

    it('kickboxing: el rojo es marrón (nombre del grado que trae la API): «Marrón» / «Marrón bordado», mismo envío', async () => {
      crear(ficha([deporte({ deporte: 'KICKBOXING', deporteNombre: 'Kickboxing', pideRojoBordado: true,
        siguienteGrado: { codigo: 'ROJO', nombre: 'MARRÓN' } })]));
      profesor.pasarGrado.and.returnValue(of(PASE));
      valoresDialogo = { 'tipo-pase': 'examen', 'grado-pase': 'rojo-bordado' };
      boton('Proponer pase')!.click();
      await fixture.whenStable();
      const grado = opcionesDialogo!.campos!.find((c) => c.id === 'grado-pase')!;
      expect(grado.opciones!.map((o) => o.texto)).toEqual(['Marrón', 'Marrón bordado']);
      const destino = JSON.stringify(opcionesDialogo!.bloques);
      expect(destino).toContain('Marrón o Marrón bordado');
      expect(destino).not.toContain('Rojo');
      expect(profesor.pasarGrado).toHaveBeenCalledOnceWith(3, 'KICKBOXING', 'examen', true);
    });

    it('un fallo deja el diálogo con el error del servidor en línea y no avisa', async () => {
      crear();
      profesor.pasarGrado.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { mensaje: 'Ya hay un pase pendiente de cobro para este deporte' } }))
      );
      valoresDialogo = { 'tipo-pase': 'recompensa' };
      boton('Proponer pase')!.click();
      await fixture.whenStable();
      expect(resultadoDialogo!.confirmado).toBeFalse();
      expect(avisos.exito).not.toHaveBeenCalled();
      const error = await opcionesDialogo!.comprobar!(valoresDialogo);
      expect(error).toEqual({ mensaje: 'Ya hay un pase pendiente de cobro para este deporte' });
      expect(profesor.ficha).withContext('sin cargo no se relee').toHaveBeenCalledTimes(1);
    });

    describe('los pagos vencidos tras crear el cargo', () => {
      let emitidos: unknown[];

      /** Ficha al día (embebida si se pide), con el pase creado y la relectura en manos del test. */
      async function proponer(embebida = false): Promise<Subject<FichaAlumnoProfesor>> {
        crear({ ...ficha(), pagosVencidos: [] });
        if (embebida) {
          fixture.destroy();
          fixture = TestBed.createComponent(FichaProfesorPanelComponent);
          componente = fixture.componentInstance;
          fixture.componentRef.setInput('embebida', true);
          fixture.componentRef.setInput('alumnoId', 3);
          fixture.detectChanges();
        }
        emitidos = [];
        componente.pagosCambiados.subscribe((c) => emitidos.push(c));
        return otroPase();
      }

      async function otroPase(): Promise<Subject<FichaAlumnoProfesor>> {
        const relectura = new Subject<FichaAlumnoProfesor>();
        profesor.ficha.calls.reset();
        profesor.ficha.and.returnValue(relectura);
        profesor.pasarGrado.and.returnValue(of(PASE));
        valoresDialogo = { 'tipo-pase': 'examen' };
        await componente.proponerPase(componente.ficha!.deportes[0]);
        expect(profesor.ficha).toHaveBeenCalledOnceWith(3);
        return relectura;
      }

      it('se releen: de la lectura solo se toman los pagos y la lista de al lado los recibe', async () => {
        const relectura = await proponer();
        const antes = componente.ficha!;
        expect(componente.cargando).withContext('la ficha sigue en pantalla').toBeFalse();
        expect(antes.pagosVencidos).withContext('no se deduce en local').toEqual([]);
        relectura.next({ ...ficha([deporte({ apto: false, mediasRallas: 1, fechaGrado: '2020-01-01' })]), nombre: 'Otro', pagosVencidos: ['EXAMEN'] });
        expect(componente.ficha).toEqual({ ...antes, pagosVencidos: ['EXAMEN'] });
        expect(emitidos).toEqual([{ alumnoId: 3, pagosVencidos: ['EXAMEN'] }]);
      });

      it('«no se sabe» (null) también vale; un API anterior, sin el dato, no cambia nada', async () => {
        (await proponer()).next(ficha());
        expect(componente.ficha!.pagosVencidos).toEqual([]);
        expect(emitidos).toEqual([]);
        (await otroPase()).next({ ...ficha(), pagosVencidos: null });
        expect(componente.ficha!.pagosVencidos).toBeNull();
        expect(emitidos).toEqual([{ alumnoId: 3, pagosVencidos: null }]);
      });

      it('si la relectura falla, se queda el valor anterior y no se enseña ningún error', async () => {
        const relectura = await proponer();
        relectura.error(new HttpErrorResponse({ status: 500 }));
        fixture.detectChanges();
        expect(componente.ficha!.pagosVencidos).toEqual([]);
        expect(componente.error).toBeNull();
        expect(el().querySelector('pn-bloque-error')).toBeNull();
        expect(avisos.error).not.toHaveBeenCalled();
        expect(emitidos).toEqual([]);
      });

      it('dos relecturas cruzadas: solo cuenta la última', async () => {
        const primera = await proponer();
        const segunda = await otroPase();
        segunda.next({ ...ficha(), pagosVencidos: ['EXAMEN'] });
        primera.next({ ...ficha(), pagosVencidos: [] });
        expect(componente.ficha!.pagosVencidos).toEqual(['EXAMEN']);
        expect(emitidos).toEqual([{ alumnoId: 3, pagosVencidos: ['EXAMEN'] }]);
      });

      it('al cambiar de alumno, la respuesta del anterior no toca la ficha nueva; su fila sí se entera', async () => {
        const relectura = await proponer(true);
        profesor.ficha.and.returnValue(of({ ...ficha(), id: 6, pagosVencidos: ['MENSUALIDAD'] }));
        fixture.componentRef.setInput('alumnoId', 6);
        fixture.detectChanges();
        relectura.next({ ...ficha(), pagosVencidos: ['EXAMEN'] });
        expect(componente.ficha!.id).toBe(6);
        expect(componente.ficha!.pagosVencidos).toEqual(['MENSUALIDAD']);
        expect(emitidos).toEqual([{ alumnoId: 3, pagosVencidos: ['EXAMEN'] }]);
      });

      it('si entretanto se ha vuelto a cargar la ficha, manda la carga nueva', async () => {
        const relectura = await proponer();
        profesor.ficha.and.returnValue(of({ ...ficha(), pagosVencidos: ['MENSUALIDAD', 'EXAMEN'] }));
        componente.cargar();
        relectura.next({ ...ficha(), pagosVencidos: ['EXAMEN'] });
        expect(componente.ficha!.pagosVencidos).toEqual(['MENSUALIDAD', 'EXAMEN']);
      });

      it('al salir se cancela la relectura', async () => {
        const relectura = await proponer();
        expect(relectura.observed).toBeTrue();
        fixture.destroy();
        expect(relectura.observed).toBeFalse();
      });
    });

    it('sin apto no hay botón de pase y se explica por qué', () => {
      crear(ficha([deporte({ apto: false })]));
      expect(boton('Proponer pase')).toBeUndefined();
      expect(el().textContent).toContain('Marca «Apto para examen» para poder hacer un pase.');
    });
  });

  describe('salud (D7-3)', () => {
    it('bloque propio con la nota; no se pide al cargar, se pide al desplegar, se descarta al plegar y se pide de nuevo', () => {
      crear();
      expect(profesor.salud).not.toHaveBeenCalled();
      expect(texto('#ficha-titulo-salud')).toBe('Salud');
      expect(bloqueDe('Salud').textContent).toContain('Tu consulta queda registrada.');
      expect(texto('#ficha-boton-salud')).toBe('Ver salud');

      profesor.salud.and.returnValue(of(SALUD));
      const disparador = () => el().querySelector<HTMLButtonElement>('#ficha-boton-salud')!;
      disparador().click();
      fixture.detectChanges();
      expect(profesor.salud).toHaveBeenCalledOnceWith(3);
      expect(disparador().getAttribute('aria-expanded')).toBe('true');
      expect(texto('#ficha-panel-salud')).toContain('Asma leve');

      disparador().click();
      fixture.detectChanges();
      expect(componente.salud).toBeNull();
      disparador().click();
      expect(profesor.salud).toHaveBeenCalledTimes(2);
    });

    it('al salir se cancela la petición en curso', () => {
      crear();
      const respuesta = new Subject<SaludAlumno>();
      profesor.salud.and.returnValue(respuesta.asObservable());
      el().querySelector<HTMLButtonElement>('#ficha-boton-salud')!.click();
      expect(respuesta.observed).toBeTrue();
      fixture.destroy();
      expect(respuesta.observed).toBeFalse();
    });

    it('sin datos registrados lo dice', () => {
      crear();
      profesor.salud.and.returnValue(of({ ...SALUD, registrado: false, lesionEnfermedad: null, descripcion: null }));
      el().querySelector<HTMLButtonElement>('#ficha-boton-salud')!.click();
      fixture.detectChanges();
      expect(texto('#ficha-panel-salud')).toBe('Sin datos de salud registrados.');
    });
  });

  it('embebida: carga el alumno de la entrada, sin miga ni título propio, y recarga al cambiar de alumno', () => {
    crear();
    fixture.destroy();
    fixture = TestBed.createComponent(FichaProfesorPanelComponent);
    fixture.componentRef.setInput('embebida', true);
    fixture.componentRef.setInput('alumnoId', 5);
    fixture.detectChanges();
    expect(profesor.ficha).toHaveBeenCalledWith(5);
    expect(el().querySelector('a.ficha__migas')).toBeNull();
    expect(el().querySelector('h1')).toBeNull();
    expect(texto('.ficha__secundario--suelto')).toBe('9 años · Infantil lunes y miércoles');
    fixture.componentRef.setInput('alumnoId', 6);
    fixture.detectChanges();
    expect(profesor.ficha).toHaveBeenCalledWith(6);
  });

  it('Discapacidad es la primera fila: Sí, tipos y Otra; sin registro no oculta discapacidad', () => {
    crear();
    profesor.salud.and.returnValue(of({ ...SALUD, registrado: false, tieneDiscapacidad: true, discapacidadTipos: ['FISICA', 'OTRA'], discapacidadOtra: 'Detalle ficticio' }));
    componente.conmutarSalud(); fixture.detectChanges();
    const bloque = bloqueDe('Salud');
    expect(bloque.querySelector('dt')!.textContent).toBe('Discapacidad');
    expect(bloque.querySelector('dd')!.textContent).toContain('Sí');
    expect(Array.from(bloque.querySelectorAll('.pas')).map(p => p.textContent!.trim())).toEqual(['Física', 'Otra']);
    expect(bloque.textContent).toContain('Detalle ficticio');
    expect(bloque.textContent).not.toContain('Sin datos de salud registrados.');
    expect(bloque.textContent).not.toContain('Editar');
  });

  it('enseña el detalle de la discapacidad también sin el tipo Otra', () => {
    crear();
    profesor.salud.and.returnValue(of({ ...SALUD, registrado: true, tieneDiscapacidad: true, discapacidadTipos: ['INTELECTUAL'], discapacidadOtra: 'Detalle ficticio' }));
    componente.conmutarSalud(); fixture.detectChanges();
    expect(bloqueDe('Salud').textContent).toContain('Detalle ficticio');
  });

  it('lo que no consta se lee «Sin indicar», nunca «No»', () => {
    crear();
    profesor.salud.and.returnValue(of({ ...SALUD, tieneDiscapacidad: true, lesionEnfermedad: null, impideActividad: null }));
    componente.conmutarSalud(); fixture.detectChanges();
    const respuestas = Array.from(bloqueDe('Salud').querySelectorAll('dd')).map(d => d.textContent!.trim());
    expect(respuestas[1]).toBe('Sin indicar');
    expect(respuestas[2]).toBe('Sin indicar');
  });

  for (const valor of [false, null]) {
    it('lee discapacidad ' + valor + ' sin inventar un Sí', () => {
      crear(); profesor.salud.and.returnValue(of({ ...SALUD, tieneDiscapacidad: valor }));
      componente.conmutarSalud(); fixture.detectChanges();
      expect(bloqueDe('Salud').querySelector('dd')!.textContent!.trim()).toBe(valor === null ? 'Sin indicar' : 'No');
    });
  }

  describe('asistencia', () => {
    const celdas = () => Array.from(el().querySelectorAll('.ficha__dia'));

    it('bloque tras Contacto: «6 de 7 clases», una celda por día y el pie', () => {
      crear();
      asistencia.deAlumno.and.returnValue(of({
        presentes: 1, clases: 2,
        dias: [
          { fecha: '2026-10-05', horaInicio: '18:00', estado: 'PRESENTE' },
          { fecha: '2026-10-07', horaInicio: '18:00', estado: 'FALTA' },
          { fecha: '2026-10-12', horaInicio: '18:00', estado: 'SIN_LISTA' },
          { fecha: '2026-10-14', horaInicio: '18:00', estado: 'FALTA', motivo: 'MEDICA' },
          { fecha: '2026-10-19', horaInicio: '18:00', estado: 'FESTIVO' },
        ],
      }));
      componente.cargarAsistencia();
      fixture.detectChanges();
      expect(bloques()[0].querySelector('h2')?.textContent?.trim()).toBe('Contacto');
      expect(bloques()[1].querySelector('h2')?.textContent?.trim()).toBe('Asistencia');
      expect(texto('.ficha__cuenta')).toBe('1 de 2 clases');
      expect(celdas().length).toBe(5);
      expect(celdas()[0].textContent).toContain('lun 5');
      expect(celdas()[0].getAttribute('aria-label')).toBe('Lunes 5: asistió');
      expect(celdas()[0].querySelector('svg')).not.toBeNull();
      expect(celdas()[1].getAttribute('aria-label')).toBe('Miércoles 7: faltó');
      expect(celdas()[1].querySelector('svg')).toBeNull();
      expect(celdas()[1].querySelector('.ficha__dia-casilla')).not.toBeNull();
      expect(celdas()[2].textContent).toContain('Sin lista');
      expect(celdas()[2].querySelector('.ficha__dia-casilla')).toBeNull();
      expect(celdas()[1].querySelector('.ficha__dia-motivo')).toBeNull();
      expect(celdas()[3].getAttribute('aria-label')).toBe('Miércoles 14: faltó (médica)');
      expect(celdas()[3].querySelector('.ficha__dia-motivo')?.textContent?.trim()).toBe('M');
      expect(celdas()[4].getAttribute('aria-label')).toBe('Lunes 19: festivo');
      expect(celdas()[4].textContent).toContain('Festivo');
      expect(celdas()[4].querySelector('.ficha__dia-casilla')).toBeNull();
      expect(el().textContent).toContain('Casilla vacía: faltó; la letra es el motivo (I injustificada, M médica, F familiar, J otra justificada). Las clases sin lista y los festivos no cuentan.');
    });

    it('pide el grupo de origen y el mes actual; el selector vuelve a pedir', () => {
      crear();
      const mes = componente.meses[0];
      expect(asistencia.deAlumno).toHaveBeenCalledWith('profesor', 4, 3, mes.year, mes.month);
      const select = el().querySelector<HTMLSelectElement>('.ficha__mes select')!;
      select.value = componente.meses[1].valor;
      select.dispatchEvent(new Event('change'));
      expect(asistencia.deAlumno).toHaveBeenCalledWith('profesor', 4, 3, componente.meses[1].year, componente.meses[1].month);
    });

    it('con dos clases el mismo día, las celdas llevan la hora en el aria-label', () => {
      crear();
      asistencia.deAlumno.and.returnValue(of({
        presentes: 1, clases: 2,
        dias: [
          { fecha: '2026-10-05', horaInicio: '18:00', estado: 'PRESENTE' },
          { fecha: '2026-10-05', horaInicio: '19:00', estado: 'FALTA' },
        ],
      }));
      componente.cargarAsistencia();
      fixture.detectChanges();
      expect(celdas().map((c) => c.getAttribute('aria-label'))).toEqual(['Lunes 5, 18:00: asistió', 'Lunes 5, 19:00: faltó']);
    });

    it('sin clases: «Sin clases este mes.»', () => {
      crear();
      expect(texto('[aria-labelledby="ficha-asistencia"]')).toContain('Sin clases este mes.');
    });

    it('un 404 oculta el bloque', () => {
      crear();
      asistencia.deAlumno.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      componente.cargarAsistencia();
      fixture.detectChanges();
      expect(el().querySelector('[aria-labelledby="ficha-asistencia"]')).toBeNull();
    });

    it('sin grupo de origen no se muestra ni se pide', () => {
      crear(ficha(), {});
      expect(asistencia.deAlumno).not.toHaveBeenCalled();
      expect(el().querySelector('[aria-labelledby="ficha-asistencia"]')).toBeNull();
    });

    it('otro error: bloque de error con reintentar', () => {
      crear();
      asistencia.deAlumno.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      componente.cargarAsistencia();
      fixture.detectChanges();
      expect(el().querySelector('[aria-labelledby="ficha-asistencia"] pn-bloque-error')).not.toBeNull();
    });
  });

  describe('alumno que ya no está en el grupo (?ex=1)', () => {
    const exQuery = { grupo: '4', ex: '1' };
    afterEach(() => history.replaceState(null, ''));

    it('solo pide su asistencia: ni ficha ni salud; nombre como título y «Ya no está en este grupo»', () => {
      history.replaceState({ nombre: 'Ana Gil', grupoNombre: 'Infantil' }, '');
      crear(ficha(), exQuery);
      expect(profesor.ficha).not.toHaveBeenCalled();
      expect(profesor.salud).not.toHaveBeenCalled();
      expect(asistencia.deAlumno).toHaveBeenCalledWith('profesor', 4, 3, componente.meses[0].year, componente.meses[0].month);
      expect(texto('h1')).toBe('Ana Gil');
      expect(texto('.ficha__cabecera')).toContain('Ya no está en este grupo');
      expect(el().querySelector('.ficha__avatar')?.textContent?.trim()).toBe('AG');
      expect(texto('nav.ficha__migas a')).toBe('Infantil');
      expect(el().querySelector('nav.ficha__migas a')?.getAttribute('href')).toBe('/mis-grupos/4');
      expect(bloques().length).toBe(1);
      expect(el().querySelector('[aria-labelledby="ficha-asistencia"] select')).not.toBeNull();
      for (const sinVer of ['Contacto', 'Salud', 'Taekwondo']) {
        expect(bloqueDe(sinVer)).toBeUndefined();
      }
      expect(boton('Ver salud')).toBeUndefined();
      expect(el().textContent).not.toContain('Proponer pase');
    });

    it('muestra sus días y el selector de mes vuelve a pedir su asistencia', () => {
      history.replaceState({ nombre: 'Ana Gil' }, '');
      crear(ficha(), exQuery);
      asistencia.deAlumno.and.returnValue(of({ presentes: 1, clases: 2, dias: [
        { fecha: '2026-11-03', horaInicio: '17:00', estado: 'PRESENTE', motivo: null },
        { fecha: '2026-11-10', horaInicio: '17:00', estado: 'FALTA', motivo: 'INJUSTIFICADA' },
      ] } as AsistenciaDeAlumno));
      componente.cargarAsistencia();
      fixture.detectChanges();
      expect(texto('.ficha__cuenta')).toBe('1 de 2 clases');
      expect(el().querySelectorAll('.ficha__dia').length).toBe(2);
      componente.cambiarMesAsistencia(componente.meses[1].valor);
      expect(asistencia.deAlumno).toHaveBeenCalledWith('profesor', 4, 3, componente.meses[1].year, componente.meses[1].month);
    });

    it('sin nombre en el estado (enlace abierto aparte) lo busca en el resumen del grupo', () => {
      history.replaceState(null, '');
      crear(ficha(), exQuery);
      expect(asistencia.resumen).toHaveBeenCalledWith('profesor', 4, componente.meses[0].year, componente.meses[0].month);
      expect(texto('h1')).toBe('Alumno');
      expect(texto('nav.ficha__migas a')).toBe('Grupo');
    });

    it('un 404 de su asistencia no rompe la vista: título y mensaje, sin ocultar el bloque', () => {
      history.replaceState({ nombre: 'Ana Gil' }, '');
      crear(ficha(), exQuery);
      asistencia.deAlumno.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      componente.cargarAsistencia();
      fixture.detectChanges();
      expect(texto('h1')).toBe('Ana Gil');
      expect(texto('[aria-labelledby="ficha-asistencia"]')).toContain('No hay listas guardadas de este alumno en el grupo.');
      expect(el().querySelector('pn-bloque-error')).toBeNull();
    });

    it('arranca en el mes de ?mes= y busca el nombre en el resumen de ese mes', () => {
      history.replaceState(null, '');
      const pasado = new Date(new Date().getFullYear(), new Date().getMonth() - 2, 1);
      const valor = `${pasado.getFullYear()}-${String(pasado.getMonth() + 1).padStart(2, '0')}`;
      crear(ficha(), { ...exQuery, mes: valor }, ['ROLE_PROFESOR'],
        [{ alumnoId: 3, nombre: 'Ana', apellidos: 'Gil', presentes: 1, clases: 1, delGrupo: false }]);
      const mes = componente.meses[2];
      expect(componente.mesAsistencia).toBe(valor);
      expect(asistencia.deAlumno).toHaveBeenCalledWith('profesor', 4, 3, mes.year, mes.month);
      expect(asistencia.resumen).toHaveBeenCalledWith('profesor', 4, mes.year, mes.month);
      expect(texto('h1')).toBe('Ana Gil');
    });

    it('un ?mes= no válido o fuera de los doce meses cae en el mes actual', () => {
      crear(ficha(), { ...exQuery, mes: '1999-01' });
      expect(componente.mesAsistencia).toBe(componente.meses[0].valor);
      expect(asistencia.resumen).toHaveBeenCalledWith('profesor', 4, componente.meses[0].year, componente.meses[0].month);
    });

    it('si el resumen dice que sigue en el grupo (delGrupo true), redirige a su ficha sin ex y no muestra «Ya no está»', () => {
      history.replaceState(null, '');
      crear(ficha(), exQuery, ['ROLE_PROFESOR'], [{ alumnoId: 3, nombre: 'Ana', apellidos: 'Gil', presentes: 1, clases: 1, delGrupo: true }]);
      expect(navegar).toHaveBeenCalledWith(['/mis-grupos/alumnos', 3], { queryParams: { grupo: 4 }, replaceUrl: true });
      expect(componente.exAlumno).toBeFalse();
      expect(profesor.ficha).toHaveBeenCalledWith(3);
      fixture.detectChanges();
      expect(el().textContent).not.toContain('Ya no está en este grupo');
    });

    it('si el resumen no trae al alumno o falla, se queda la vista ex', () => {
      history.replaceState({ nombre: 'Ana Gil' }, '');
      crear(ficha(), exQuery);
      expect(componente.exAlumno).toBeTrue();
      expect(navegar).not.toHaveBeenCalled();
      expect(el().textContent).toContain('Ya no está en este grupo');
      expect(profesor.ficha).not.toHaveBeenCalled();
    });

    it('sin grupo de origen no es modo ex: pide la ficha como siempre', () => {
      crear(ficha(), { ex: '1' });
      expect(componente.exAlumno).toBeFalse();
      expect(profesor.ficha).toHaveBeenCalled();
    });
  });
});
