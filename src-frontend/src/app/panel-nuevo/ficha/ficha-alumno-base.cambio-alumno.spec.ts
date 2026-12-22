import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { NEVER, Subject, of } from 'rxjs';

import { proveerCatalogoTesting } from '../../features/catalogo/testing/catalogo-service.testing';
import { CATALOGO_TAEMOI } from '../../features/catalogo/testing/catalogo.fixtures';
import { DIALOGOS_FICHA } from './dialogos-ficha.port';
import { FichaAlumnoBase } from './ficha-alumno-base';

/** Lo que escribe cada servicio: ninguna de estas llamadas puede llevar a un alumno lo de otro. */
const ESCRITURAS_ENDPOINTS = [
  'actualizarAlumno', 'eliminarDocumentoAlumno', 'eliminarAlumnoDeConvocatoria', 'darDeBajaAlumno', 'eliminarAlumnos', 'crearConvocatoria',
  'agregarAlumnoAConvocatoriaMultiDeporte', 'pasarGradoPorRecompensa', 'pasarGradoConDerechoExamen',
];
const ESCRITURAS_ALUMNO = [
  'desactivarDeporteDeAlumno', 'activarDeporteDeAlumno', 'removerDeporteDeAlumno', 'agregarDeporteAAlumno', 'actualizarTipoTarifaDeporte',
  'actualizarCuantiaTarifaDeporte', 'actualizarRolFamiliarDeporte', 'actualizarGrupoFamiliarDeporte', 'actualizarTieneLicenciaDeporte',
  'actualizarNumeroLicenciaDeporte', 'actualizarFechaLicenciaDeporte', 'actualizarDatosCompetidor', 'actualizarGradoPorDeporte',
  'actualizarFechaGrado', 'actualizarFechaAltaDeporte', 'actualizarFechaBajaDeporte', 'actualizarFechaAltaInicialDeporte',
];
/** Lecturas secundarias de la ficha: fuera de estas pruebas, salvo para ver si se piden. */
const LECTURAS = [
  'cargarCatalogoGruposYTurnos', 'cargarDocumentosAlumno', 'obtenerProductosAlumno', 'cargarConvocatoriasDelAlumno',
  'cargarDeportesDelAlumno', 'cargarGruposYTurnos',
];

const FICHA = (id: number) => ({
  id, nombre: id === 7 ? 'Rubén' : 'Berta', apellidos: 'Prueba Ficticia', fechaNacimiento: '1990-01-01T12:00:00', observaciones: null,
  telefono: `60000000${id}`, telefono2: `61111111${id}`,
});

/** Los dos alumnos practican lo mismo, cada uno con sus propias inscripciones. */
const DEPORTES = (id: number): any[] => [
  { id: id * 10, deporte: 'TAEKWONDO', grado: 'AZUL', activo: true, principal: true, tipoTarifa: 'INFANTIL', cuantiaTarifa: 28, numeroLicencia: id * 100 },
  { id: id * 10 + 1, deporte: 'KICKBOXING', grado: 'BLANCO', activo: true, tipoTarifa: 'KICKBOXING', cuantiaTarifa: 30 },
  { id: id * 10 + 2, deporte: 'PILATES', grado: null, activo: false, tipoTarifa: 'PILATES', cuantiaTarifa: 30 },
];

