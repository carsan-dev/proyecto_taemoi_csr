import type { AvisoAcceso } from './acceso-aviso.component';

/** Lectura de los errores de la API y avisos que repiten varias pantallas de acceso. */
export interface ErrorHttp {
  status?: number;
  error?: { mensaje?: unknown } | string | null;
}

export const SIN_CONEXION = 'Comprueba tu conexión y vuelve a intentarlo.';
export const DEMASIADOS: AvisoAcceso = { titulo: 'Demasiados intentos.', texto: 'Espera un minuto y vuelve a intentarlo.' };

/** El `mensaje` de nuestra API; nunca un cuerpo de texto o HTML (el de nginx no es para el usuario). */
export function mensajeServidor(error: ErrorHttp | null): string {
  const cuerpo = error?.error;
  return cuerpo && typeof cuerpo === 'object' && typeof cuerpo.mensaje === 'string' ? cuerpo.mensaje.trim() : '';
}

/** Texto de una pantalla de resultado que se puede reintentar: el 429 se distingue de la red y los 5xx. */
export function textoReintentar(error: ErrorHttp | null): string {
  return error?.status === 429 ? `${DEMASIADOS.titulo} ${DEMASIADOS.texto}` : SIN_CONEXION;
}

/**
 * ¿El 400 dice que el enlace del correo ya no vale (caducado, usado o desconocido)? «Token invalido o caducado.»
 * (`PasswordResetServiceImpl`) y «El enlace ha caducado o ya se usó…» (`InvitacionService`). El otro 400 de esas rutas
 * es el de las reglas de la contraseña (`PasswordResetUpdateRequest`), que llega sin `mensaje`.
 */
export function esEnlaceCaducado(error: ErrorHttp | null): boolean {
  return error?.status === 400 && /caducado/i.test(mensajeServidor(error));
}

/** Aviso de un fallo al guardar una contraseña nueva, con el enlace todavía válido. */
export function avisoNuevaContrasena(error: ErrorHttp | null, titulo: string, texto: string): AvisoAcceso {
  switch (error?.status) {
    case 429:
      return DEMASIADOS;
    case 400:
      return { titulo, texto: 'Revisa que la contraseña cumpla todo lo de la lista y vuelve a intentarlo.' };
    default:
      return { titulo, texto };
  }
}
