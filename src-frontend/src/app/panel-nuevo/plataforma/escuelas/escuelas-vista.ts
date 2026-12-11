import {
  AplicaGrado,
  CambioGrado,
  DeporteEnUso,
  EscuelaConDeportes,
  GradoMolde,
  ResumenCambios,
} from '../../../servicios/plataforma/deportes-plataforma.service';
import { EscuelaPlataforma } from '../../../interfaces/error-plataforma';
import { fecha, plural } from '../../formato/formato-es';
import type { EscuelaUsuario } from '../../selector-escuela/selector-escuela.service';
import { listaConY } from '../deportes/ficha-deporte-vista';

/**
 * Textos de Plataforma › Escuelas (boceto del catálogo común, estados 6-10), sin Angular: el resumen de cambios de la
 * tarjeta, el bloqueo de «Quitar» (d578), la lista de «Revisar y aplicar» y el motivo humano de cada cambio que no se
 * aplica (d583, d585, d591).
 */

/** «4 deportes: Taekwondo, Kickboxing, Pilates y Defensa personal femenina» (estado 6). */
export function textoDeportesEscuela(e: EscuelaConDeportes): string {
  if (!e.deportes.length) return 'Sin deportes';
  return `${plural(e.deportes.length, 'deporte', 'deportes')}: ${listaConY(e.deportes.map((d) => d.nombre))}`;
}

/** Fila de la lista (estado 6 y boceto «Darme acceso»): los deportes y si la cuenta de plataforma ya es propietaria. */
export type FilaEscuela = EscuelaConDeportes & {
  soyPropietario: boolean;
  colorPrimario: string | null;
  /** Origen del logo, con la misma regla que `MarcaPanelService` de la API: subido, heredado o ninguno. */
  logo: EscuelaUsuario['logo'];
};

/** Une la lista de deportes con la de escuelas (`soyPropietario`, color) por id; la que falte en la segunda, sin acceso. */
export function filasEscuelas(deportes: readonly EscuelaConDeportes[], escuelas: readonly EscuelaPlataforma[]): FilaEscuela[] {
  const porId = new Map(escuelas.map((e) => [e.id, e]));
  return deportes.map((d) => {
    const e = porId.get(d.organizacionId);
    const logo: EscuelaUsuario['logo'] = e?.tieneLogo ? 'SUBIDO' : e?.marcaHeredada ? 'LEGADO' : 'NINGUNO';
    return { ...d, soyPropietario: e?.soyPropietario === true, colorPrimario: e?.colorPrimario ?? null, logo };
  });
}

/** Textos del boceto «Darme acceso» (diálogo y avisos). */
export const TEXTOS_ACCESO = {
  titulo: (escuela: string) => `¿Darte acceso a ${escuela}?`,
  mensaje: 'Entrarás como propietario y podrás gestionarlo todo: sedes, grupos, alumnos y cobros.',
  explicacion: 'La escuela te verá en Miembros y en su registro de acciones, y cualquier propietario podrá quitarte el acceso.',
  accion: 'Sí, darme acceso',
  ocupada: 'Dando acceso…',
  hecho: (escuela: string) => `Ya eres propietario de ${escuela}.`,
  entrar: 'Entrar en la escuela',
  fallo: 'No se ha podido darte acceso. Inténtalo otra vez.',
  falloCambio: 'No se ha podido cambiar de escuela. Inténtalo otra vez.',
} as const;

/**
 * La escuela recién abierta, como la pide `SelectorEscuelaService.cambiar`: la lista de escuelas de la cuenta se leyó
 * antes del acceso y no la trae. Se usan el id (el `POST` del cambio) y el nombre, el logo y el color («Entrando en
 * …»); la app se recarga entera después. La lista de plataforma no trae la versión del logo subido: `ahora` la sustituye
 * (solo rompe la caché de la URL; la API sirve el logo vigente sin mirarla).
 */
export function escuelaParaEntrar(
  fila: Pick<FilaEscuela, 'organizacionId' | 'nombre' | 'colorPrimario' | 'logo'>,
  ahora: number = Date.now()
): EscuelaUsuario {
  return {
    id: fila.organizacionId,
    slug: '',
    nombre: fila.nombre,
    roles: ['ROLE_ADMIN'],
    activa: false,
    logo: fila.logo,
    logoVersion: fila.logo === 'SUBIDO' ? ahora : null,
    colorPrimario: fila.colorPrimario,
    numeroSedes: 0,
  };
}

