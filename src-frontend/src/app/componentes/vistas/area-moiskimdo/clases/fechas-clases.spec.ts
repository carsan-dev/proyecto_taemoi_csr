import { ConvocatoriaDTO } from '../../../../interfaces/convocatoria-dto';
import { EventoApi } from '../../escaparate-moiskimdo/eventos/eventos-escaparate';
import { nombreDeporteArea, proximasFechas } from './fechas-clases';

const LUNES_10 = new Date(2027, 0, 11, 10, 0);

const convocatoria = (id: number, fecha: string, deporte: string): ConvocatoriaDTO => ({ id, fechaConvocatoria: fecha, deporte });
const evento = (id: number, fecha: string | null, titulo: string): EventoApi => ({ id, titulo, descripcion: '', fechaEvento: fecha });

describe('fechas-clases', () => {
  describe('nombreDeporteArea', () => {
    it('da el nombre de la web de cada deporte de Moiskimdo', () => {
      expect(nombreDeporteArea('TAEKWONDO')).toBe('Taekwondo');
      expect(nombreDeporteArea('KICKBOXING')).toBe('Kickboxing Light');
      expect(nombreDeporteArea('PILATES')).toBe('Pilates Balance');
      expect(nombreDeporteArea('DEFENSA_PERSONAL_FEMENINA')).toBe('Defensa personal femenina');
      expect(nombreDeporteArea('taekwondo')).toBe('Taekwondo');
    });

    it('sin nombre propio, el código legible; sin código, vacío', () => {
      expect(nombreDeporteArea('ATLETISMO_INFANTIL')).toBe('Atletismo infantil');
      expect(nombreDeporteArea(null)).toBe('');
    });
  });

  describe('proximasFechas', () => {
    it('mezcla exámenes y eventos por fecha, con día y mes corto (estado «varios-deportes» del boceto)', () => {
      const fechas = proximasFechas(
        [convocatoria(1, '2027-02-06', 'KICKBOXING'), convocatoria(2, '2027-01-23', 'TAEKWONDO')],
        [
          evento(10, '2027-02-13', 'Fiesta de carnaval en la escuela'),
          evento(11, '2027-01-30', 'Exhibición de Taekwondo en el pabellón de Umbrete'),
        ],
        LUNES_10
      );

      expect(fechas.map((f) => [f.dia, f.mes, f.mesLargo, f.que])).toEqual([
        [23, 'ene', 'enero', 'Examen de Taekwondo'],
        [30, 'ene', 'enero', 'Exhibición de Taekwondo en el pabellón de Umbrete'],
        [6, 'feb', 'febrero', 'Examen de Kickboxing Light'],
        [13, 'feb', 'febrero', 'Fiesta de carnaval en la escuela'],
      ]);
      expect(new Set(fechas.map((f) => f.clave)).size).toBe(4);
    });

    it('deja fuera lo pasado y los eventos sin fecha o sin título; lo de hoy se queda', () => {
      const fechas = proximasFechas(
        [convocatoria(1, '2027-01-04', 'TAEKWONDO'), convocatoria(2, '2027-01-11', 'PILATES')],
        [evento(10, '2027-01-10', 'Ayer'), evento(11, null, 'Sin fecha'), evento(12, '2027-01-20', '  '), evento(13, '2027-01-11', 'Hoy mismo')],
        LUNES_10
      );

      expect(fechas.map((f) => f.que)).toEqual(['Examen de Pilates Balance', 'Hoy mismo']);
    });

    it('una convocatoria por deporte, la más cercana (como Inicio)', () => {
      const fechas = proximasFechas(
        [convocatoria(1, '2027-03-20', 'TAEKWONDO'), convocatoria(2, '2027-01-23', 'TAEKWONDO')],
        [],
        LUNES_10
      );

      expect(fechas.map((f) => [f.dia, f.que])).toEqual([[23, 'Examen de Taekwondo']]);
    });

    it('sin datos, ninguna fecha', () => {
      expect(proximasFechas(null, null, LUNES_10)).toEqual([]);
    });
  });
});