describe('FichaAlumnoBase: pasar de un alumno a otro', () => {
  let ficha: FichaAlumnoBase;
  let endpoints: jasmine.SpyObj<any>;
  let alumnos: jasmine.SpyObj<any>;
  let router: jasmine.SpyObj<any>;
  /** Avisos dados, como `[icono, texto]`. */
  let avisos: [string, string][];
  /** Diálogos abiertos sin responder. */
  let abiertos: ((respuesta: object) => void)[];

  beforeEach(() => {
    avisos = [];
    abiertos = [];
    const dialogos = {
      fire: (o: any) => {
        if (o.showCancelButton) {
          return new Promise((responder) => abiertos.push(responder));
        }
        avisos.push([o.icon, o.text]);
        return Promise.resolve({ isConfirmed: true });
      },
      close: () => undefined,
      showValidationMessage: () => undefined,
      toastExito: (texto: string) => avisos.push(['success', texto]),
      toastError: (texto: string) => avisos.push(['error', texto]),
    };
    TestBed.configureTestingModule({
      providers: [proveerCatalogoTesting(CATALOGO_TAEMOI), { provide: DIALOGOS_FICHA, useValue: dialogos }],
    });
    endpoints = jasmine.createSpyObj('EndpointsService', [...ESCRITURAS_ENDPOINTS, 'obtenerAlumnoPorId', 'obtenerConvocatorias']);
    alumnos = jasmine.createSpyObj('AlumnoService', [...ESCRITURAS_ALUMNO, 'obtenerDeportesDelAlumno']);
    router = jasmine.createSpyObj('Router', ['navigate']);
    for (const espia of escrituras()) {
      espia.and.returnValue(of({}));
    }
    endpoints.obtenerAlumnoPorId.and.callFake((id: number) => of(FICHA(id)));
    alumnos.obtenerDeportesDelAlumno.and.callFake((id: number) => of(DEPORTES(id)));
    ficha = TestBed.runInInjectionContext(
      () => new FichaAlumnoBase(endpoints as any, alumnos as any, new FormBuilder(), router as any, {} as any, {} as any, {} as any)
    );
    for (const metodo of LECTURAS) {
      spyOn<any>(ficha, metodo);
    }
    irA(7);
  });

  function escrituras(): jasmine.Spy[] {
    return [...ESCRITURAS_ENDPOINTS.map((m) => endpoints[m]), ...ESCRITURAS_ALUMNO.map((m) => alumnos[m])];
  }

  /** Como el cambio de ruta: la ficha queda en nulo hasta que llega la pedida, y con ella sus deportes. */
  function irA(id: number): void {
    ficha.alumnosIds = [7, 8];
    (ficha as any).alumnosIds$ = of([7, 8]);
    (ficha as any).procesarParametroRuta(id);
    if (ficha.alumno) {
      expect(ficha.alumno.id).toBe(id);
      ficha.deportesDelAlumno = DEPORTES(id);
    }
  }

  function nadaEnviado(): void {
    for (const espia of escrituras()) {
      expect(espia).not.toHaveBeenCalled();
    }
  }

  const evento = (value: unknown) => ({ target: { value, checked: value } });

  describe('lo que se estaba editando sin guardar', () => {
    /** Un cambio sin guardar en cada caja del deporte. */
    function escribirEnTodo(): void {
      ficha.onTipoTarifaModelChange('TAEKWONDO', 'ADULTO');
      ficha.onCuantiaTarifaModelChange('TAEKWONDO', 31);
      ficha.onNumeroLicenciaChange('TAEKWONDO', evento('4321'));
      ficha.onPesoChange('TAEKWONDO', evento('55'));
      ficha.onFechaGradoChange('TAEKWONDO', evento('2026-01-15'));
      ficha.onFechaAltaChange('TAEKWONDO', evento('2025-10-01'));
    }

    function aplicarTodo(): void {
      ficha.applyTarifaChanges('TAEKWONDO');
      ficha.applyLicenciaChanges('TAEKWONDO');
      ficha.applyCompetidorChanges('TAEKWONDO');
      ficha.applyGradoChanges('TAEKWONDO');
      ficha.applyEstadisticasChanges('TAEKWONDO');
    }

    it('con el mismo deporte, la tarifa, la licencia y lo demás del anterior no pasan al nuevo', () => {
      escribirEnTodo();
      irA(8);
      expect(ficha.getDisplayedTipoTarifa('TAEKWONDO')).toBe('INFANTIL');
      expect(ficha.getDisplayedCuantiaTarifa('TAEKWONDO')).toBe(28);
      expect(ficha.getDisplayedNumeroLicencia('TAEKWONDO')).toBe(800);
      aplicarTodo();
      nadaEnviado();
    });

    it('lo que se escribe después para el nuevo se guarda en él, y solo eso', () => {
      escribirEnTodo();
      irA(8);
      ficha.onCuantiaTarifaModelChange('TAEKWONDO', 25);
      aplicarTodo();
      expect(alumnos.actualizarCuantiaTarifaDeporte).toHaveBeenCalledOnceWith(8, 'TAEKWONDO', 25);
      expect(alumnos.actualizarTipoTarifaDeporte).not.toHaveBeenCalled();
      expect(alumnos.actualizarNumeroLicenciaDeporte).not.toHaveBeenCalled();
    });

    for (const [caso, releer] of [
      ['al recargarlo', () => ficha.cargarAlumno(7)],
      ['pasando por la ficha en nulo', () => irA(7)],
    ] as const) {
      it(`releer al MISMO alumno ${caso} lo conserva`, () => {
        escribirEnTodo();
        releer();
        aplicarTodo();
        expect(alumnos.actualizarTipoTarifaDeporte).toHaveBeenCalledOnceWith(7, 'TAEKWONDO', 'ADULTO');
        expect(alumnos.actualizarCuantiaTarifaDeporte).toHaveBeenCalledOnceWith(7, 'TAEKWONDO', 31);
        expect(alumnos.actualizarNumeroLicenciaDeporte).toHaveBeenCalledOnceWith(7, 'TAEKWONDO', 4321);
        expect(alumnos.actualizarDatosCompetidor).toHaveBeenCalledOnceWith(7, 'TAEKWONDO', jasmine.objectContaining({ peso: 55 }));
        expect(alumnos.actualizarFechaGrado).toHaveBeenCalledOnceWith(7, 'TAEKWONDO', '2026-01-15');
        expect(alumnos.actualizarFechaAltaDeporte).toHaveBeenCalledOnceWith(7, 'TAEKWONDO', '2025-10-01');
      });
    }

    it('el formulario y los diálogos con campos del anterior se cierran y quedan vacíos', () => {
      ficha.mostrarFormulario = true;
      ficha.mostrarModalConvocatorias = true;
      ficha.mostrarModalEliminarConvocatorias = true;
      ficha.deporteParaConvocatoria = 'TAEKWONDO';
      ficha.abrirModalActualizarGrado('TAEKWONDO');
      ficha.mostrarModalAgregarDeporte = true;
      ficha.nuevoDeporte = 'DEFENSA_PERSONAL_FEMENINA';
      ficha.fechaAltaDeporte = '2026-12-01';
      irA(8);
      expect([
        ficha.mostrarFormulario, ficha.mostrarModalConvocatorias, ficha.mostrarModalEliminarConvocatorias,
        ficha.mostrarModalActualizarGrado, ficha.mostrarModalAgregarDeporte,
      ]).toEqual([false, false, false, false, false]);
      expect(ficha.deporteParaConvocatoria).toBe('');
      ficha.agregarDeporte();
      nadaEnviado();
    });

    it('«Actualizar grado» aceptado después de pasar a otro no se envía y avisa', () => {
      ficha.abrirModalActualizarGrado('TAEKWONDO');
      irA(8);
      // Lo que hace el diálogo del panel al aceptar.
      ficha.nuevoGradoActualizar = 'ROJO';
      ficha.fechaGradoActualizar = '2026-12-01';
      ficha.actualizarGradoDeporte();
      nadaEnviado();
      expect(avisos).toEqual([['error', 'No se pudo actualizar el grado o la fecha']]);
    });

    it('«Actualizar grado» enviado antes de pasar a otro avisa con su deporte y no toca al nuevo', () => {
      const guardado = new Subject<object>();
      alumnos.actualizarGradoPorDeporte.and.returnValue(guardado);
      ficha.abrirModalActualizarGrado('TAEKWONDO');
      ficha.nuevoGradoActualizar = 'ROJO';
      ficha.actualizarGradoDeporte();
      irA(8);
      ficha.abrirModalActualizarGrado('KICKBOXING');
      (ficha.cargarDeportesDelAlumno as jasmine.Spy).calls.reset();
      guardado.complete();
      expect(alumnos.actualizarGradoPorDeporte).toHaveBeenCalledOnceWith(7, 'TAEKWONDO', 'ROJO');
      expect(avisos.length).toBe(1);
      expect(avisos[0][1]).toContain('para Taekwondo han sido actualizados');
      expect(ficha.deporteParaActualizarGrado).toBe('KICKBOXING');
      expect(ficha.cargarDeportesDelAlumno).not.toHaveBeenCalled();
    });
  });

  describe('acciones con confirmación', () => {
    const SI = { isConfirmed: true };
    const NEGAR = { isDenied: true };
    const elegir = (value: string) => ({ isConfirmed: true, value });

    /** Un alumno de baja en los deportes indicados. */
    const deBaja = (...deportes: string[]) => () =>
      (ficha.deportesDelAlumno = DEPORTES(7).filter((d) => deportes.includes(d.deporte)).map((d) => ({ ...d, activo: false })));

    const enConvocatoria = (alumnoDeporte: number, rojoBordado: boolean) => [
      60, { alumno: { id: 7 }, convocatoria: { id: 60 }, alumnoDeporte: { id: alumnoDeporte } }, false, rojoBordado,
    ];

    interface Caso {
      accion: string;
      preparar?: () => void;
      abrir: () => void;
      /** Cada diálogo que sale: lo que se responde y el error si al responder ya se ve otro alumno. */
      pasos: [respuesta: object, error: string][];
      envia: () => jasmine.Spy;
      con: unknown[][];
    }

    const NO_DOCUMENTO = 'No se pudo eliminar el documento.';
    const NO_QUITAR = 'No se pudo eliminar al alumno de la convocatoria.';
    const NO_ELIMINAR = 'No se pudo eliminar al alumno';
    const NO_ELIMINAR_DEPORTE = 'No se pudo eliminar el deporte';
    const NO_DESACTIVAR = 'No se pudo desactivar el deporte';
    const NO_ACTIVAR = 'No se pudo activar el deporte';
    const NO_AGREGAR = 'No se pudo agregar a la convocatoria';
    const NO_CREAR = 'No se pudo crear la convocatoria';
    const NO_RECOMPENSA = 'No se pudo pasar de grado por recompensa';
    const NO_DERECHO = 'No se pudo añadir el derecho de examen';

    const CASOS: Caso[] = [
      {
        accion: 'eliminar un documento', abrir: () => ficha.eliminarDocumento(900), pasos: [[SI, NO_DOCUMENTO]],
        envia: () => endpoints.eliminarDocumentoAlumno, con: [[7, 900]],
      },
      {
        accion: 'quitar de una convocatoria', pasos: [[SI, NO_QUITAR]],
        abrir: () => ficha.eliminarDeConvocatoriaSeleccionada({ id: 60, deporte: 'TAEKWONDO', fechaConvocatoria: '2027-01-15' }),
        envia: () => endpoints.eliminarAlumnoDeConvocatoria, con: [[7, 60]],
      },
      {
        accion: 'desactivar un deporte', abrir: () => ficha.desactivarDeporte('KICKBOXING'), pasos: [[SI, NO_DESACTIVAR]],
        envia: () => alumnos.desactivarDeporteDeAlumno, con: [[7, 'KICKBOXING']],
      },
      {
        accion: 'activar un deporte', abrir: () => ficha.activarDeporte('PILATES'), pasos: [[SI, NO_ACTIVAR]],
        envia: () => alumnos.activarDeporteDeAlumno, con: [[7, 'PILATES']],
      },
      {
        accion: 'quitar un deporte activo: desactivar', abrir: () => ficha.removerDeporte('KICKBOXING'), pasos: [[SI, NO_DESACTIVAR]],
        envia: () => alumnos.desactivarDeporteDeAlumno, con: [[7, 'KICKBOXING']],
      },
      {
        accion: 'quitar un deporte activo: eliminar', abrir: () => ficha.removerDeporte('KICKBOXING'), pasos: [[NEGAR, NO_ELIMINAR_DEPORTE]],
        envia: () => alumnos.removerDeporteDeAlumno, con: [[7, 'KICKBOXING']],
      },
      {
        accion: 'quitar un deporte inactivo', abrir: () => ficha.removerDeporte('PILATES'), pasos: [[SI, NO_ELIMINAR_DEPORTE]],
        envia: () => alumnos.removerDeporteDeAlumno, con: [[7, 'PILATES']],
      },
      {
        accion: 'dar de baja', abrir: () => ficha.eliminarODarDeBajaAlumno(), pasos: [[SI, 'No se pudo dar de baja al alumno']],
        envia: () => endpoints.darDeBajaAlumno, con: [[7]],
      },
      {
        accion: 'eliminar al alumno', abrir: () => ficha.eliminarODarDeBajaAlumno(), pasos: [[NEGAR, NO_ELIMINAR], [SI, NO_ELIMINAR]],
        envia: () => endpoints.eliminarAlumnos, con: [[7]],
      },
      {
        accion: 'eliminar a un alumno de baja', preparar: deBaja('PILATES'), abrir: () => ficha.eliminarODarDeBajaAlumno(),
        pasos: [[NEGAR, NO_ELIMINAR], [SI, NO_ELIMINAR]], envia: () => endpoints.eliminarAlumnos, con: [[7]],
      },
      {
        accion: 'dar de alta con un solo deporte', preparar: deBaja('PILATES'), abrir: () => ficha.eliminarODarDeBajaAlumno(),
        pasos: [[SI, NO_ACTIVAR]], envia: () => alumnos.activarDeporteDeAlumno, con: [[7, 'PILATES']],
      },
      {
        accion: 'dar de alta eligiendo el deporte', preparar: deBaja('KICKBOXING', 'PILATES'),
        abrir: () => ficha.eliminarODarDeBajaAlumno(), pasos: [[SI, NO_ACTIVAR], [elegir('PILATES'), NO_ACTIVAR]],
        envia: () => alumnos.activarDeporteDeAlumno, con: [[7, 'PILATES']],
      },
      {
        accion: 'dar de alta en todos', preparar: deBaja('KICKBOXING', 'PILATES'), abrir: () => ficha.eliminarODarDeBajaAlumno(),
        pasos: [[SI, NO_ACTIVAR], [elegir('TODOS'), NO_ACTIVAR]],
        envia: () => alumnos.activarDeporteDeAlumno, con: [[7, 'KICKBOXING'], [7, 'PILATES']],
      },
      {
        accion: 'agregar a una convocatoria', abrir: () => ficha.abrirModalConvocatoriasPorDeporte('KICKBOXING'),
        pasos: [[elegir('60'), NO_AGREGAR]],
        envia: () => endpoints.agregarAlumnoAConvocatoriaMultiDeporte, con: [enConvocatoria(71, false)],
      },
      {
        accion: 'agregar a una convocatoria eligiendo el cinturón', abrir: () => ficha.abrirModalConvocatoriasPorDeporte('TAEKWONDO'),
        pasos: [[elegir('60'), NO_AGREGAR], [elegir('bordado'), NO_AGREGAR]],
        envia: () => endpoints.agregarAlumnoAConvocatoriaMultiDeporte, con: [enConvocatoria(70, true)],
      },
      {
        accion: 'crear una convocatoria y agregarlo', abrir: () => ficha.abrirModalConvocatoriasPorDeporte('KICKBOXING'),
        pasos: [[NEGAR, NO_CREAR], [elegir('2027-01-15'), NO_CREAR]],
        envia: () => endpoints.agregarAlumnoAConvocatoriaMultiDeporte, con: [enConvocatoria(71, false)],
      },
      {
        accion: 'pasar por recompensa', abrir: () => ficha.pasarGradoPorRecompensa('KICKBOXING'), pasos: [[SI, NO_RECOMPENSA]],
        envia: () => endpoints.pasarGradoPorRecompensa, con: [[7, 'KICKBOXING', false]],
      },
      {
        accion: 'pasar por recompensa eligiendo el cinturón', abrir: () => ficha.pasarGradoPorRecompensa('TAEKWONDO'),
        pasos: [[elegir('bordado'), NO_RECOMPENSA]], envia: () => endpoints.pasarGradoPorRecompensa, con: [[7, 'TAEKWONDO', true]],
      },
      {
        accion: 'añadir derecho de examen', abrir: () => ficha.pasarGradoConDerechoExamen('KICKBOXING'), pasos: [[SI, NO_DERECHO]],
        envia: () => endpoints.pasarGradoConDerechoExamen, con: [[7, 'KICKBOXING', false]],
      },
      {
        accion: 'añadir derecho de examen eligiendo el cinturón', abrir: () => ficha.pasarGradoConDerechoExamen('TAEKWONDO'),
        pasos: [[elegir('bordado'), NO_DERECHO]], envia: () => endpoints.pasarGradoConDerechoExamen, con: [[7, 'TAEKWONDO', true]],
      },
    ];

    beforeEach(() => {
      endpoints.obtenerConvocatorias.and.callFake((deporte: string) => of([{ id: 60, deporte, fechaConvocatoria: '2027-01-15' }]));
      endpoints.crearConvocatoria.and.callFake((nueva: object) => of({ id: 60, ...nueva }));
    });

    /** Responde al diálogo abierto (tiene que haber uno solo) y deja correr lo que cuelga de él. */
    async function responder(respuesta: object): Promise<void> {
      expect(abiertos.length).withContext('un diálogo abierto').toBe(1);
      abiertos.shift()!({ isConfirmed: false, isDenied: false, ...respuesta });
      for (let i = 0; i < 10; i++) {
        await Promise.resolve();
      }
    }

    function abrir(caso: Caso): void {
      caso.preparar?.();
      caso.abrir();
    }

    function lecturasACero(): void {
      for (const metodo of LECTURAS) {
        ((ficha as any)[metodo] as jasmine.Spy).calls.reset();
      }
      endpoints.obtenerAlumnoPorId.calls.reset();
    }

    function nadaReleido(): void {
      for (const metodo of LECTURAS) {
        expect((ficha as any)[metodo]).not.toHaveBeenCalled();
      }
      expect(endpoints.obtenerAlumnoPorId).not.toHaveBeenCalled();
    }

    for (const caso of CASOS) {
      it(`${caso.accion}: sin cambiar de alumno se envía para él`, async () => {
        abrir(caso);
        for (const [respuesta] of caso.pasos) {
          await responder(respuesta);
        }
        expect(caso.envia().calls.allArgs()).toEqual(caso.con);
        expect(avisos.filter(([icono]) => icono === 'error')).toEqual([]);
      });

      caso.pasos.forEach(([respuesta, error], paso) => {
        it(`${caso.accion}: al aceptar el diálogo ${paso + 1} con otro alumno en pantalla no envía nada y avisa`, async () => {
          abrir(caso);
          for (const [previa] of caso.pasos.slice(0, paso)) {
            await responder(previa);
          }
          irA(8);
          lecturasACero();
          await responder(respuesta);
          nadaEnviado();
          nadaReleido();
          expect(abiertos).withContext('no sigue preguntando').toEqual([]);
          expect(avisos).toEqual([['error', error]]);
        });
      });

      it(`${caso.accion}: si acaba bien con otro alumno ya en pantalla, solo avisa`, async () => {
        const respuesta$ = new Subject<object>();
        caso.envia().and.returnValue(respuesta$);
        abrir(caso);
        for (const [respuesta] of caso.pasos) {
          await responder(respuesta);
        }
        irA(8);
        ficha.deporteActivo = 'KICKBOXING';
        lecturasACero();
        respuesta$.next({});
        respuesta$.complete();
        await Promise.resolve();
        expect(avisos.map(([icono]) => icono)).toEqual(['success']);
        nadaReleido();
        expect(ficha.alumno.id).toBe(8);
        expect(ficha.deporteActivo).toBe('KICKBOXING');
        expect(router.navigate).not.toHaveBeenCalled();
      });
    }

    it('mientras carga el otro (la ficha en nulo) tampoco se envía', async () => {
      endpoints.obtenerAlumnoPorId.and.returnValue(NEVER);
      ficha.pasarGradoConDerechoExamen('KICKBOXING');
      irA(8);
      expect(ficha.alumno).toBeNull();
      await responder(SI);
      nadaEnviado();
      expect(avisos).toEqual([['error', NO_DERECHO]]);
    });

    it('cancelar con otro alumno en pantalla no avisa de nada', async () => {
      ficha.eliminarODarDeBajaAlumno();
      irA(8);
      await responder({});
      nadaEnviado();
      expect(avisos).toEqual([]);
    });

    it('ir a otro y volver: va al alumno del diálogo con su inscripción, no con la del otro', async () => {
      ficha.abrirModalConvocatoriasPorDeporte('KICKBOXING');
      irA(8);
      irA(7);
      // Los deportes del otro, que aún no se han releído.
      ficha.deportesDelAlumno = DEPORTES(8);
      await responder(elegir('60'));
      expect(endpoints.agregarAlumnoAConvocatoriaMultiDeporte.calls.allArgs()).toEqual([enConvocatoria(71, false)]);
    });

    it('las convocatorias que llegan con otro alumno en pantalla no abren el diálogo', () => {
      const lista = new Subject<object[]>();
      endpoints.obtenerConvocatorias.and.returnValue(lista);
      ficha.abrirModalConvocatoriasPorDeporte('KICKBOXING');
      irA(8);
      lista.next([]);
      expect(abiertos).toEqual([]);
      expect(avisos).toEqual([]);
    });

    it('si se pasa a otro mientras se crea la convocatoria, no se agrega a nadie y avisa', async () => {
      const creada = new Subject<object>();
      endpoints.crearConvocatoria.and.returnValue(creada);
      ficha.abrirModalConvocatoriasPorDeporte('KICKBOXING');
      await responder(NEGAR);
      await responder(elegir('2027-01-15'));
      irA(8);
      creada.next({ id: 60, deporte: 'KICKBOXING' });
      expect(endpoints.agregarAlumnoAConvocatoriaMultiDeporte).not.toHaveBeenCalled();
      expect(avisos).toEqual([['error', NO_AGREGAR]]);
    });

    it('WhatsApp: elegir el teléfono del anterior con otro en pantalla no abre el mensaje', async () => {
      ficha.abrirWhatsApp();
      irA(8);
      await responder(SI);
      expect(ficha.mostrarModalWhatsapp).toBeFalse();
      expect(avisos).toEqual([['error', 'No se pudo seleccionar teléfono']]);
      ficha.abrirWhatsApp();
      await responder(NEGAR);
      expect(ficha.whatsappTelefonoSeleccionado).toBe('611111118');
      expect(ficha.whatsappMensaje).toContain('Berta');
    });
  });
});
