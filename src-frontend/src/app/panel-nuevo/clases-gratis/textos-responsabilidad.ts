import { QuienAceptacion } from './aceptaciones-clase-gratis.service';

/**
 * Los textos de la asunción de responsabilidad de la clase gratis, por versión (`versionTexto` de cada aceptación): el
 * panel enseña el de la versión que se aceptó, no el de hoy. Si el texto de la web cambia, sube la versión allí y se
 * añade aquí la nueva sin tocar las anteriores.
 *
 * COPIA EXACTA de la versión 1 de la web (rama `feat/clase-gratis-responsabilidad-web`, commit 9b396d57:
 * `escaparate-reserva/responsabilidad-clase-prueba.ts` y el documento de `escaparate-reserva-formulario.component.html`).
 * Cuando se fusionen la web y este panel, los dos deben leer UNA sola fuente (esta constante o la de la web), no dos
 * copias.
 */
export interface TextoResponsabilidad {
  /** Línea bajo el título del documento. */
  fecha: string;
  parrafos: readonly string[];
  /** Lo que declara quien acepta (sin las comillas «»). */
  declaracion: string;
  /** La casilla que marcó, según «¿Para quién es?». */
  casilla: Readonly<Record<QuienAceptacion, string>>;
}

export const TITULO_DOCUMENTO_RESPONSABILIDAD = 'Asunción de responsabilidad · Clase de prueba';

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

/** El texto de una versión; `null` si el panel aún no la conoce (una versión más nueva que este código). */
export function textoDeVersion(version: number | null | undefined): TextoResponsabilidad | null {
  return version != null ? (TEXTOS_RESPONSABILIDAD[version] ?? null) : null;
}
