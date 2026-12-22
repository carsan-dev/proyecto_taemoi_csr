import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { Subject, of } from 'rxjs';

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
});
