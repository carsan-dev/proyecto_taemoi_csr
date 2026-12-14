import type { PagoVencido } from '../../interfaces/profesor';

/**
 * Aviso de pago del alumno en la hoja de rayas (`boceto-hoja-rayas-pago.html`) y en la lista de «Mis grupos»
 * (`boceto-mis-grupos-pago.html`). Solo informa: no bloquea ningún botón.
 */
export interface EstadoPago {
  debe: boolean;
  texto: string;
}

/** El texto de `pagosVencidos`. Null si no se sabe (alumno de baja o un API anterior): no se pinta nada. */
export function estadoPago(pagos: readonly PagoVencido[] | null | undefined): EstadoPago | null {
  if (!pagos) return null;
  const mensualidad = pagos.includes('MENSUALIDAD');
  const examen = pagos.includes('EXAMEN');
  if (mensualidad && examen) return { debe: true, texto: 'Mensualidad y examen sin pagar' };
  if (mensualidad) return { debe: true, texto: 'Mensualidad sin pagar' };
  if (examen) return { debe: true, texto: 'Examen sin pagar' };
  return { debe: false, texto: 'Pago al día' };
}
