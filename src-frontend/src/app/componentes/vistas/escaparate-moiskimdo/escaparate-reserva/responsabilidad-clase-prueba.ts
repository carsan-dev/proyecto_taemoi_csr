import { QuienEscaparate } from '../escaparate-reserva.service';

/**
 * Asunción de responsabilidad de la clase de prueba: la casilla obligatoria del formulario y el documento que abre
 * «Leer el documento». La versión viaja con cada solicitud (`versionTexto`) para saber qué texto se aceptó: si cambia
 * el texto, sube la versión (y su fecha).
 */
export const VERSION_TEXTO_RESPONSABILIDAD = 1;

/** Línea bajo el título del documento. */
export const FECHA_VERSION_RESPONSABILIDAD = 'diciembre de 2026';

/** Texto de la casilla según «¿Para quién es?»: quien practica o su padre, madre o tutor. */
export const TEXTO_CASILLA_RESPONSABILIDAD: Readonly<Record<QuienEscaparate, string>> = {
  yo: 'He leído y acepto que, al no estar federado/a, asumo la responsabilidad por los accidentes o lesiones propios de la práctica en mi clase de prueba.',
  peque:
    'Como padre, madre o tutor, acepto que, al no estar federado/a, asumo la responsabilidad por los accidentes o lesiones propios de la práctica en la clase de prueba de mi hijo o hija.',
};