/** «1 grado nuevo, 1 color cambiado y 1 grado quitado.» (estado 7). */
export function textoResumenCambios(r: ResumenCambios): string {
  const partes = [
    r.nuevos ? plural(r.nuevos, 'grado nuevo', 'grados nuevos') : '',
    r.nombres ? plural(r.nombres, 'nombre cambiado', 'nombres cambiados') : '',
    r.ordenes ? plural(r.ordenes, 'grado movido', 'grados movidos') : '',
    r.colores ? plural(r.colores, 'color cambiado', 'colores cambiados') : '',
    r.aplicaA ? `${plural(r.aplicaA, 'cambio', 'cambios')} de a quién aplica` : '',
    r.requiereExamen ? `${plural(r.requiereExamen, 'cambio', 'cambios')} de examen` : '',
    r.quitados ? plural(r.quitados, 'grado quitado', 'grados quitados') : '',
  ].filter(Boolean);
  return partes.length ? `${listaConY(partes)}.` : '';
}

/** Trozos de una frase con negritas, para pintarlos sin `innerHTML`. */
export type Trozo = { texto: string; fuerte?: boolean };

/** Estado 9: «Taekwondo Sierra Sur tiene **248 alumnos activos** y **14 grupos activos** de taekwondo.» */
export function frasesBloqueo(escuela: string, deporte: string, uso: Pick<DeporteEnUso, 'alumnosActivos' | 'grupos'>): {
  situacion: Trozo[];
  salida: string;
} {
  const alumnos = Number(uso.alumnosActivos) || 0;
  const grupos = Number(uso.grupos) || 0;
  const de = deporte.toLocaleLowerCase('es');
  const situacion: Trozo[] = [{ texto: `${escuela} tiene ` }];
  if (alumnos) situacion.push({ texto: plural(alumnos, 'alumno activo', 'alumnos activos'), fuerte: true });
  if (alumnos && grupos) situacion.push({ texto: ' y ' });
  if (grupos) situacion.push({ texto: plural(grupos, 'grupo activo', 'grupos activos'), fuerte: true });
  situacion.push({ texto: ` de ${de}.` });
  let salida: string;
  if (alumnos && grupos) {
    salida = 'Pasa esos alumnos a otro deporte o dalos de baja, y cierra los grupos. Después podrás quitarlo.';
  } else if (alumnos) {
    salida = `Pasa ${alumnos === 1 ? 'ese alumno' : 'esos alumnos'} a otro deporte o ${alumnos === 1 ? 'dalo' : 'dalos'} de baja. Después podrás quitarlo.`;
  } else {
    salida = `Cierra ${grupos === 1 ? 'ese grupo' : 'esos grupos'}. Después podrás quitarlo.`;
  }
  return { situacion, salida };
}

/** Motivo humano de un cambio que no se aplica (códigos de `ComparacionGrados`). */
export function textoMotivo(c: Pick<CambioGrado, 'motivo' | 'conProductos'>): string {
  switch (c.motivo) {
    case 'CON_ALUMNOS':
      return c.conProductos
        ? 'No se aplica mientras haya alumnos en ese grado. Tampoco si tiene productos de examen. Cámbialos de grado y vuelve a sincronizar.'
        : 'No se aplica mientras haya alumnos en ese grado. Cámbialos de grado y vuelve a sincronizar.';
    case 'CON_PRODUCTOS':
      return 'No se aplica mientras el grado tenga productos de examen o recompensas en la escuela. Cuando la escuela los quite, vuelve a sincronizar.';
    case 'CODIGO_OCUPADO':
      return 'No se aplica: la escuela ya tiene un grado con ese código que no viene del catálogo.';
    case 'MESES_NO_APLICABLES':
      return 'No se aplica: la escuela tiene meses en este grado para una edad a la que ya no aplica. Que los vacíe en Escuela › Configuración y vuelve a sincronizar.';
    default:
      return 'No se aplica.';
  }
}

const APLICA: Record<AplicaGrado, string> = {
  TODOS: 'Ambos',
  MENORES: 'Menores',
  ADULTOS: 'Adultos',
  NINGUNO: 'Nadie (no se usa)',
};

function valorCampo(campo: string, valor: string | null): string {
  if (valor === null || valor === '') return '—';
  if (campo === 'aplicaA') return APLICA[valor as AplicaGrado] ?? valor;
  if (campo === 'requiereExamen') return valor === 'true' ? 'sí' : 'no';
  return valor;
}

const ROTULO_CAMPO: Record<string, string> = {
  nombre: 'Nombre',
  orden: 'Posición',
  color1: 'Abajo',
  color2: 'Arriba',
  aplicaA: 'A quién aplica',
  requiereExamen: 'Examen',
};

