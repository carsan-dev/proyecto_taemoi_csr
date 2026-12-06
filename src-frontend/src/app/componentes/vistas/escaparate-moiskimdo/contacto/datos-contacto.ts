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

/** Número de WhatsApp de la escuela, en formato internacional sin «+» (el de la página de siempre). */
export const WHATSAPP_ESCUELA = '34625752354';

/** Mensaje ya escrito al abrir WhatsApp desde cualquier página que no es de un deporte. */
export const MENSAJE_WHATSAPP_GENERICO = `Hola, quiero información sobre las clases de ${NOMBRE_ESCUELA}.`;

/**
 * Mensaje ya escrito desde la página de un deporte. Los nombres con marca propia («Kickboxing Light», «Pilates Balance»)
 * se quedan como son; el resto va en minúscula dentro de la frase («taekwondo», «acondicionamiento físico»).
 */
export function mensajeWhatsAppDeporte(nombre: string): string {
  const conMarca = /\s\p{Lu}/u.test(nombre);
  const enFrase = conMarca ? nombre : nombre.charAt(0).toLowerCase() + nombre.slice(1);
  return `Hola, quiero información sobre ${enFrase}.`;
}

/** Enlace oficial de WhatsApp (`wa.me`), con el mensaje ya escrito si lo hay. */
export function enlaceWhatsApp(mensaje?: string): string {
  const base = `https://wa.me/${WHATSAPP_ESCUELA}`;
  return mensaje ? `${base}?text=${encodeURIComponent(mensaje)}` : base;
}
