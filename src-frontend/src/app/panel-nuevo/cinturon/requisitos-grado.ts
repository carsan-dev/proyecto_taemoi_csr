import { MEDIAS_COMPLETAS, textoApto, textoListo } from './rallas-textos';

/**
 * «Tiempo» y «Apto/Apta» (o «Listo/Lista» con las 10 medias sin apto) bajo el grado, en las cards de Alumnos (D1 de
 * `boceto-cumple-tiempo-tarjetas.html`) y en la lista de «Mis grupos» (`boceto-mis-grupos-tiempo-apto.html`): ahí la línea
 * solo sale con al menos uno cumplido. La hoja de rayas (`boceto-hoja-rayas-tiempo-apto.html`) usa `requisitosHoja`.
 */
export interface RequisitosGrado {
  /** `null`: no se sabe; no se pinta. */
  tiempo: boolean | null;
  /** `si`: apto; `lista`: 10 medias sin apto; `no`: pendiente. */
  examen: 'si' | 'lista' | 'no';
  textoExamen: string;
  /** Tiempo y apto: el grado pasa a peso 600. */
  completos: boolean;
  /** Para el lector: «Para pasar de grado: tiempo cumplido; apta para examen.». */
  textoOculto: string;
}

/** «Apta» o «Apto», con mayúscula inicial. */
export function etiquetaApto(genero: string | null | undefined): string {
  const texto = textoApto(genero);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Solo para una disciplina con grado. Null sin ningún requisito cumplido (ni «Listo»); sin línea se lee «aún nada». */
export function requisitosGrado(
  tiempo: boolean, apto: boolean, medias: number | null, genero: string | null | undefined
): RequisitosGrado | null {
  const lista = !apto && medias === MEDIAS_COMPLETAS;
  if (!tiempo && !apto && !lista) {
    return null;
  }
  return componer(tiempo, apto ? 'si' : lista ? 'lista' : 'no', genero);
}

/**
 * En la cabecera de la hoja de rayas: siempre sale, aunque no cumpla nada (los pasos no se mueven al dar rayas), y nunca
 * dice «Listo/Lista»: las rayas ya están a la vista, así que «Apto/Apta» sigue vacío hasta que lo sea. Sin el dato del
 * tiempo (`null`), solo el apto.
 */
export function requisitosHoja(
  tiempo: boolean | null | undefined, apto: boolean, genero: string | null | undefined
): RequisitosGrado {
  return componer(tiempo ?? null, apto ? 'si' : 'no', genero);
}

function componer(
  tiempo: boolean | null, examen: RequisitosGrado['examen'], genero: string | null | undefined
): RequisitosGrado {
  const listo = textoListo(genero);
  const sentidoExamen =
    examen === 'si' ? `${textoApto(genero)} para examen` : examen === 'lista' ? `${listo.toLowerCase()}, sin apto` : 'sin apto';
  return {
    tiempo,
    examen,
    textoExamen: examen === 'lista' ? listo.split(' ')[0] : etiquetaApto(genero),
    completos: tiempo === true && examen === 'si',
    textoOculto: `Para pasar de grado: ${tiempo === null ? '' : tiempo ? 'tiempo cumplido; ' : 'tiempo sin cumplir; '}${sentidoExamen}.`,
  };
}