/** Tipo de la fila: «Grado nuevo», «Color cambiado», «Grado quitado»… */
export function tipoCambio(c: CambioGrado): { texto: string; icono: string; tono: 'bien' | 'peligro' | null } {
  if (c.tipo === 'NUEVO') return { texto: 'Grado nuevo', icono: 'bi-plus-circle', tono: 'bien' };
  if (c.tipo === 'QUITADO') return { texto: 'Grado quitado', icono: 'bi-dash-circle', tono: 'peligro' };
  const tipos = new Set(c.campos.map((x) => (x.campo === 'color1' || x.campo === 'color2' ? 'color' : x.campo)));
  if (tipos.size === 1) {
    const [unico] = [...tipos];
    const textos: Record<string, [string, string]> = {
      color: ['Color cambiado', 'bi-palette'],
      nombre: ['Nombre cambiado', 'bi-pencil'],
      orden: ['Grado movido', 'bi-arrow-down-up'],
      aplicaA: ['A quién aplica cambiado', 'bi-people'],
      requiereExamen: ['Examen cambiado', 'bi-clipboard-check'],
    };
    const [texto, icono] = textos[unico] ?? ['Grado cambiado', 'bi-pencil'];
    return { texto, icono, tono: null };
  }
  return { texto: 'Grado cambiado', icono: 'bi-pencil', tono: null };
}

/** El detalle de la fila: «Después de NEGRO 5º DAN.», «Arriba: #FF0000 → #C8102E.», «6 alumnos tienen este grado.» */
export function detalleCambio(c: CambioGrado): Trozo[] {
  if (c.tipo === 'NUEVO') {
    return [{ texto: c.despuesDe ? `Después de ${c.despuesDe}.` : 'El primero de la lista.' }];
  }
  if (c.tipo === 'QUITADO') {
    if (c.alumnos > 0) {
      return [
        { texto: plural(c.alumnos, 'alumno', 'alumnos'), fuerte: true },
        { texto: c.alumnos === 1 ? ' tiene este grado.' : ' tienen este grado.' },
      ];
    }
    return [{ texto: c.conProductos ? 'Ningún alumno tiene este grado, pero tiene productos de examen.' : 'Ningún alumno tiene este grado.' }];
  }
  const orden = ['nombre', 'orden', 'color1', 'color2', 'aplicaA', 'requiereExamen'];
  return [...c.campos]
    .sort((a, b) => orden.indexOf(a.campo) - orden.indexOf(b.campo))
    .map((x) => ({
      texto: `${ROTULO_CAMPO[x.campo] ?? x.campo}: ${valorCampo(x.campo, x.antes)} → ${valorCampo(x.campo, x.despues)}.`,
    }))
    .reduce<Trozo[]>((acc, t, i) => (i ? [...acc, { texto: ' ' }, t] : [t]), []);
}

/** Colores del cinturón de un cambio: el de ahora en el molde y, en un cambio de color, el de antes en la escuela. */
export function cintosCambio(
  c: CambioGrado,
  molde: ReadonlyMap<number, GradoMolde>
): { antes: { color1: string | null; color2: string | null } | null; despues: { color1: string | null; color2: string | null } | null } {
  const m = c.deporteGradoId !== null ? molde.get(c.deporteGradoId) : undefined;
  if (c.tipo === 'QUITADO' || !m) return { antes: null, despues: null };
  const despues = { color1: m.color1, color2: m.color2 };
  if (c.tipo === 'NUEVO') return { antes: null, despues };
  const c1 = c.campos.find((x) => x.campo === 'color1');
  const c2 = c.campos.find((x) => x.campo === 'color2');
  if (!c1 && !c2) return { antes: null, despues };
  return {
    antes: { color1: c1 ? c1.antes : m.color1, color2: c2 ? c2.antes : m.color2 },
    despues,
  };
}

/** Entradilla del diálogo de revisar (estado 10). */
export function textoRevisar(deporte: string, escuela: string, sincronizadoEn: string | null): string {
  const desde = sincronizadoEn ? ` desde la última vez (${fecha(sincronizadoEn)})` : '';
  return `El catálogo de ${deporte} ha cambiado${desde}. Revisa los cambios antes de aplicarlos a ${escuela}.`;
}

/** «Aplicar 2 cambios»; sin aplicables, «Aplicar». */
export function textoAplicar(n: number): string {
  if (!n) return 'Aplicar';
  return n === 1 ? 'Aplicar 1 cambio' : `Aplicar ${n} cambios`;
}

/** Aviso tras aplicar. */
export function textoAplicado(deporte: string, aplicados: number, noAplicados: number): string {
  const si = aplicados === 1 ? '1 cambio aplicado' : `${aplicados} cambios aplicados`;
  if (!noAplicados) return `${deporte}: ${si}.`;
  const no = noAplicados === 1 ? '1 no se ha aplicado' : `${noAplicados} no se han aplicado`;
  return `${deporte}: ${si}; ${no}.`;
}
