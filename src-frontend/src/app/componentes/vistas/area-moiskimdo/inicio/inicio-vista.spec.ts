import {
  deportesDeInicio,
  eventosDeInicio,
  fechaCorta,
  fechaDeApi,
  masAntigua,
  textoAntiguedadDeporte,
  textoEnDeporte,
  textoEnLaEscuela,
} from './inicio-vista';

// Lunes 11/01/2027, la fecha de los ejemplos del boceto fase3-bloque1.
const AHORA = new Date(2027, 0, 11, 9, 30);

describe('inicio-vista (lógica de la pantalla Inicio)', () => {
  describe('fechaDeApi y fechaCorta', () => {
    it('lee «AAAA-MM-DD» como día local, también con hora, y [a, m, d]', () => {
      expect(fechaCorta(fechaDeApi('2026-06-14'))).toBe('14/06/2026');
      expect(fechaCorta(fechaDeApi('2025-10-02T00:00:00'))).toBe('02/10/2025');
      expect(fechaCorta(fechaDeApi([2026, 9, 20]))).toBe('20/09/2026');
      expect(fechaCorta(fechaDeApi(new Date(2026, 0, 3, 18)))).toBe('03/01/2026');
      // `java.util.Date` de la API llega en milisegundos (`GET /api/alumnos/{id}/deportes`).
      expect(fechaCorta(fechaDeApi(new Date(2022, 11, 14).getTime()))).toBe('14/12/2022');
    });

    it('sin dato o con una fecha imposible, null', () => {
      expect(fechaDeApi(null)).toBeNull();
      expect(fechaDeApi('')).toBeNull();
      expect(fechaDeApi('ayer')).toBeNull();
      expect(fechaDeApi('2026-02-31')).toBeNull();
      expect(fechaDeApi(Number.NaN)).toBeNull();
      expect(fechaCorta(null)).toBeNull();
    });

    it('masAntigua: la primera alta de todos sus deportes', () => {
      expect(fechaCorta(masAntigua(['2025-01-01', null, '2014-09-12', 'no']))).toBe('12/09/2014');
      expect(masAntigua([null, undefined])).toBeNull();
    });
  });

  describe('textoEnLaEscuela («2 años en la escuela»)', () => {
    it('años enteros con la regla de número del área', () => {
      expect(textoEnLaEscuela(new Date(2025, 0, 11), AHORA, 'MASCULINO')).toBe('2 años en la escuela');
      expect(textoEnLaEscuela(new Date(2013, 0, 1), AHORA, 'MASCULINO')).toBe('14 años en la escuela');
      expect(textoEnLaEscuela(new Date(2025, 11, 1), AHORA, 'MASCULINO')).toBe('1 año en la escuela');
      // Un día antes de cumplir 2 años, aún 1.
      expect(textoEnLaEscuela(new Date(2025, 0, 12), AHORA, 'MASCULINO')).toBe('1 año en la escuela');
    });

    it('menos de un año: meses; menos de un mes: «Recién llegado/llegada»', () => {
      expect(textoEnLaEscuela(new Date(2026, 9, 11), AHORA, 'MASCULINO')).toBe('3 meses en la escuela');
      expect(textoEnLaEscuela(new Date(2026, 11, 11), AHORA, 'MASCULINO')).toBe('1 mes en la escuela');
      expect(textoEnLaEscuela(new Date(2027, 0, 7), AHORA, 'MASCULINO')).toBe('Recién llegado a la escuela');
      expect(textoEnLaEscuela(new Date(2027, 0, 7), AHORA, 'FEMENINO')).toBe('Recién llegada a la escuela');
      expect(textoEnLaEscuela(new Date(2027, 0, 7), AHORA, null)).toBe('Primer mes en la escuela');
    });

    it('sin fecha o con una fecha futura, null', () => {
      expect(textoEnLaEscuela(null, AHORA, 'MASCULINO')).toBeNull();
      expect(textoEnLaEscuela(new Date(2027, 5, 1), AHORA, 'MASCULINO')).toBeNull();
    });
  });

  describe('textoEnDeporte («1 año en Kickboxing Light»: los deportes que no son el principal)', () => {
    it('años o meses enteros desde el alta en ese deporte, con su nombre', () => {
      expect(textoEnDeporte(new Date(2026, 0, 1), AHORA, 'FEMENINO', 'Kickboxing Light')).toBe('1 año en Kickboxing Light');
      expect(textoEnDeporte(new Date(2025, 0, 11), AHORA, 'MASCULINO', 'Taekwondo')).toBe('2 años en Taekwondo');
      expect(textoEnDeporte(new Date(2026, 6, 2), AHORA, 'FEMENINO', 'Pilates Balance')).toBe('6 meses en Pilates Balance');
      expect(textoEnDeporte(new Date(2026, 11, 11), AHORA, 'MASCULINO', 'Kickboxing Light')).toBe('1 mes en Kickboxing Light');
    });

    it('menos de un mes: «Recién llegado/llegada a …»; sin género, «Primer mes en …»', () => {
      expect(textoEnDeporte(new Date(2027, 0, 7), AHORA, 'MASCULINO', 'Pilates Balance')).toBe('Recién llegado a Pilates Balance');
      expect(textoEnDeporte(new Date(2027, 0, 7), AHORA, 'FEMENINO', 'Pilates Balance')).toBe('Recién llegada a Pilates Balance');
      expect(textoEnDeporte(new Date(2027, 0, 7), AHORA, null, 'Pilates Balance')).toBe('Primer mes en Pilates Balance');
      expect(textoEnDeporte(new Date(2027, 0, 7), AHORA, undefined, 'Pilates Balance')).toBe('Primer mes en Pilates Balance');
    });

    it('sin fecha, con una fecha futura o sin nombre, null', () => {
      expect(textoEnDeporte(null, AHORA, 'MASCULINO', 'Taekwondo')).toBeNull();
      expect(textoEnDeporte(new Date(2027, 5, 1), AHORA, 'MASCULINO', 'Taekwondo')).toBeNull();
      expect(textoEnDeporte(new Date(2025, 0, 11), AHORA, 'MASCULINO', '')).toBeNull();
    });
  });

  describe('textoAntiguedadDeporte (Pilates: «1 año y 3 meses»)', () => {
    it('años y meses', () => {
      expect(textoAntiguedadDeporte(new Date(2025, 9, 2), AHORA, 'FEMENINO')).toBe('1 año y 3 meses');
      expect(textoAntiguedadDeporte(new Date(2024, 11, 2), AHORA, 'FEMENINO')).toBe('2 años y 1 mes');
      expect(textoAntiguedadDeporte(new Date(2025, 0, 2), AHORA, 'FEMENINO')).toBe('2 años');
      expect(textoAntiguedadDeporte(new Date(2026, 6, 2), AHORA, 'FEMENINO')).toBe('6 meses');
      expect(textoAntiguedadDeporte(new Date(2027, 0, 2), AHORA, 'FEMENINO')).toBe('Recién llegada');
      expect(textoAntiguedadDeporte(null, AHORA, 'FEMENINO')).toBeNull();
    });
  });

  describe('deportesDeInicio', () => {
    it('solo los activos, el principal primero y sin perder el orden', () => {
      const lista = deportesDeInicio([
        { deporte: 'KICKBOXING', activo: true, principal: false },
        { deporte: 'PILATES', activo: false, principal: false },
        { deporte: 'TAEKWONDO', activo: true, principal: true },
        { deporte: 'DEFENSA_PERSONAL_FEMENINA', activo: true },
      ]);
      expect(lista.map((d) => d.deporte)).toEqual(['TAEKWONDO', 'KICKBOXING', 'DEFENSA_PERSONAL_FEMENINA']);
    });
  });

  describe('eventosDeInicio («Próximos eventos», máximo 2)', () => {
    it('desde hoy, por fecha, dos como mucho, con el día en bloque y «Sábado» o «Sábado, a las 11:00»', () => {
      const eventos = eventosDeInicio(
        [
          { id: 1, titulo: 'Fiesta de carnaval en la escuela', descripcion: '', fechaEvento: '2027-02-13' },
          { id: 2, titulo: 'Ya pasó', descripcion: '', fechaEvento: '2027-01-02' },
          { id: 3, titulo: ' Exhibición de Taekwondo en el pabellón de Umbrete ', descripcion: '', fechaEvento: '2027-01-30', hora: '11:00' },
          { id: 4, titulo: 'Más adelante', descripcion: '', fechaEvento: '2027-03-20' },
          { id: 5, titulo: '', descripcion: '', fechaEvento: '2027-01-20' },
          { id: 6, titulo: 'Sin fecha', descripcion: '' },
        ],
        AHORA
      );
      expect(eventos.length).toBe(2);
      expect(eventos[0]).toEqual(
        jasmine.objectContaining({ id: 3, dia: 30, mes: 'ene', mesLargo: 'enero', titulo: 'Exhibición de Taekwondo en el pabellón de Umbrete', cuando: 'Sábado, a las 11:00' })
      );
      expect(eventos[1]).toEqual(
        jasmine.objectContaining({ id: 1, dia: 13, mes: 'feb', mesLargo: 'febrero', cuando: 'Sábado' })
      );
    });

    it('un evento de hoy sigue saliendo; una hora mal escrita no sale', () => {
      const [hoy] = eventosDeInicio([{ id: 9, titulo: 'Hoy', descripcion: '', fechaEvento: [2027, 1, 11], hora: 'por la tarde' }], AHORA);
      expect(hoy.cuando).toBe('Lunes');
    });
  });
});
