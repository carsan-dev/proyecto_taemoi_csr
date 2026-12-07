import type { QuienEscaparate } from '../escaparate-reserva.service';

/**
 * Asunción de responsabilidad de la clase de prueba: la casilla obligatoria del formulario y el documento que abre
 * «Leer el documento». La versión viaja con cada solicitud (`versionTexto`) para saber qué texto se aceptó: si cambia
 * el texto, sube la versión (y su fecha) y se añade la nueva a `TEXTOS_RESPONSABILIDAD` sin tocar las anteriores.
 *
 * Fuente única: la web enseña la versión vigente y el panel (`panel-nuevo/clases-gratis/textos-responsabilidad.ts`)
 * enseña la versión que se aceptó, las dos desde aquí.
 */
export interface TextoResponsabilidad {
  /** Línea bajo el título del documento. */
  fecha: string;
  parrafos: readonly string[];
  /** Lo que declara quien acepta (sin las comillas «»). */
  declaracion: string;
  /** La casilla que marcó, según «¿Para quién es?»: quien practica o su padre, madre o tutor. */
  casilla: Readonly<Record<QuienEscaparate, string>>;
}

/** Título del documento (el espacio antes de «·» no se parte). */
export const TITULO_DOCUMENTO_RESPONSABILIDAD = 'Asunción de responsabilidad · Clase de prueba';

/** Los textos por versión. Una versión publicada no se cambia: quien la aceptó aceptó ese texto. */
export const TEXTOS_RESPONSABILIDAD: Readonly<Record<number, TextoResponsabilidad>> = {
  1: {
    fecha: 'diciembre de 2026',
    parrafos: [
      "El Club Moi's Kim Do Taekwondo informa de que las personas que no estén federadas en la Federación Andaluza de " +
        'Taekwondo en la fecha de la clase asumen personalmente la responsabilidad por los accidentes o lesiones propios ' +
        'de la práctica deportiva.',
      'Si quien practica es menor de edad, esa responsabilidad la asume su padre, madre o tutor legal.',
    ],
    declaracion:
      'He sido informado/a de que la responsabilidad por accidentes o lesiones de quien practica sin licencia ' +
      'federativa la asume la persona que practica o su tutor legal.',
    casilla: {
      yo: 'He leído y acepto que, al no estar federado/a, asumo la responsabilidad por los accidentes o lesiones propios de la práctica en mi clase de prueba.',
      peque:
        'Como padre, madre o tutor, acepto que, al no estar federado/a, asumo la responsabilidad por los accidentes o lesiones propios de la práctica en la clase de prueba de mi hijo o hija.',
    },
  },
};

/** La versión que se acepta hoy en la web. */
export const VERSION_TEXTO_RESPONSABILIDAD = 1;

/** El texto de la versión vigente. */
export const TEXTO_RESPONSABILIDAD_VIGENTE: TextoResponsabilidad = TEXTOS_RESPONSABILIDAD[VERSION_TEXTO_RESPONSABILIDAD];

/** Línea bajo el título del documento. */
export const FECHA_VERSION_RESPONSABILIDAD = TEXTO_RESPONSABILIDAD_VIGENTE.fecha;

/** Texto de la casilla según «¿Para quién es?». */
export const TEXTO_CASILLA_RESPONSABILIDAD = TEXTO_RESPONSABILIDAD_VIGENTE.casilla;
