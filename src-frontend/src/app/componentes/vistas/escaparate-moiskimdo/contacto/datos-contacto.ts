/**
 * Datos de contacto de la escuela que se ven en la web de Moiskimdo (Contacto y páginas de localidad). Sin
 * dependencias: también los leen los textos de las preguntas frecuentes, que el servicio de SEO publica.
 */

export interface Telefono {
  /** Como se lee: «625 752 354». */
  readonly texto: string;
  readonly href: string;
}

export const NOMBRE_ESCUELA = "Moi's Kim Do";

export const DIRECCION = {
  calle: 'Calle Parada de la Cigüeña 36',
  codigoPostal: '41806',
  localidad: 'Umbrete',
  provincia: 'Sevilla',
} as const;

/** «Cómo llegar» abre Google Maps en la puerta de la escuela (sin mapa incrustado). */
export const MAPA_ESCUELA = 'https://www.google.com/maps/search/?api=1&query=37.3682568,-6.1607791';

export const TELEFONOS: readonly Telefono[] = [
  { texto: '625 752 354', href: 'tel:+34625752354' },
  { texto: '625 753 952', href: 'tel:+34625753952' },
];

export const CORREO_ESCUELA = 'moiskimdotaekwondo@gmail.com';

/** Un número sin cortes al final de línea (espacios duros): «625 752 354». */
export function telefonoSinCortes(telefono: Telefono): string {
  return telefono.texto.replace(/ /g, '\u00a0');
}
