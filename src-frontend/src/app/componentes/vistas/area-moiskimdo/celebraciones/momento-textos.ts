import { nombreGradoEnFrase } from '../logica/nombre-grado';
import { Celebracion, textoCumpleanos } from './celebraciones';

/** A quién se habla: el nombre corto de la persona y si la cuenta es la suya. */
export interface PersonaCelebrada {
  readonly nombre: string;
  readonly propia: boolean;
}

export interface TextosMomento {
  readonly titulo: string;
  /** Segunda línea; vacía si no hay («has pasado de…» sin cinturón anterior). */
  readonly sub: string;
  readonly boton: string;
}

/** Los textos del boceto: en segunda persona a la propia alumna y en tercera a su familia. Ninguno lleva género. */
export function textosMomento(c: Celebracion, { nombre, propia }: PersonaCelebrada): TextosMomento {
  if (c.tipo === 'CUMPLEANOS') return { titulo: textoCumpleanos(nombre, propia), sub: '', boton: 'Gracias, Maki' };
  const nuevo = nombreGradoEnFrase(c.nuevo.nombre);
  const viejo = c.viejo ? nombreGradoEnFrase(c.viejo.nombre) : '';
  const deA = `pasado de ${viejo} a ${nuevo}`;
  return {
    titulo: propia || !nombre ? `¡Cinturón ${nuevo}!` : `¡${nombre} ya es cinturón ${nuevo}!`,
    sub: !viejo ? '' : !propia ? `Ha ${deA}` : nombre ? `${nombre}, has ${deA}` : `Has ${deA}`,
    boton: 'Seguir',
  };
}
