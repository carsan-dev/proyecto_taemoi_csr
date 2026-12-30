import { ORDEN_DISCAPACIDAD, TIPOS_DISCAPACIDAD, TipoDiscapacidad } from '../../../interfaces/tipo-discapacidad';
import { DatoDePantalla, ValorDeDato } from '../../conflicto/conflicto-edicion.service';
import { mismoTexto } from '../../conflicto/igualdad-texto';
import type { GuardarSalud } from '../../salud/salud-alumno.service';

/** El mismo conjunto de tipos, en cualquier orden. */
const mismosTipos = (a: readonly TipoDiscapacidad[], b: readonly TipoDiscapacidad[]): boolean => {
  const x = new Set(a), y = new Set(b);
  return x.size === y.size && [...x].every((tipo) => y.has(tipo));
};

/** Los tipos cuentan solo con un «Sí»; el detalle, solo si hay tipos. */
const tiposDe = (s: GuardarSalud): readonly TipoDiscapacidad[] => (s.tieneDiscapacidad === true ? s.discapacidadTipos : []);
const detalleDe = (s: GuardarSalud): string | null => (tiposDe(s).length > 0 ? s.discapacidadOtra : null);

const respuesta = (valor: boolean | null): string => (valor === null ? 'Sin indicar' : valor ? 'Sí' : 'No');

/** La respuesta y, en otra línea, su texto. */
const conTexto = (cabecera: string, texto: string | null): ValorDeDato =>
  texto?.trim() ? { texto: `${cabecera}\n${texto.trim()}`, largo: true } : { texto: cabecera };

/**
 * Una respuesta con su texto. Las fichas de papel traen texto sin un «Sí»: para la API no es lo mismo que sin texto, así
 * que se enseña también; si no, la ventana ofrecería dos «No» iguales.
 */
const respuestaConTexto = (
  clave: string,
  etiqueta: string,
  campo: 'lesionEnfermedad' | 'impideActividad',
  detalle: 'descripcion' | 'impideDetalle'
): DatoDePantalla<GuardarSalud> => ({
  clave,
  campos: [campo, detalle],
  etiqueta,
  iguales: (a, b) => a[campo] === b[campo] && mismoTexto(a[detalle], b[detalle]),
  mostrar: (s) => {
    const texto = s[detalle]?.trim() || null;
    return conTexto(respuesta(s[campo]), texto && s[campo] !== true ? `Texto guardado: ${texto}` : texto);
  },
});

/**
 * Lo que se edita en Salud, en el orden de la pantalla (pieza 5). Cada respuesta va en bloque con su texto: por separado
 * se mezclaría la respuesta de una persona con el texto de otra. Un campo de `GuardarSalud` que falte aquí se perdería sin
 * avisar tras un 409. Las igualdades son las de `AlumnoSaludService`, en la API.
 */
export const DATOS_SALUD: readonly DatoDePantalla<GuardarSalud>[] = [
  {
    clave: 'discapacidad',
    campos: ['tieneDiscapacidad', 'discapacidadTipos', 'discapacidadOtra'],
    etiqueta: '¿Tiene discapacidad?',
    iguales: (a, b) =>
      a.tieneDiscapacidad === b.tieneDiscapacidad &&
      mismosTipos(tiposDe(a), tiposDe(b)) &&
      mismoTexto(detalleDe(a), detalleDe(b)),
    mostrar: (s) => {
      const tipos = ORDEN_DISCAPACIDAD.filter((tipo) => tiposDe(s).includes(tipo)).map((tipo) => TIPOS_DISCAPACIDAD[tipo]);
      const cabecera = respuesta(s.tieneDiscapacidad);
      return conTexto(tipos.length > 0 ? `${cabecera}: ${tipos.join(', ')}` : cabecera, detalleDe(s));
    },
  },
  respuestaConTexto('lesion', 'Lesión o enfermedad', 'lesionEnfermedad', 'descripcion'),
  respuestaConTexto('impide', '¿Le impide alguna actividad?', 'impideActividad', 'impideDetalle'),
  {
    clave: 'alergias',
    campos: ['alergias'],
    etiqueta: 'Alergias',
    iguales: (a, b) => mismoTexto(a.alergias, b.alergias),
    mostrar: (s) => {
      const texto = s.alergias?.trim();
      return texto ? { texto, largo: true } : { texto: 'Ninguna indicada' };
    },
  },
];
