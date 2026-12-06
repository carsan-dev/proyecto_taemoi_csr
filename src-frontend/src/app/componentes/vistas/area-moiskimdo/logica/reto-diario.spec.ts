import { TestBed } from '@angular/core/testing';

import { CatalogoService } from '../../../../features/catalogo/catalogo.service';
import { retosDiariosDisciplina } from '../../../../features/catalogo/legado-taemoi-retos';
import { VistaPrincipalUserComponent } from '../../vista-principal-user/vista-principal-user.component';
import {
  claveFechaReto,
  construirRetoDiarioInfo,
  DeporteReto,
  RETOS_DIARIOS_GENERALES,
  retoDiarioSegunFecha,
  urlBuscarVideoReto,
  volumenAdaptado,
} from './reto-diario';

/**
 * Paridad con la vista vieja: el reto se calcula en el navegador, así que si el área nueva diera otro texto que
 * `vista-principal-user`, el reto de un alumno cambiaría el día del despliegue.
 */
describe('Área de Moiskimdo · reto diario', () => {
  /** Componente viejo construido sin plantilla (solo sus métodos privados de reto) con el catálogo pedido. */
  function componenteViejo(legado: boolean): any {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: CatalogoService, useValue: { esLegadoTaemoi: () => legado } }],
    });
    return TestBed.runInInjectionContext(
      () => new VistaPrincipalUserComponent(null as any, null as any, null as any, null as any, null as any, null as any)
    );
  }

  const ALUMNOS: Array<number | undefined> = [undefined, 1, 2, 17, 123, 845];
  const DEPORTES: DeporteReto[][] = [
    [],
    [{ deporte: 'TAEKWONDO', activo: true }],
    [{ deporte: 'KICKBOXING', activo: true }],
    [{ deporte: 'PILATES', activo: true }],
    [{ deporte: 'DEFENSA_PERSONAL_FEMENINA', activo: true }],
    [{ deporte: 'TAEKWONDO', activo: true }, { deporte: 'KICKBOXING', activo: true }],
    [{ deporte: 'KICKBOXING', activo: true }, { deporte: 'TAEKWONDO', activo: true }],
    [{ deporte: 'TAEKWONDO', activo: false }, { deporte: 'PILATES', activo: true }],
    [{ deporte: 'taekwondo ', activo: true }, { deporte: 'OTRO', activo: true }],
  ];

  /** Instantes en UTC: cada día, alrededor de la medianoche de Madrid (22:00/23:00 UTC según la hora de verano) y a mediodía. */
  function fechas(): Date[] {
    const lista: Date[] = [];
    const tramos: Array<[string, number]> = [
      ['2026-03-25', 9], // cambio a hora de verano: 29/03/2026
      ['2026-10-21', 11], // cambio a hora de invierno: 25/10/2026
      ['2026-12-30', 4], // cambio de año
    ];
    const horas = ['00:30', '10:00', '21:59', '22:00', '22:30', '22:59', '23:00', '23:30'];
    for (const [desde, dias] of tramos) {
      for (let d = 0; d < dias; d++) {
        const dia = new Date(`${desde}T00:00:00Z`);
        dia.setUTCDate(dia.getUTCDate() + d);
        const iso = dia.toISOString().slice(0, 10);
        for (const h of horas) lista.push(new Date(`${iso}T${h}:00Z`));
      }
    }
    // Un año entero, un instante al día.
    for (let d = 0; d < 365; d++) {
      lista.push(new Date(Date.UTC(2027, 0, 1 + d, 12, 0, 0)));
    }
    return lista;
  }

  it('el texto del reto coincide con el de la vista vieja en toda la rejilla de fechas, alumnos y deportes', () => {
    const instantes = fechas();
    let combinaciones = 0;
    const distintas: string[] = [];
    for (const legado of [true, false]) {
      const viejo = componenteViejo(legado);
      viejo.selectedAlumno = null;
      for (const deportes of DEPORTES) {
        viejo.deportesDelAlumno = deportes;
        for (const alumnoId of ALUMNOS) {
          for (const fecha of instantes) {
            combinaciones++;
            const esperado: string = viejo.getRetoDiarioSegunFecha(fecha, alumnoId);
            const obtenido = retoDiarioSegunFecha(fecha, alumnoId, deportes, legado);
            if (esperado !== obtenido && distintas.length < 5) {
              distintas.push(`${fecha.toISOString()} alumno ${alumnoId} ${JSON.stringify(deportes)}: ${esperado} ≠ ${obtenido}`);
            }
          }
        }
      }
    }
    expect(distintas).toEqual([]);
    expect(combinaciones).toBe(2 * DEPORTES.length * ALUMNOS.length * fechas().length);
  });

  it('el día del reto cambia a medianoche de Madrid (invierno UTC+1, verano UTC+2)', () => {
    expect(claveFechaReto(new Date('2027-01-11T22:59:59Z'))).toBe('2027-01-11');
    expect(claveFechaReto(new Date('2027-01-11T23:00:00Z'))).toBe('2027-01-12');
    expect(claveFechaReto(new Date('2026-07-01T21:59:59Z'))).toBe('2026-07-01');
    expect(claveFechaReto(new Date('2026-07-01T22:00:00Z'))).toBe('2026-07-02');
  });

  it('sin alumno (id 0) también es determinista y coincide entre llamadas', () => {
    const a = retoDiarioSegunFecha(new Date('2027-01-11T10:00:00Z'), undefined, [], true);
    const b = retoDiarioSegunFecha(new Date('2027-01-11T20:00:00Z'), 0, [], true);
    expect(a).toBe(b);
    expect(RETOS_DIARIOS_GENERALES).toContain(a);
  });

  it('la ayuda «¿Cómo se hace?» coincide con la vieja para todos los retos (salvo el singular de «1 serie»)', () => {
    const viejo = componenteViejo(true);
    const retos = [
      '',
      'Sin dos puntos',
      ...RETOS_DIARIOS_GENERALES,
      ...['TAEKWONDO', 'KICKBOXING', 'PILATES', 'DEFENSA_PERSONAL_FEMENINA'].flatMap((d) => [...retosDiariosDisciplina(true, d)]),
    ];
    const singular: Record<string, string> = { series: 'serie', minutos: 'minuto', segundos: 'segundo', repeticiones: 'repetición' };
    let corregidos = 0;
    for (const reto of retos) {
      const esperado = viejo.construirRetoDiarioInfo(reto);
      const corregido = esperado.versionFacil.replace(
        /^Haz 1 (series|minutos|segundos|repeticiones)\b/,
        (_: string, u: string) => `Haz 1 ${singular[u]}`
      );
      if (corregido !== esperado.versionFacil) corregidos++;
      expect(construirRetoDiarioInfo(reto)).withContext(reto).toEqual({ ...esperado, versionFacil: corregido });
    }
    expect(corregidos).toBeGreaterThan(0);
  });

  it('volumen adaptado: × 0,6, mínimo 1 y unidad en singular con 1', () => {
    expect(volumenAdaptado('2 series de 8', 0.6)).toBe('1 serie de 8');
    expect(volumenAdaptado('3 series de 10', 0.6)).toBe('2 series de 10');
    expect(volumenAdaptado('2 minutos', 0.6)).toBe('1 minuto');
    expect(volumenAdaptado('1 repetición', 0.6)).toBe('1 repetición');
    expect(volumenAdaptado('20 con cada pierna', 0.6)).toBe('12 con cada pierna');
    expect(volumenAdaptado('lo que puedas', 0.6)).toBe('menos volumen y más descanso');
  });

  it('ejemplo del boceto: Burpees, 2 series de 8', () => {
    const info = construirRetoDiarioInfo('Burpees: 2 series de 8');
    expect(info.titulo).toBe('Burpees');
    expect(info.volumen).toBe('2 series de 8');
    expect(info.objetivo).toBe('Mantener el hábito diario y activar el cuerpo con buena técnica.');
    expect(info.versionFacil).toBe('Haz 1 serie de 8 a ritmo suave. Si dudas, reduce repeticiones antes que técnica.');
    expect(info.pasos.length).toBe(5);
  });

  it('busca vídeos en Google con la consulta de la vista vieja', () => {
    expect(urlBuscarVideoReto('Ap chagi', 'Taekwondo')).toBe(
      'https://www.google.com/search?tbm=vid&q=' + encodeURIComponent('Ap chagi tecnica correcta taekwondo paso a paso')
    );
    expect(urlBuscarVideoReto('Plancha', null)).toContain(encodeURIComponent('entrenamiento deportivo'));
  });
});
