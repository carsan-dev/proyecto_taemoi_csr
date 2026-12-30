import { Observable } from 'rxjs';

import { DatoDePantalla } from '../conflicto/conflicto-edicion.service';
import { mismoTexto } from '../conflicto/igualdad-texto';

/**
 * Lo que cada guardado de la ficha pone de su parte cuando otra persona cambió lo mismo (pieza 5). El envío, el 409, la
 * ventana y los avisos los lleva `FichaAlumnoBase.guardarPreguntando`, igual para todos.
 */
export interface GuardadoDeFicha<T extends object> {
  /** De quién son los datos: se fija al pulsar. */
  readonly id: number;
  /** Lo que se leyó de la API, sin lo escrito. */
  readonly leido: T;
  /** Lo que se guarda en esta pulsación. */
  readonly mio: T;
  /** Todos los datos que se dejan editar, en el orden de la pantalla: uno que falte se pierde sin avisar. */
  readonly datos: readonly DatoDePantalla<T>[];
  /** Los mismos campos de `leido`, sacados de una lectura de `GET /alumnos/{id}`. */
  readonly deLectura: (ficha: any) => T;
  /** El `PUT`, con `antes` como lo leído. Sirve para el primer envío y para el reenvío. */
  readonly enviar: (valores: T, antes: T) => Observable<unknown>;
  /** Pone o quita el «Guardando…» de su botón. No se llama si ya se ve a otro alumno. */
  readonly ocupar: (ocupado: boolean) => void;
  /**
   * Lo que hay en la API al acabar: lo guardado, o lo de la otra persona si se eligió. El aviso de éxito ya está dado (o
   * no toca). También se llama si ya se ve a otro alumno o la ficha se ha releído: compruébalo antes de tocar la pantalla.
   */
  readonly alQuedar: (valores: T) => void;
  readonly exito: string;
  /** El aviso si la API no da un motivo. */
  readonly fallo: string;
}

// ------------------------------------------------------------------ observaciones

export interface ObservacionesFicha {
  observaciones: string;
}

/** Las observaciones de una lectura; sin ellas, vacías. */
export const observacionesDe = (ficha: { observaciones?: string | null }): ObservacionesFicha => ({
  observaciones: ficha.observaciones ?? '',
});

export const DATOS_OBSERVACIONES: readonly DatoDePantalla<ObservacionesFicha>[] = [
  {
    clave: 'observaciones',
    campos: ['observaciones'],
    etiqueta: 'Observaciones',
    iguales: (a, b) => mismoTexto(a.observaciones, b.observaciones),
    mostrar: (f) => ({ texto: f.observaciones.trim() || 'Sin observaciones', largo: true }),
  },
];
