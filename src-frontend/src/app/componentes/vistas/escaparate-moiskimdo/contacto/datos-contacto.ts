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

/**
 * «Cómo llegar» abre la ficha de la escuela en Google Maps (sin mapa incrustado): su CID, el de la ficha de las
 * reseñas (0x8db196e36ecfe0ff), con nombre, reseñas y la ruta hasta la puerta.
 */
export const MAPA_ESCUELA = 'https://maps.google.com/?cid=10210107733786484991';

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

/** Quién atiende una página concreta cuando no es la escuela en general: su teléfono y su número de WhatsApp. */
export interface ContactoPagina {
  readonly telefono: Telefono;
  /** Formato internacional sin «+». */
  readonly whatsapp: string;
}

/** El contacto general de la escuela (el primer teléfono y el WhatsApp de siempre). */
export const CONTACTO_ESCUELA: ContactoPagina = { telefono: TELEFONOS[0], whatsapp: WHATSAPP_ESCUELA };

/** Acondicionamiento físico lo lleva solo Moisés Sánchez Román: todo el contacto de su página va a su número. */
export const CONTACTO_ACONDICIONAMIENTO: ContactoPagina = {
  telefono: { texto: '695 61 30 28', href: 'tel:+34695613028' },
  whatsapp: '34695613028',
};

/** Contacto propio de las disciplinas que no atiende la escuela en general (por clave de disciplina). */
const CONTACTO_POR_DISCIPLINA: Readonly<Record<string, ContactoPagina>> = {
  acondicionamiento: CONTACTO_ACONDICIONAMIENTO,
};

export function contactoDeDisciplina(clave: string): ContactoPagina {
  return CONTACTO_POR_DISCIPLINA[clave] ?? CONTACTO_ESCUELA;
}

/** Enlace oficial de WhatsApp (`wa.me`), con el mensaje ya escrito si lo hay y el número de la escuela salvo que se dé otro. */
export function enlaceWhatsApp(mensaje?: string, numero: string = WHATSAPP_ESCUELA): string {
  const base = `https://wa.me/${numero}`;
  return mensaje ? `${base}?text=${encodeURIComponent(mensaje)}` : base;
}
