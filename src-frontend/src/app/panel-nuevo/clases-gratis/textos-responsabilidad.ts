import {
  TEXTOS_RESPONSABILIDAD,
  type TextoResponsabilidad,
} from '../../componentes/vistas/escaparate-moiskimdo/escaparate-reserva/responsabilidad-clase-prueba';

/**
 * Los textos de la asunción de responsabilidad de la clase gratis salen de la web
 * (`escaparate-reserva/responsabilidad-clase-prueba.ts`), una sola fuente por versión (`versionTexto` de cada
 * aceptación): el panel enseña el de la versión que se aceptó, no el de hoy.
 */
export {
  TEXTOS_RESPONSABILIDAD,
  TITULO_DOCUMENTO_RESPONSABILIDAD,
  type TextoResponsabilidad,
} from '../../componentes/vistas/escaparate-moiskimdo/escaparate-reserva/responsabilidad-clase-prueba';

/** El texto de una versión; `null` si el panel aún no la conoce (una versión más nueva que este código). */
export function textoDeVersion(version: number | null | undefined): TextoResponsabilidad | null {
  return version != null ? (TEXTOS_RESPONSABILIDAD[version] ?? null) : null;
}
