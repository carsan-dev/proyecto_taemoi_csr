import type { AvisoAcceso } from '../../generales/acceso/acceso-aviso.component';

const DEMASIADOS: AvisoAcceso = { titulo: 'Demasiados intentos.', texto: 'Espera un minuto y vuelve a intentarlo.' };
const SIN_CONEXION = 'Comprueba tu conexión y vuelve a intentarlo.';

interface ErrorHttp {
  status?: number;
  error?: { mensaje?: unknown } | string | null;
}

/** El `mensaje` de nuestra API; nunca un cuerpo de texto o HTML (el de nginx no es para el usuario). */
function mensajeServidor(error: ErrorHttp | null): string {
  const cuerpo = error?.error;
  return cuerpo && typeof cuerpo === 'object' && typeof cuerpo.mensaje === 'string' ? cuerpo.mensaje.trim() : '';
}

/** Error de `POST /api/auth/signin` (`AuthenticationController.signin`). */
export function avisoEntrar(error: ErrorHttp | null): AvisoAcceso {
  const status = error?.status ?? 0;
  switch (status) {
    case 401:
    case 404:
      return { titulo: 'El correo o la contraseña no son correctos.', texto: 'Revisa los dos y vuelve a intentarlo.' };
    case 423: // LoginAttemptServiceImpl: 5 intentos, 15 minutos
      return {
        titulo: 'Cuenta bloqueada durante 15 minutos.',
        texto: 'Ha habido 5 intentos fallidos seguidos. Espera 15 minutos y vuelve a intentarlo.',
      };
    case 429:
      return DEMASIADOS;
    case 403: {
      const mensaje = mensajeServidor(error);
      if (mensaje.toLowerCase().includes('alumnos activos')) {
        return {
          titulo: 'Esta cuenta no tiene alumnos activos.',
          texto: 'No hay alumnos activos asociados a esta cuenta. Si crees que es un error, habla con la escuela.',
        };
      }
      return {
        titulo: 'No puedes entrar con esta cuenta.',
        texto: mensaje || 'Si crees que es un error, habla con la escuela.',
      };
    }
  }
  return status >= 400 && status < 500
    ? { titulo: 'No se ha podido entrar.', texto: 'Revisa tus datos y vuelve a intentarlo.' }
    : { titulo: 'No hemos podido conectar.', texto: SIN_CONEXION };
}

/** Error de `POST /api/auth/register/request`; el 400 trae el motivo (`RegistroServiceImpl.solicitarRegistro`). */
export function avisoRegistro(error: ErrorHttp | null): AvisoAcceso {
  if (error?.status === 400) {
    return {
      titulo: 'No podemos crear la cuenta con esos datos.',
      texto: mensajeServidor(error) || 'Revísalos y vuelve a intentarlo.',
    };
  }
  if (error?.status === 429) {
    return DEMASIADOS;
  }
  return { titulo: 'No hemos podido crear la cuenta.', texto: `${SIN_CONEXION} Tus datos siguen aquí.` };
}

/**
 * Vuelta de Google con error (`OAuth2AuthenticationSuccessHandler`): solo se mira el código. El `message` de la URL lo
 * puede escribir cualquiera y no se enseña. `no_alumno_found` es también «sin escuela» o «sin alumnos activos».
 */
export function avisoGoogle(codigo: unknown): AvisoAcceso {
  return {
    titulo: 'No se ha podido entrar con Google.',
    texto:
      codigo === 'no_alumno_found'
        ? 'No hay ningún alumno activo con el correo de esa cuenta de Google. Si crees que es un error, habla con la escuela.'
        : 'Vuelve a intentarlo o entra con tu correo y tu contraseña.',
  };
}
