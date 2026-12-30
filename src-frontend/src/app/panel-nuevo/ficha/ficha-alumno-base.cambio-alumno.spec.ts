import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';

import { proveerCatalogoTesting } from '../../features/catalogo/testing/catalogo-service.testing';
import { CATALOGO_TAEMOI } from '../../features/catalogo/testing/catalogo.fixtures';
import { DIALOGOS_FICHA } from './dialogos-ficha.port';
import { FichaAlumnoBase } from './ficha-alumno-base';

/** Lo que escribe cada servicio: ninguna de estas llamadas puede llevar a un alumno lo de otro. */
const ESCRITURAS_ENDPOINTS = [
  'actualizarAlumno', 'eliminarDocumentoAlumno', 'eliminarAlumnoDeConvocatoria', 'darDeBajaAlumno', 'eliminarAlumnos', 'crearConvocatoria',
  'agregarAlumnoAConvocatoriaMultiDeporte', 'pasarGradoPorRecompensa', 'pasarGradoConDerechoExamen',
  'reservarPlazaPorDeporte', 'actualizarProductoAlumno', 'asignarAlumnoAGrupo', 'removerAlumnoDeGrupo', 'asignarAlumnoATurno',
  'removerAlumnoDeTurno', 'agregarAlumnoAConvocatoria',
];
const ESCRITURAS_ALUMNO = [
  'desactivarDeporteDeAlumno', 'activarDeporteDeAlumno', 'removerDeporteDeAlumno', 'agregarDeporteAAlumno', 'actualizarTipoTarifaDeporte',
  'actualizarCuantiaTarifaDeporte', 'actualizarRolFamiliarDeporte', 'actualizarGrupoFamiliarDeporte', 'actualizarTieneLicenciaDeporte',
  'actualizarNumeroLicenciaDeporte', 'actualizarFechaLicenciaDeporte', 'actualizarDatosCompetidor', 'actualizarGradoPorDeporte',
  'actualizarFechaGrado', 'actualizarFechaAltaDeporte', 'actualizarFechaBajaDeporte', 'actualizarFechaAltaInicialDeporte',
  'establecerDeportePrincipal', 'actualizarAptoParaExamen', 'actualizarCompetidorDeporte', 'actualizarPesoDeporte', 'actualizarFechaPesoDeporte',
];
/** Lo que lee cada servicio para las listas de la ficha. */
const LECTURAS_ENDPOINTS = [
  'obtenerDocumentosDeAlumno', 'obtenerProductosDelAlumno', 'obtenerConvocatoriasDeAlumno', 'obtenerGruposDelAlumnoObservable',
  'obtenerTurnosDelAlumnoObservable',
];
/** Lecturas secundarias de la ficha: solo se mira si se piden, salvo en los grupos con «lecturas de verdad». */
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
      providers: [provideHttpClient(), provideHttpClientTesting(), proveerCatalogoTesting(CATALOGO_TAEMOI), { provide: DIALOGOS_FICHA, useValue: dialogos }],
    });
    endpoints = jasmine.createSpyObj('EndpointsService', [
      ...ESCRITURAS_ENDPOINTS, ...LECTURAS_ENDPOINTS, 'obtenerAlumnoPorId', 'obtenerConvocatorias', 'obtenerIdsAlumnos',
      'obtenerResumenGrupos', 'obtenerTurnosDTO',
    ]);
    alumnos = jasmine.createSpyObj('AlumnoService', [...ESCRITURAS_ALUMNO, 'obtenerDeportesDelAlumno']);
    router = jasmine.createSpyObj('Router', ['navigate']);
    for (const espia of escrituras()) {
      espia.and.returnValue(of({}));
    }
    endpoints.obtenerAlumnoPorId.and.callFake((id: number) => of(FICHA(id)));
    alumnos.obtenerDeportesDelAlumno.and.callFake((id: number) => of(DEPORTES(id)));
    ficha = nuevaFicha();
    for (const metodo of LECTURAS) {
      spyOn<any>(ficha, metodo);
    }
    irA(7);
  });

  function nuevaFicha(): FichaAlumnoBase {
    return TestBed.runInInjectionContext(
      () => new FichaAlumnoBase(endpoints as any, alumnos as any, new FormBuilder(), router as any, {} as any, {} as any, {} as any)
    );
  }

  function escrituras(): jasmine.Spy[] {
    return [...ESCRITURAS_ENDPOINTS.map((m) => endpoints[m]), ...ESCRITURAS_ALUMNO.map((m) => alumnos[m])];
  }

  /** Como el cambio de ruta: la ficha queda en nulo hasta que llega la pedida, y con ella sus deportes. */
  function irA(id: number): void {
    abrirRuta(id);
    if (ficha.alumno) {
      expect(ficha.alumno.id).toBe(id);
      ficha.deportesDelAlumno = DEPORTES(id);
    }
  }

  function abrirRuta(id: number): void {
    ficha.alumnosIds = [7, 8];
    (ficha as any).alumnosIds$ = of([7, 8]);
    (ficha as any).procesarParametroRuta(id);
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

    it('el mensaje de WhatsApp del anterior se cierra y no queda nada de él', () => {
      (ficha as any).abrirModalWhatsapp('600000007');
      ficha.toggleWhatsappDocumento(7000, { target: { checked: true } } as any);
      ficha.cargarAlumno(7);
      expect(ficha.mostrarModalWhatsapp).withContext('releer al mismo no lo cierra').toBeTrue();
      irA(8);
      expect(ficha.mostrarModalWhatsapp).toBeFalse();
      expect(ficha.whatsappTelefonoSeleccionado).toBeNull();
      expect(ficha.whatsappMensaje).toBe('');
      expect(ficha.whatsappDocumentosSeleccionados.size).toBe(0);
    });

    it('las observaciones escritas para el anterior no quedan en el nuevo', () => {
      ficha.observacionesDraft = 'Nota ficticia del 7';
      irA(8);
      expect(ficha.observacionesDraft).toBe('');
      expect(ficha.hasObservacionesChanges()).toBeFalse();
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
    const NO_RESERVA = 'No se pudo crear la reserva.';
    const RECOMPENSA: any = { id: 500, concepto: 'Recompensa de grado', pagado: false, fechaPago: '2026-12-01' };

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
      {
        accion: 'reservar plaza en un deporte', abrir: () => ficha.reservarPlaza(7),
        pasos: [[elegir('KICKBOXING'), NO_RESERVA], [SI, NO_RESERVA], [SI, NO_RESERVA]],
        envia: () => endpoints.reservarPlazaPorDeporte, con: [[7, 'KICKBOXING', true]],
      },
      {
        accion: 'reservar plaza en todos', abrir: () => ficha.reservarPlaza(7),
        pasos: [[elegir('TODOS'), NO_RESERVA], [SI, NO_RESERVA], [NEGAR, NO_RESERVA]],
        envia: () => endpoints.reservarPlazaPorDeporte, con: [[7, 'TAEKWONDO', false], [7, 'KICKBOXING', false]],
      },
      {
        accion: 'marcar un cargo como pagado', abrir: () => ficha.pagarProducto(RECOMPENSA), pasos: [[SI, 'No se pudo marcar como pagado']],
        envia: () => endpoints.actualizarProductoAlumno, con: [[500, { ...RECOMPENSA, pagado: true }]],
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

    it('reservar plaza y marcar como pagado, sin cambiar de alumno, releen lo suyo', async () => {
      ficha.deportesDelAlumno = DEPORTES(7).slice(0, 1);
      ficha.reservarPlaza(7);
      lecturasACero();
      await responder(SI);
      await responder(SI);
      expect(ficha.obtenerProductosAlumno).toHaveBeenCalledOnceWith(7);
      endpoints.actualizarProductoAlumno.and.callFake((_id: number, producto: object) => of(producto));
      ficha.pagarProducto(RECOMPENSA);
      await responder(SI);
      expect(ficha.cargarDeportesDelAlumno).toHaveBeenCalledOnceWith(7, true);
    });

    describe('reserva que ya existe (409)', () => {
      const YA_EXISTE = { status: 409 };
      let respuesta$: Subject<object>;

      beforeEach(async () => {
        respuesta$ = new Subject<object>();
        endpoints.reservarPlazaPorDeporte.and.returnValue(respuesta$);
        ficha.deportesDelAlumno = DEPORTES(7).slice(0, 1);
        ficha.reservarPlaza(7);
        await responder(SI);
        await responder(SI);
      });

      it('sin cambiar de alumno pregunta, la fuerza y relee', async () => {
        respuesta$.error(YA_EXISTE);
        endpoints.reservarPlazaPorDeporte.and.returnValue(of({}));
        lecturasACero();
        await responder(SI);
        expect(endpoints.reservarPlazaPorDeporte.calls.mostRecent().args).toEqual([7, 'TAEKWONDO', true, true]);
        expect(ficha.obtenerProductosAlumno).toHaveBeenCalledOnceWith(7);
      });

      it('si llega con otro en pantalla no pregunta: avisa', () => {
        irA(8);
        respuesta$.error(YA_EXISTE);
        expect(abiertos).toEqual([]);
        expect(avisos).toEqual([['error', NO_RESERVA]]);
      });

      it('aceptar después de pasar a otro no la fuerza', async () => {
        respuesta$.error(YA_EXISTE);
        irA(8);
        await responder(SI);
        expect(endpoints.reservarPlazaPorDeporte).toHaveBeenCalledTimes(1);
        expect(avisos).toEqual([['error', NO_RESERVA]]);
      });

      it('forzada y acabada con otro en pantalla: solo el aviso', async () => {
        respuesta$.error(YA_EXISTE);
        const forzada = new Subject<object>();
        endpoints.reservarPlazaPorDeporte.and.returnValue(forzada);
        await responder(SI);
        irA(8);
        lecturasACero();
        forzada.next({});
        nadaReleido();
        expect(avisos.map(([icono]) => icono)).toEqual(['success']);
      });
    });

    it('las convocatorias que fallan con otro alumno en pantalla no avisan', () => {
      const lista = new Subject<object[]>();
      endpoints.obtenerConvocatorias.and.returnValue(lista);
      ficha.abrirModalConvocatoriasPorDeporte('KICKBOXING');
      irA(8);
      lista.error({ status: 500 });
      expect(avisos).toEqual([]);
    });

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

  describe('con las lecturas de verdad', () => {
    /** Lo que contesta la API a cada lectura de las listas; en cada una, un identificador que dice de quién es. */
    const DATOS: Record<string, (id: number) => any[]> = {
      obtenerDocumentosDeAlumno: (id) => [{ id: id * 1000 }],
      obtenerProductosDelAlumno: (id) => [5, 4, 3, 2, 1].map((n) => ({ id: id * 1000 + n, concepto: 'Mensualidad', pagado: false })),
      obtenerConvocatoriasDeAlumno: (id) => [{ id: id * 1000, deporte: 'TAEKWONDO', fechaConvocatoria: '2099-01-15' }],
      obtenerGruposDelAlumnoObservable: (id) => [{ id: id * 1000, deporte: 'TAEKWONDO' }],
      obtenerTurnosDelAlumnoObservable: (id) => [{ id: id * 1000, grupoId: id * 1000 }],
      obtenerDeportesDelAlumno: DEPORTES,
    };
    const lectura = (nombre: string): jasmine.Spy => endpoints[nombre] ?? alumnos[nombre];

    beforeEach(() => {
      endpoints.obtenerResumenGrupos.and.returnValue(of([]));
      endpoints.obtenerTurnosDTO.and.returnValue(of([]));
      lecturasSegun((nombre, id) => of(DATOS[nombre](id)));
      deVerdad();
      abrirRuta(7);
      expect(listas()).toEqual(DE(7));
    });

    function deVerdad(): void {
      for (const metodo of LECTURAS) {
        const espia = (ficha as any)[metodo];
        if (jasmine.isSpy(espia)) {
          espia.and.callThrough();
        }
      }
    }

    function lecturasSegun(respuesta: (nombre: string, id: number) => Observable<any>): void {
      for (const nombre of Object.keys(DATOS)) {
        lectura(nombre).and.callFake((id: number) => respuesta(nombre, id));
      }
    }

    /** Todo lo que la ficha enseña de las listas del alumno. */
    function listas(): object {
      const ids = (lista: any[]) => lista.map((x) => x.id);
      return {
        documentos: ids(ficha.documentosAlumno),
        productos: ids(ficha.productosAlumno),
        enPagina: ids(ficha.productosPaginados),
        pagina: [ficha.paginaActualProductos, ficha.totalPaginasProductos],
        convocatorias: ids(ficha.convocatoriasDelAlumno),
        proxima: ficha.getProximaConvocatoriaPorDeporte('TAEKWONDO')?.id ?? null,
        proximas: ficha.getCantidadConvocatoriasProximasPorDeporte('TAEKWONDO'),
        deportes: ids(ficha.deportesDelAlumno),
        activo: ficha.deporteActivo,
        disponibles: ficha.deportesDisponibles,
        grupos: ids(ficha.gruposDelAlumno),
        turnos: ids(ficha.turnosDelAlumno),
      };
    }

    const DE = (id: number) => ({
      documentos: [id * 1000],
      productos: [1, 2, 3, 4, 5].map((n) => id * 1000 + n),
      enPagina: [1, 2, 3, 4].map((n) => id * 1000 + n),
      pagina: [1, 2],
      convocatorias: [id * 1000],
      proxima: id * 1000,
      proximas: 1,
      deportes: [id * 10, id * 10 + 1, id * 10 + 2],
      activo: 'TAEKWONDO',
      disponibles: ['DEFENSA_PERSONAL_FEMENINA'],
      grupos: [id * 1000],
      turnos: [id * 1000],
    });
    const VACIAS = {
      documentos: [], productos: [], enPagina: [], pagina: [1, 0], convocatorias: [], proxima: null, proximas: 0, deportes: [], activo: '',
      disponibles: [], grupos: [], turnos: [],
    };

    /** Pasa al 8: hasta verlo, o solo hasta que empieza a cargar. */
    const PASOS_AL_8: [cuando: string, pasar: () => void, seVe: object][] = [
      ['con el otro en pantalla', () => abrirRuta(8), DE(8)],
      ['con el otro aún cargando', () => empezarAAbrir8(), DE(7)],
    ];

    function empezarAAbrir8(): Subject<object> {
      const carga = new Subject<object>();
      endpoints.obtenerAlumnoPorId.and.returnValue(carga);
      abrirRuta(8);
      endpoints.obtenerAlumnoPorId.and.callFake((id: number) => of(FICHA(id)));
      expect(ficha.alumno).toBeNull();
      return carga;
    }

    describe('respuestas tardías', () => {
      const CARGAS: [nombre: string, metodo: string, lecturas: string[]][] = [
        ['documentos', 'cargarDocumentosAlumno', ['obtenerDocumentosDeAlumno']],
        ['productos', 'obtenerProductosAlumno', ['obtenerProductosDelAlumno']],
        ['convocatorias', 'cargarConvocatoriasDelAlumno', ['obtenerConvocatoriasDeAlumno']],
        ['deportes', 'cargarDeportesDelAlumno', ['obtenerDeportesDelAlumno']],
        ['grupos y turnos', 'cargarGruposYTurnos', ['obtenerGruposDelAlumnoObservable', 'obtenerTurnosDelAlumnoObservable']],
      ];

      for (const [nombre, metodo, lecturas] of CARGAS) {
        /** Relee al 7 y deja esas lecturas sin contestar. */
        const releerSinRespuesta = (): Subject<any[]>[] => {
          const enVuelo = lecturas.map((l) => {
            const respuesta = new Subject<any[]>();
            lectura(l).and.returnValue(respuesta);
            return respuesta;
          });
          (ficha as any)[metodo](7);
          lecturasSegun((l, id) => of(DATOS[l](id)));
          return enVuelo;
        };

        for (const [cuando, pasar, seVe] of PASOS_AL_8) {
          it(`${nombre}: la del anterior que llega ${cuando} no se pinta`, () => {
            const enVuelo = releerSinRespuesta();
            pasar();
            enVuelo.forEach((respuesta, i) => {
              respuesta.next(DATOS[lecturas[i]](9));
              respuesta.complete();
            });
            expect(listas()).toEqual(seVe);
            expect(avisos).toEqual([]);
          });

          it(`${nombre}: el fallo del anterior que llega ${cuando} ni vacía ni avisa`, () => {
            const enVuelo = releerSinRespuesta();
            pasar();
            // Anulada la petición, tampoco avisa el interceptor de errores.
            expect(enVuelo.map((respuesta) => respuesta.observed)).toEqual(enVuelo.map(() => false));
            enVuelo.forEach((respuesta) => respuesta.error({ status: 500 }));
            expect(listas()).toEqual(seVe);
            expect(avisos).toEqual([]);
          });

          it(`${nombre}: pedir las del anterior ${cuando} no pide nada`, () => {
            pasar();
            lecturas.forEach((l) => lectura(l).calls.reset());
            (ficha as any)[metodo](7);
            lecturas.forEach((l) => expect(lectura(l)).not.toHaveBeenCalled());
          });
        }

        it(`${nombre}: ir a otro y volver las relee`, () => {
          releerSinRespuesta();
          empezarAAbrir8();
          abrirRuta(7);
          expect(listas()).toEqual(DE(7));
        });

        it(`${nombre}: sin ruta, la del anterior tampoco se pinta en el que se abre después`, () => {
          ficha = nuevaFicha();
          ficha.cargarAlumno(7);
          const enVuelo = releerSinRespuesta();
          ficha.cargarAlumno(8);
          enVuelo.forEach((respuesta, i) => {
            respuesta.next(DATOS[lecturas[i]](9));
            respuesta.complete();
          });
          expect(listas()).toEqual(DE(8));
        });

        it(`${nombre}: sin ruta y sin ficha todavía, se pintan`, () => {
          ficha = nuevaFicha();
          const [respuesta, ...resto] = releerSinRespuesta();
          [respuesta, ...resto].forEach((r, i) => {
            r.next(DATOS[lecturas[i]](7));
            r.complete();
          });
          const claves = Object.keys(DE(7)) as (keyof ReturnType<typeof DE>)[];
          const pintadas = claves.filter((c) => JSON.stringify((listas() as any)[c]) !== JSON.stringify((VACIAS as any)[c]));
          expect(pintadas.length).toBeGreaterThan(0);
          for (const clave of pintadas) {
            expect((listas() as any)[clave]).toEqual(DE(7)[clave]);
          }
        });
      }

      it('una ficha abierta sin ruta carga entera, y al pasar a otro solo queda lo del otro', () => {
        ficha = nuevaFicha();
        ficha.cargarAlumno(7);
        expect(listas()).toEqual(DE(7));
        ficha.cargarAlumno(8);
        expect(listas()).toEqual(DE(8));
        expect(avisos).toEqual([]);
      });

      it('un alumno que se estaba buscando fuera de la lista no aparece al pasar a otro', () => {
        const ids = new Subject<number[]>();
        endpoints.obtenerIdsAlumnos.and.returnValue(ids);
        (ficha as any).escuchandoRuta = true;
        ficha.alumnosIds = [8];
        (ficha as any).alumnosIds$ = of([8]);
        (ficha as any).procesarParametroRuta(7);
        expect(endpoints.obtenerIdsAlumnos).toHaveBeenCalledTimes(1);
        abrirRuta(8);
        ids.next([7, 8]);
        expect(ficha.alumno.id).toBe(8);
        expect(listas()).toEqual(DE(8));
        expect(router.navigate).not.toHaveBeenCalled();
      });
    });

    it('«Incluir inactivos»: la lista que llega con otro en la ruta no vuelve al anterior', () => {
      const ids = new Subject<number[]>();
      endpoints.obtenerIdsAlumnos.and.returnValue(ids);
      (ficha as any).escuchandoRuta = true;
      ficha.alternarInactivos();
      (ficha as any).procesarParametroRuta(8);
      ids.next([5, 7, 8]);
      ids.complete();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(ficha.alumno.id).toBe(8);
      expect(ficha.paginaActual).toBe(3);
    });

    describe('las listas del anterior', () => {
      it('no quedan en el nuevo mientras llegan las suyas', () => {
        ficha.cambiarPaginaProductos(2);
        lecturasSegun(() => NEVER);
        abrirRuta(8);
        expect(ficha.alumno.id).toBe(8);
        expect(listas()).toEqual(VACIAS);
      });

      it('ni si las suyas fallan', () => {
        lecturasSegun(() => throwError(() => ({ status: 500 })));
        abrirRuta(8);
        expect(listas()).toEqual(VACIAS);
        expect(avisos).toEqual([
          ['error', 'No se pudieron obtener los productos del alumno.'],
          ['error', 'No se pudieron cargar los deportes del alumno'],
        ]);
      });

      for (const [caso, releer] of [
        ['al recargarlo', () => ficha.cargarAlumno(7)],
        ['pasando por la ficha en nulo', () => abrirRuta(7)],
      ] as const) {
        it(`releer al MISMO alumno ${caso} las conserva`, () => {
          lecturasSegun(() => NEVER);
          releer();
          expect(listas()).toEqual(DE(7));
        });
      }
    });

    describe('aplicar los cambios de un deporte', () => {
      interface Caja {
        nombre: string;
        escribir: (n: number) => void;
        aplicar: () => void;
        envia: () => jasmine.Spy;
        pendientes: () => Map<string, object>;
        escrito: (n: number) => object;
        /** Las que no paran en el error: avisan de él y, además, de que han acabado. */
        sigueTrasError?: boolean;
      }

      const CAJAS: Caja[] = [
        {
          nombre: 'tarifa', escribir: (n) => ficha.onCuantiaTarifaModelChange('TAEKWONDO', n), aplicar: () => ficha.applyTarifaChanges('TAEKWONDO'),
          envia: () => alumnos.actualizarCuantiaTarifaDeporte, pendientes: () => ficha.pendingTarifaChanges, escrito: (n) => ({ cuantiaTarifa: n }),
        },
        {
          nombre: 'licencia', escribir: (n) => ficha.onNumeroLicenciaChange('TAEKWONDO', evento(`${n}`)),
          aplicar: () => ficha.applyLicenciaChanges('TAEKWONDO'), envia: () => alumnos.actualizarNumeroLicenciaDeporte,
          pendientes: () => ficha.pendingLicenciaChanges, escrito: (n) => ({ numeroLicencia: n }), sigueTrasError: true,
        },
        {
          nombre: 'competidor', escribir: (n) => ficha.onPesoChange('TAEKWONDO', evento(`${n}`)),
          aplicar: () => ficha.applyCompetidorChanges('TAEKWONDO'), envia: () => alumnos.actualizarDatosCompetidor,
          pendientes: () => ficha.pendingCompetidorChanges, escrito: (n) => ({ peso: n }),
        },
        {
          nombre: 'grado', escribir: (n) => ficha.onFechaGradoChange('TAEKWONDO', evento(`2026-01-${n}`)),
          aplicar: () => ficha.applyGradoChanges('TAEKWONDO'), envia: () => alumnos.actualizarFechaGrado,
          pendientes: () => ficha.pendingGradoChanges, escrito: (n) => ({ fechaGrado: `2026-01-${n}` }),
        },
        {
          nombre: 'estadísticas', escribir: (n) => ficha.onFechaAltaChange('TAEKWONDO', evento(`2026-01-${n}`)),
          aplicar: () => ficha.applyEstadisticasChanges('TAEKWONDO'), envia: () => alumnos.actualizarFechaAltaDeporte,
          pendientes: () => ficha.pendingEstadisticasChanges, escrito: (n) => ({ fechaAlta: `2026-01-${n}` }), sigueTrasError: true,
        },
      ];

      for (const caja of CAJAS) {
        describe(caja.nombre, () => {
          let guardado: Subject<object>;
          const iconos = () => avisos.map(([icono]) => icono);
          const releidos = () => alumnos.obtenerDeportesDelAlumno.calls.allArgs().map(([id]: [number]) => id);

          beforeEach(() => {
            guardado = new Subject<object>();
            caja.envia().and.returnValue(guardado);
            caja.escribir(21);
            caja.aplicar();
            expect(caja.envia().calls.mostRecent().args[0]).toBe(7);
            alumnos.obtenerDeportesDelAlumno.calls.reset();
          });

          function acabar(): void {
            guardado.next({});
            guardado.complete();
          }

          it('sin cambiar de alumno: quita lo enviado, avisa y relee', () => {
            acabar();
            expect(caja.pendientes().size).toBe(0);
            expect(iconos()).toEqual(['success']);
            expect(releidos()).toEqual([7]);
          });

          it('si falla sin cambiar de alumno, avisa como hasta ahora', () => {
            guardado.error({ error: 'No' });
            expect(iconos()).toEqual(caja.sigueTrasError ? ['error', 'success'] : ['error']);
            expect(caja.pendientes().size).toBe(caja.sigueTrasError ? 0 : 1);
          });

          it('acabado con otro en pantalla: solo avisa, y lo que se escribe en el otro sigue', () => {
            abrirRuta(8);
            caja.escribir(22);
            alumnos.obtenerDeportesDelAlumno.calls.reset();
            acabar();
            expect(iconos()).toEqual(['success']);
            expect(caja.pendientes().get('TAEKWONDO')).toEqual(caja.escrito(22));
            expect(releidos()).toEqual([]);
            expect(listas()).toEqual(DE(8));
          });

          it('si falla con otro en pantalla, avisa sin releer ni tocar lo suyo', () => {
            abrirRuta(8);
            caja.escribir(22);
            alumnos.obtenerDeportesDelAlumno.calls.reset();
            guardado.error({ error: 'No' });
            expect(iconos()[0]).toBe('error');
            expect(caja.pendientes().get('TAEKWONDO')).toEqual(caja.escrito(22));
            expect(releidos()).toEqual([]);
          });

          it('acabado con el otro aún cargando: solo avisa, y al volver no queda como pendiente', () => {
            empezarAAbrir8();
            acabar();
            expect(iconos()).toEqual(['success']);
            expect(releidos()).toEqual([]);
            abrirRuta(7);
            expect(caja.pendientes().size).toBe(0);
          });

          it('ir a otro y volver: no quita lo escrito después', () => {
            abrirRuta(8);
            abrirRuta(7);
            caja.escribir(23);
            acabar();
            expect(caja.pendientes().get('TAEKWONDO')).toEqual(caja.escrito(23));
            expect(iconos()).toEqual(['success']);
            expect(ficha.alumno.id).toBe(7);
          });
        });
      }

      it('competidor: si se pasa a otro durante la relectura, avisa y no la pinta', () => {
        const relectura = new Subject<any[]>();
        ficha.onPesoChange('TAEKWONDO', evento('55'));
        alumnos.obtenerDeportesDelAlumno.and.returnValue(relectura);
        ficha.applyCompetidorChanges('TAEKWONDO');
        expect(avisos).toEqual([]);
        lecturasSegun((nombre, id) => of(DATOS[nombre](id)));
        abrirRuta(8);
        ficha.onPesoChange('TAEKWONDO', evento('60'));
        relectura.next(DEPORTES(7));
        relectura.complete();
        expect(avisos.map(([icono]) => icono)).toEqual(['success']);
        expect(listas()).toEqual(DE(8));
        expect(ficha.pendingCompetidorChanges.get('TAEKWONDO')).toEqual({ peso: 60 });
      });
    });

    describe('otros guardados que releen al acabar', () => {
      const GUARDADOS: [accion: string, guardar: () => void, envia: () => jasmine.Spy, relee: string][] = [
        ['añadir un grupo', () => ficha.agregarGrupoAlumno(3), () => endpoints.asignarAlumnoAGrupo, 'obtenerGruposDelAlumnoObservable'],
        ['quitar un grupo', () => ficha.eliminarGrupoAlumno(3), () => endpoints.removerAlumnoDeGrupo, 'obtenerGruposDelAlumnoObservable'],
        ['añadir un turno', () => ficha.agregarTurnoAlumno(3), () => endpoints.asignarAlumnoATurno, 'obtenerTurnosDelAlumnoObservable'],
        ['quitar un turno', () => ficha.eliminarTurnoAlumno(3), () => endpoints.removerAlumnoDeTurno, 'obtenerTurnosDelAlumnoObservable'],
        [
          'agregar a una convocatoria concreta', () => ficha.agregarAConvocatoriaEspecifica({ id: 60 }),
          () => endpoints.agregarAlumnoAConvocatoria, 'obtenerConvocatoriasDeAlumno',
        ],
        ['agregar un deporte', () => agregarDeporte(), () => alumnos.agregarDeporteAAlumno, 'obtenerDeportesDelAlumno'],
        [
          'marcar el deporte principal', () => ficha.marcarDeportePrincipal('KICKBOXING'), () => alumnos.establecerDeportePrincipal,
          'obtenerDeportesDelAlumno',
        ],
        [
          'apto para examen', () => ficha.actualizarAptoParaExamen('TAEKWONDO', evento(true)), () => alumnos.actualizarAptoParaExamen,
          'obtenerDeportesDelAlumno',
        ],
        [
          'fecha de grado', () => ficha.actualizarFechaGrado('TAEKWONDO', evento('2026-01-15')), () => alumnos.actualizarFechaGrado,
          'obtenerDeportesDelAlumno',
        ],
        [
          'fecha de alta inicial', () => ficha.actualizarFechaAltaInicial('TAEKWONDO', evento('2020-01-15')),
          () => alumnos.actualizarFechaAltaInicialDeporte, 'obtenerDeportesDelAlumno',
        ],
        [
          'número de licencia', () => ficha.actualizarNumeroLicencia('TAEKWONDO', evento('99')), () => alumnos.actualizarNumeroLicenciaDeporte,
          'obtenerDeportesDelAlumno',
        ],
        [
          'fecha de licencia', () => ficha.actualizarFechaLicencia('TAEKWONDO', evento('2026-01-15')),
          () => alumnos.actualizarFechaLicenciaDeporte, 'obtenerDeportesDelAlumno',
        ],
        [
          'competidor', () => ficha.actualizarCompetidor('TAEKWONDO', evento(true)), () => alumnos.actualizarCompetidorDeporte,
          'obtenerDeportesDelAlumno',
        ],
        ['peso', () => ficha.actualizarPeso('TAEKWONDO', evento('55')), () => alumnos.actualizarPesoDeporte, 'obtenerDeportesDelAlumno'],
        [
          'fecha de peso', () => ficha.actualizarFechaPeso('TAEKWONDO', evento('2026-01-15')), () => alumnos.actualizarFechaPesoDeporte,
          'obtenerDeportesDelAlumno',
        ],
      ];

      function agregarDeporte(): void {
        ficha.abrirModalAgregarDeporte();
        ficha.agregarDeporte();
      }

      for (const [accion, guardar, envia, relee] of GUARDADOS) {
        it(`${accion}: sin cambiar de alumno se relee al mismo`, () => {
          lectura(relee).calls.reset();
          guardar();
          expect(envia().calls.mostRecent().args[0]).toBe(7);
          expect(lectura(relee)).toHaveBeenCalledOnceWith(7);
        });

        for (const [cuando, pasar, seVe] of PASOS_AL_8) {
          it(`${accion}: acabado ${cuando}, solo avisa`, () => {
            const guardado = new Subject<object>();
            envia().and.returnValue(guardado);
            guardar();
            pasar();
            lectura(relee).calls.reset();
            guardado.next({});
            guardado.complete();
            expect(avisos.map(([icono]) => icono)).toEqual(['success']);
            expect(lectura(relee)).not.toHaveBeenCalled();
            expect(listas()).toEqual(seVe);
          });
        }
      }

      it('agregar un deporte: al acabar con otro en pantalla no cierra el formulario del otro', () => {
        const guardado = new Subject<object>();
        alumnos.agregarDeporteAAlumno.and.returnValue(guardado);
        agregarDeporte();
        abrirRuta(8);
        ficha.abrirModalAgregarDeporte();
        guardado.next({});
        expect(ficha.mostrarModalAgregarDeporte).toBeTrue();
        expect(ficha.nuevoDeporte).toBe('DEFENSA_PERSONAL_FEMENINA');
      });
    });
  });
});
