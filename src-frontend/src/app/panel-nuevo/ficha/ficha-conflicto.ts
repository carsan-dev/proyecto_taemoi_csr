import { Observable } from 'rxjs';

import { DatoDePantalla } from '../conflicto/conflicto-edicion.service';
import { mismoTexto } from '../conflicto/igualdad-texto';
import { fecha } from '../formato/formato-es';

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
  /** Falso si lo que se guardaba ya se descartó: entonces ni se pregunta ni se reenvía, solo se avisa. */
  readonly sigue?: () => boolean;
  readonly exito: string;
  /** El aviso si la API no da un motivo. */
  readonly fallo: string;
}

// ------------------------------------------------------------------ datos de la ficha

/** El cuerpo del `PUT` de la ficha, tal como lo arma `FichaAlumnoBase.cuerpoFicha`: siempre con todos los campos. */
export type CuerpoFicha = {
  nombre: string | null;
  apellidos: string | null;
  direccion: string | null;
  /** Las fechas, `AAAA-MM-DD`. */
  fechaNacimiento: string | null;
  nif: string | null;
  email: string | null;
  telefono: string | null;
  telefono2: string | null;
  responsableLegalNombre: string | null;
  responsableLegalNif: string | null;
  autorizacionWeb: boolean | null;
  fechaBaja: string | null;
  observaciones: string;
  tipoTarifa: unknown;
  cuantiaTarifa: unknown;
  rolFamiliar: unknown;
  grupoFamiliar: unknown;
  fechaAlta: string | null;
  fechaAltaInicial: string | null;
};

/** Cuándo la API da por igual un DNI (`NifUtils.normalizeForStorage`): `00000000Z` es «sin DNI»; los guiones cuentan. */
const nifComparable = (nif: string | null): string | null => {
  const limpio = nif?.trim().toUpperCase() || null;
  return limpio === '00000000Z' ? null : limpio;
};

/** Como `TelefonoUtils.normalizar`: sin separadores, y un español sin su prefijo. */
const telefonoComparable = (telefono: string | null): string | null => {
  const limpio = telefono?.replace(/[\s.\-()/]/g, '') || null;
  if (limpio?.startsWith('+34') && limpio.length === 12) {
    return limpio.slice(3);
  }
  return limpio?.startsWith('0034') && limpio.length === 13 ? limpio.slice(4) : limpio;
};

const emailComparable = (email: string | null): string | null => email?.trim().toLowerCase() || null;

const nombreEnUnaLinea = (nombre: string | null): string | null => nombre?.trim().replace(/\s+/g, ' ') || null;

const textoFicha = (
  campo: 'nombre' | 'apellidos' | 'direccion',
  etiqueta: string
): DatoDePantalla<CuerpoFicha> => ({
  clave: campo,
  campos: [campo],
  etiqueta,
  iguales: (a, b) => mismoTexto(a[campo], b[campo]),
  mostrar: (f) => ({ texto: f[campo]?.trim() || 'No establecido' }),
});

const telefonoFicha = (campo: 'telefono' | 'telefono2', etiqueta: string): DatoDePantalla<CuerpoFicha> => ({
  clave: campo,
  campos: [campo],
  etiqueta,
  iguales: (a, b) => telefonoComparable(a[campo]) === telefonoComparable(b[campo]),
  mostrar: (f) => ({ texto: telefonoComparable(f[campo]) ?? 'No establecido' }),
});

/**
 * Todo lo que se edita con «Guardar cambios», también lo de la pestaña Documentos (baja general y autorización web). Un
 * campo nuevo en esas plantillas tiene que estar aquí o, tras un 409, se perdería sin avisar. Las igualdades son las de
 * `DatoFicha`, en la API. `observaciones` no está: tiene su propio guardado.
 */
export const DATOS_FICHA: readonly DatoDePantalla<CuerpoFicha>[] = [
  textoFicha('nombre', 'Nombre'),
  textoFicha('apellidos', 'Apellidos'),
  textoFicha('direccion', 'Dirección'),
  {
    clave: 'fechaNacimiento',
    campos: ['fechaNacimiento'],
    etiqueta: 'Fecha de nacimiento',
    mostrar: (f) => ({ texto: fecha(f.fechaNacimiento) || 'No establecido' }),
  },
  {
    clave: 'nif',
    campos: ['nif'],
    etiqueta: 'DNI',
    iguales: (a, b) => nifComparable(a.nif) === nifComparable(b.nif),
    mostrar: (f) => ({ texto: nifComparable(f.nif) ?? 'No establecido' }),
  },
  {
    clave: 'email',
    campos: ['email'],
    etiqueta: 'Email',
    iguales: (a, b) => emailComparable(a.email) === emailComparable(b.email),
    mostrar: (f) => ({ texto: f.email?.trim() || 'No establecido' }),
  },
  telefonoFicha('telefono', 'Teléfono principal'),
  telefonoFicha('telefono2', 'Teléfono secundario'),
  {
    // Un solo dato: por separado se mezclaría el nombre de una persona con el DNI de otra.
    clave: 'responsableLegal',
    campos: ['responsableLegalNombre', 'responsableLegalNif'],
    etiqueta: 'Responsable legal',
    iguales: (a, b) =>
      nombreEnUnaLinea(a.responsableLegalNombre) === nombreEnUnaLinea(b.responsableLegalNombre) &&
      nifComparable(a.responsableLegalNif) === nifComparable(b.responsableLegalNif),
    mostrar: (f) => {
      const nombre = nombreEnUnaLinea(f.responsableLegalNombre);
      const nif = nifComparable(f.responsableLegalNif);
      return { texto: nombre || nif ? `${nombre ?? 'Sin nombre'} · ${nif ?? 'Sin DNI/NIE'}` : 'No establecido' };
    },
  },
  {
    clave: 'fechaBaja',
    campos: ['fechaBaja'],
    etiqueta: 'Baja general',
    mostrar: (f) => ({ texto: fecha(f.fechaBaja) || 'No establecida' }),
  },
  {
    clave: 'autorizacionWeb',
    campos: ['autorizacionWeb'],
    etiqueta: 'Autorización web',
    // Para la API, sin indicar no es lo mismo que «No».
    mostrar: (f) => ({ texto: f.autorizacionWeb === true ? 'Sí' : f.autorizacionWeb === false ? 'No' : 'Sin indicar' }),
  },
];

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
