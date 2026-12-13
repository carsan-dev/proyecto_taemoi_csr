import { MEDIAS_COMPLETAS, textoApto, textoListo } from './rallas-textos';

/**
 * «Tiempo» y «Apto/Apta» (o «Listo/Lista» con las 10 medias sin apto) bajo el grado, en las cards de Alumnos (D1 de
 * `boceto-cumple-tiempo-tarjetas.html`) y en la lista de «Mis grupos» (`boceto-mis-grupos-tiempo-apto.html`). La línea
 * solo sale con al menos uno cumplido.
 */
export interface RequisitosGrado {
  tiempo: boolean;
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
  const examen = apto ? 'si' : lista ? 'lista' : 'no';
  const listo = textoListo(genero);
  const sentidoExamen =
    examen === 'si' ? `${textoApto(genero)} para examen` : examen === 'lista' ? `${listo.toLowerCase()}, sin apto` : 'sin apto';
  return {
    tiempo,
    examen,
    textoExamen: examen === 'lista' ? listo.split(' ')[0] : etiquetaApto(genero),
    completos: tiempo && apto,
    textoOculto: `Para pasar de grado: ${tiempo ? 'tiempo cumplido' : 'tiempo sin cumplir'}; ${sentidoExamen}.`,
  };
}
