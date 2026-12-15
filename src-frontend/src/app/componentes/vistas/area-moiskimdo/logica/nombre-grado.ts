/**
 * Nombre de un grado del catálogo como lo escribe el boceto del área («Amarillo», «Blanco-amarillo», «Negro 1.º DAN»).
 * El catálogo de Moiskimdo los da en MAYÚSCULAS («AMARILLO», «MARRÓN-NEGRO 1º PUM») y el de otros puede venir con
 * cada palabra en mayúscula («Negro-1-Dan»): todo va en minúscula salvo la inicial y las siglas DAN y PUM. Se respeta
 * el resto del texto (ordinales, guiones); los espacios sobrantes y los de alrededor de «/» se quitan.
 */
export function nombreGradoArea(nombre: string | null | undefined): string {
  const enFrase = nombreGradoEnFrase(nombre);
  return enFrase ? enFrase.charAt(0).toLocaleUpperCase('es') + enFrase.slice(1) : '';
}

/** El mismo nombre dentro de una frase, con la inicial en minúscula, para ir tras «cinturón»: «verde», «negro 1º DAN». */
export function nombreGradoEnFrase(nombre: string | null | undefined): string {
  return (nombre ?? '')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('es')
    .replace(/(^|[^\p{L}])(dan|pum)(?![\p{L}])/gu, (_t, antes: string, sigla: string) => antes + sigla.toUpperCase());
}
