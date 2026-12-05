import { retosDiariosDisciplina } from '../../../../features/catalogo/legado-taemoi-retos';
import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';
import { RetoDiarioInfo } from '../../../../interfaces/reto-diario-info';

/**
 * Reto de hoy y su ayuda «¿Cómo se hace?» del área de Moiskimdo.
 *
 * COPIA EXACTA de `vista-principal-user.component.ts` (`getRetoDiarioSegunFecha` y sus deterministas, lista general,
 * `construirRetoDiarioInfo` y sus `obtener…RetoDiario`): el reto de cada alumno se calcula en el navegador (día de
 * Europe/Madrid + alumno + hash), así que cualquier cambio aquí cambiaría el reto del día al pasar de la vista vieja a
 * la nueva. El spec de paridad lo compara con el componente viejo. La única diferencia buscada es el volumen de «Si te
 * cuesta»: con 1, la unidad va en singular («1 serie», regla de número del área; el boceto fase3-bloque1 lo pide).
 */

export type RetoDiarioCategoria = 'TECNICA' | 'FUERZA_CONTROL' | 'MOVILIDAD_RESPIRACION' | 'GENERAL';

/** Retos generales (vista-principal-user.component.ts, `retosDiariosGenerales`). El orden importa: no tocar. */
export const RETOS_DIARIOS_GENERALES: readonly string[] = [
  'Movilidad de cadera y tobillo: 5 minutos',
  'Plancha frontal: 3 series de 30 segundos',
  'Plancha lateral: 3 series de 20 segundos por lado',
  'Sentadillas controladas: 20 repeticiones',
  'Respiración nasal y postura: 2 minutos',
  'Puente de glúteo: 3 series de 10 repeticiones',
  'Estiramientos de piernas: 5 minutos',
  'Elevaciones de gemelos: 3 series de 12 repeticiones',
  'Zancadas alternas: 2 series de 12 repeticiones',
  'Guardia y desplazamientos suaves: 3 minutos',
  'Rotaciones torácicas: 3 series de 12 repeticiones por lado',
  'Sentadilla isométrica en pared: 2 series de 45 segundos',
  'Movilidad de hombros y escápulas: 4 minutos',
  'Bird-dog: 3 series de 12 repeticiones por lado',
  'Peso muerto a una pierna sin carga: 2 series de 12 repeticiones por lado',
  'Activación de tobillos y pies: 3 minutos',
  'Flexiones inclinadas: 2 series de 10 repeticiones',
  'Estiramiento de cadena posterior: 4 minutos',
];

/** Probabilidad de que el reto del día salga de los del deporte y no de los generales. */
export const PROBABILIDAD_RETO_DEPORTE = 0.75;

/** Zona del día del reto: cambia a medianoche de Madrid, esté donde esté el navegador. */
export const ZONA_RETO_DIARIO = 'Europe/Madrid';

const formateadorFechaReto = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONA_RETO_DIARIO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
  hourCycle: 'h23',
});

/** Inscripciones del alumno: solo cuentan el código del deporte y si está activa. */
export type DeporteReto = Pick<AlumnoDeporteDTO, 'deporte' | 'activo'>;

/**
 * Texto del reto del día para el alumno. `ahora` entra por parámetro (nunca la hora implícita). `legado` es
 * `CatalogoService.esLegadoTaemoi()`: en el área de Moiskimdo, siempre `true`.
 */
export function retoDiarioSegunFecha(
  ahora: Date,
  alumnoId: number | null | undefined,
  deportes: readonly DeporteReto[] | null | undefined,
  legado: boolean
): string {
  const retosGenerales = [...RETOS_DIARIOS_GENERALES];
  const retosDeporte = retosDiariosPorDeporteActivo(deportes, legado);
  if (retosGenerales.length === 0 && retosDeporte.length === 0) {
    return '5 min de movilidad suave';
  }

  const alumnoIdNormalizado = normalizarAlumnoIdReto(alumnoId);
  const usaRetoDeporte = debeUsarRetoDeporte(ahora, alumnoIdNormalizado, retosDeporte.length > 0);
  const retosCandidatos = usaRetoDeporte ? retosDeporte : retosGenerales.length > 0 ? retosGenerales : retosDeporte;
  const index = obtenerIndiceDeterminista(ahora, alumnoIdNormalizado, retosCandidatos.length, 'item');
  return retosCandidatos[index];
}

function debeUsarRetoDeporte(fecha: Date, alumnoId: number, hayRetosDeporte: boolean): boolean {
  if (!hayRetosDeporte) {
    return false;
  }
  const valorDeterminista = obtenerValorDeterminista(fecha, alumnoId, 'pool');
  return valorDeterminista < PROBABILIDAD_RETO_DEPORTE;
}

/** Retos de los deportes activos, por código de deporte en orden alfabético y sin repetir deporte. */
export function retosDiariosPorDeporteActivo(
  deportes: readonly DeporteReto[] | null | undefined,
  legado: boolean
): string[] {
  const retos: string[] = [];
  const deportesActivos = Array.from(
    new Set(
      (deportes ?? [])
        .filter((deporteItem) => deporteItem?.activo !== false)
        .map((deporteItem) => normalizarClaveDeporteReto(deporteItem?.deporte))
        .filter((deporte) => deporte.length > 0)
    )
  ).sort();

  deportesActivos.forEach((deporte) => {
    const retosDeporte = retosDiariosDisciplina(legado, deporte);
    if (retosDeporte.length > 0) {
      retos.push(...retosDeporte);
    }
  });

  return retos;
}

function normalizarClaveDeporteReto(deporte: unknown): string {
  return String(deporte ?? '').trim().toUpperCase();
}

function normalizarAlumnoIdReto(alumnoId: number | null | undefined): number {
  const candidato = Number(alumnoId ?? 0);
  return Number.isInteger(candidato) && candidato > 0 ? candidato : 0;
}

function obtenerIndiceDeterminista(fecha: Date, alumnoId: number, longitud: number, canal: string): number {
  if (!Number.isFinite(longitud) || longitud <= 0) {
    return 0;
  }
  const valor = obtenerValorDeterminista(fecha, alumnoId, canal);
  return Math.min(longitud - 1, Math.floor(valor * longitud));
}

function obtenerValorDeterminista(fecha: Date, alumnoId: number, canal: string): number {
  const fechaClave = claveFechaReto(fecha);
  const clave = `${alumnoId}|${fechaClave}|${canal}`;
  const hash = hashDeterminista(clave);
  return hash / 4_294_967_296;
}

/** Día del reto («2027-01-11») en Europe/Madrid. */
export function claveFechaReto(fecha: Date): string {
  const partes = formateadorFechaReto.formatToParts(fecha);
  const leerParte = (tipo: string): number => {
    const valor = partes.find((parte) => parte.type === tipo)?.value;
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : 0;
  };
  const mes = String(leerParte('month')).padStart(2, '0');
  const dia = String(leerParte('day')).padStart(2, '0');
  return `${leerParte('year')}-${mes}-${dia}`;
}

function hashDeterminista(valor: string): number {
  let hash = 2_169_136_261;
  for (let i = 0; i < valor.length; i += 1) {
    hash ^= valor.charCodeAt(i);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

// ---------------------------------------------------------------------------------------------
// «¿Cómo se hace?»
// ---------------------------------------------------------------------------------------------

/** Ficha de ayuda del reto: título y volumen partidos del texto («Título: volumen»), categoría y sus textos. */
export function construirRetoDiarioInfo(reto: string): RetoDiarioInfo {
  const retoLimpio = (reto || '').trim();
  const { titulo, volumen } = tituloYVolumenReto(retoLimpio);
  const categoria = categoriaRetoDiario(titulo);

  return {
    titulo,
    volumen,
    objetivo: obtenerObjetivoRetoDiario(categoria),
    versionFacil: obtenerVersionFacilRetoDiario(categoria, volumen),
    criterioCompletado: obtenerCriterioCompletadoRetoDiario(categoria, volumen),
    pasosPrevios: obtenerPasosPreviosRetoDiario(categoria),
    pasos: obtenerPasosRetoDiario(categoria, titulo, volumen),
    tecnicaClave: obtenerTecnicaClaveRetoDiario(categoria, titulo),
    erroresComunes: obtenerErroresComunesRetoDiario(categoria),
    seguridad: obtenerMensajeSeguridadRetoDiario(categoria),
  };
}

export function tituloYVolumenReto(reto: string): { titulo: string; volumen: string } {
  const fallback = {
    titulo: 'Movilidad suave',
    volumen: '5 minutos',
  };

  if (!reto) {
    return fallback;
  }

  const separador = reto.indexOf(':');
  if (separador < 0) {
    return {
      titulo: reto.trim() || fallback.titulo,
      volumen: fallback.volumen,
    };
  }

  const titulo = reto.slice(0, separador).trim();
  const volumen = reto.slice(separador + 1).trim();
  return {
    titulo: titulo || fallback.titulo,
    volumen: volumen || fallback.volumen,
  };
}

export function categoriaRetoDiario(titulo: string): RetoDiarioCategoria {
  const valor = normalizarTexto(titulo);
  const incluyeAlguno = (tokens: string[]): boolean => tokens.some((token) => valor.includes(token));

  if (
    incluyeAlguno([
      'chagi', 'jab', 'cross', 'hook', 'uppercut', 'kick', 'teep', 'guardia', 'bloque', 'desplazamiento',
      'sombra', 'rodillazo', 'palm strike', 'agarre', 'escape', 'contraataque',
    ])
  ) {
    return 'TECNICA';
  }

  if (
    incluyeAlguno(['movilidad', 'estiramiento', 'rotaciones', 'respiracion', 'cat-cow', 'roll down', 'apertura', 'articulacion'])
  ) {
    return 'MOVILIDAD_RESPIRACION';
  }

  if (
    incluyeAlguno([
      'plancha', 'sentadilla', 'zancadas', 'puente', 'bird-dog', 'dead bug', 'core', 'equilibrio',
      'flexiones', 'gemelos', 'peso muerto', 'hundred', 'clam shell', 'swimming', 'elevacion',
    ])
  ) {
    return 'FUERZA_CONTROL';
  }

  return 'GENERAL';
}

function obtenerObjetivoRetoDiario(categoria: RetoDiarioCategoria): string {
  if (categoria === 'TECNICA') {
    return 'Mejorar la técnica para rendir más en clase con menos esfuerzo.';
  }
  if (categoria === 'MOVILIDAD_RESPIRACION') {
    return 'Ganar movilidad y respirar mejor para moverte sin rigidez.';
  }
  if (categoria === 'FUERZA_CONTROL') {
    return 'Desarrollar fuerza útil y estabilidad para proteger articulaciones.';
  }
  return 'Mantener el hábito diario y activar el cuerpo con buena técnica.';
}

function obtenerVersionFacilRetoDiario(categoria: RetoDiarioCategoria, volumen: string): string {
  const volumenFacil = volumenAdaptado(volumen, 0.6);

  if (categoria === 'TECNICA') {
    return `Haz ${volumenFacil}, a velocidad lenta, y para 45-60 segundos entre series.`;
  }
  if (categoria === 'MOVILIDAD_RESPIRACION') {
    return `Haz ${volumenFacil} y trabaja solo en un rango cómodo, sin dolor.`;
  }
  if (categoria === 'FUERZA_CONTROL') {
    return `Haz ${volumenFacil}, con apoyo extra si hace falta, y descanso largo entre series.`;
  }
  return `Haz ${volumenFacil} a ritmo suave. Si dudas, reduce repeticiones antes que técnica.`;
}

function obtenerCriterioCompletadoRetoDiario(categoria: RetoDiarioCategoria, volumen: string): string {
  if (categoria === 'TECNICA') {
    return `Se completa al terminar ${volumen}, manteniendo equilibrio y guardia en la mayoría de repeticiones.`;
  }
  if (categoria === 'MOVILIDAD_RESPIRACION') {
    return `Se completa al mantener ${volumen} con respiración controlada y sin molestias agudas.`;
  }
  if (categoria === 'FUERZA_CONTROL') {
    return `Se completa al terminar ${volumen} sin perder postura ni compensar con movimientos bruscos.`;
  }
  return `Se completa al finalizar ${volumen} con ritmo continuo y técnica limpia.`;
}

function obtenerPasosPreviosRetoDiario(categoria: RetoDiarioCategoria): string[] {
  const pasos = [
    'Prepara un espacio de al menos 2 metros y retira objetos que molesten.',
    'Haz 2-3 minutos de calentamiento suave: tobillos, cadera, hombros y cuello.',
    'Ten agua y un temporizador a mano para respetar descansos.',
  ];

  if (categoria === 'MOVILIDAD_RESPIRACION') {
    pasos[2] = 'Empieza con 3 respiraciones profundas para bajar tensión antes del ejercicio.';
  }

  return pasos;
}

function obtenerPasosRetoDiario(categoria: RetoDiarioCategoria, titulo: string, volumen: string): string[] {
  if (categoria === 'TECNICA') {
    return [
      `Colócate en postura base y empieza "${titulo}" siguiendo ${volumen}.`,
      'Haz cada repetición lenta al principio, priorizando control y equilibrio.',
      'Tras cada serie, descansa 30-45 segundos sin bajar del todo la concentración.',
      'Si pierdes forma, reduce velocidad o repeticiones antes de continuar.',
      'Termina con 1 minuto de respiración y movilidad suave.',
    ];
  }

  if (categoria === 'MOVILIDAD_RESPIRACION') {
    return [
      `Realiza "${titulo}" durante ${volumen}, en rango cómodo y sin dolor.`,
      'Inhala por nariz al preparar el movimiento y exhala al avanzar.',
      'Mantén ritmo continuo, sin rebotes ni tirones.',
      'Si notas bloqueo, reduce amplitud y aumenta control.',
      'Acaba con 30 segundos de respiración tranquila.',
    ];
  }

  if (categoria === 'FUERZA_CONTROL') {
    return [
      `Activa abdomen y glúteos, y completa "${titulo}" con ${volumen}.`,
      'Usa un ritmo controlado: baja en 2 segundos y sube en 1 segundo.',
      'Mantén cuello relajado y espalda estable durante toda la serie.',
      'Descansa 45-60 segundos y reinicia cuando recuperes control.',
      'Si no puedes mantener forma, reduce rango o repeticiones.',
    ];
  }

  return [
    `Realiza "${titulo}" respetando ${volumen}.`,
    'Mantén una velocidad constante y postura estable.',
    'Haz pausas cortas para recuperar si lo necesitas.',
    'Prioriza siempre calidad de movimiento sobre cantidad.',
    'Cierra con estiramiento ligero de 1 minuto.',
  ];
}

function obtenerTecnicaClaveRetoDiario(categoria: RetoDiarioCategoria, titulo: string): string[] {
  const baseTecnica = obtenerTecnicaBasePorCategoria(categoria);
  const tecnicaEspecifica = obtenerTecnicaEspecificaPorTitulo(titulo);
  return [...tecnicaEspecifica, ...baseTecnica];
}

function obtenerTecnicaBasePorCategoria(categoria: RetoDiarioCategoria): string[] {
  if (categoria === 'TECNICA') {
    return ['Mantén la guardia activa en todo momento.', 'Controla la vuelta al punto inicial, no solo la acción principal.'];
  }
  if (categoria === 'MOVILIDAD_RESPIRACION') {
    return ['Busca una sensación de apertura, nunca dolor punzante.', 'Coordina movimiento y respiración para evitar tensiones.'];
  }
  if (categoria === 'FUERZA_CONTROL') {
    return ['Mantén abdomen activo para estabilizar la zona lumbar.', 'La repetición cuenta solo si se hace con buena alineación.'];
  }
  return ['Postura estable y respiración continua de principio a fin.', 'Mejor pocas repeticiones buenas que muchas con mala forma.'];
}

function obtenerTecnicaEspecificaPorTitulo(titulo: string): string[] {
  const valor = normalizarTexto(titulo);

  if (valor.includes('chagi')) {
    return ['Primero sube rodilla, después extiende la pierna.', 'Gira el pie de apoyo para proteger rodilla y cadera.'];
  }
  if (valor.includes('jab') || valor.includes('cross') || valor.includes('hook') || valor.includes('uppercut')) {
    return ['Golpea y recoge la mano rápido para volver a guardia.', 'Gira cadera y hombro, no lances solo el brazo.'];
  }
  if (valor.includes('agarre') || valor.includes('escape') || valor.includes('palm strike')) {
    return [
      'Prioriza crear espacio y salir a una zona segura.',
      'Acompaña el movimiento con paso lateral para no quedarte en línea.',
    ];
  }
  if (valor.includes('rodillazo')) {
    return ['Empuja cadera hacia delante al elevar la rodilla.', 'Mantén tronco firme y manos protegiendo la cara.'];
  }
  if (valor.includes('plancha')) {
    return [
      'Alinea hombros, cadera y tobillos en una sola línea.',
      'Aprieta abdomen y glúteos para evitar hundir la zona lumbar.',
    ];
  }
  if (valor.includes('sentadilla') || valor.includes('zancada')) {
    return [
      'Rodillas apuntando hacia la misma dirección que los pies.',
      'Apoya bien toda la planta del pie y evita colapsar hacia dentro.',
    ];
  }
  if (valor.includes('dead bug') || valor.includes('bird-dog') || valor.includes('hundred') || valor.includes('cat-cow')) {
    return ['Exhala durante el esfuerzo e inhala al volver.', 'Mantén control del abdomen durante todo el movimiento.'];
  }

  return ['Movimiento controlado, respiración fluida y postura estable.'];
}

function obtenerErroresComunesRetoDiario(categoria: RetoDiarioCategoria): string[] {
  if (categoria === 'TECNICA') {
    return [
      'Ir demasiado rápido y perder postura en la segunda mitad.',
      'Bajar las manos después de cada técnica.',
      'No respetar descansos y llegar sin control a las últimas series.',
    ];
  }
  if (categoria === 'MOVILIDAD_RESPIRACION') {
    return ['Rebotar para forzar amplitud.', 'Aguantar la respiración cuando cuesta.', 'Confundir tensión normal con dolor agudo.'];
  }
  if (categoria === 'FUERZA_CONTROL') {
    return [
      'Compensar con cuello o espalda al fatigarte.',
      'Contar repeticiones incompletas.',
      'Reducir demasiado el descanso y perder calidad.',
    ];
  }

  return ['Priorizar cantidad sobre técnica.', 'Empezar sin calentamiento previo.', 'Ignorar señales de dolor agudo.'];
}

function obtenerMensajeSeguridadRetoDiario(categoria: RetoDiarioCategoria): string {
  if (categoria === 'MOVILIDAD_RESPIRACION') {
    return 'Debes notar tensión suave, nunca dolor punzante. Si aparece, para y reduce rango.';
  }
  if (categoria === 'TECNICA') {
    return 'Entrena con control de distancia. Si pierdes equilibrio, pausa, reajusta y continúa.';
  }
  if (categoria === 'FUERZA_CONTROL') {
    return 'No arquees la espalda para terminar repeticiones. Si ocurre, para y retoma con menos intensidad.';
  }
  return 'Si aparece mareo o dolor agudo, detén el ejercicio y consulta al entrenador.';
}

/** Unidades que siguen a la cifra del volumen y su singular (regla de número del área: «1 serie», no «1 series»). */
const SINGULAR_UNIDAD: Readonly<Record<string, string>> = {
  series: 'serie',
  minutos: 'minuto',
  segundos: 'segundo',
  repeticiones: 'repetición',
};

/**
 * Volumen reducido para «Si te cuesta» (`obtenerVolumenAdaptado` de la vista vieja). Con 1, la unidad que sigue a la
 * cifra pasa a singular: la vista vieja escribía «1 series» (boceto fase3-bloque1: «1 serie»).
 */
export function volumenAdaptado(volumen: string, factor: number): string {
  const factorSeguro = Number.isFinite(factor) && factor > 0 ? factor : 0.6;
  const numero = volumen.match(/(\d+(?:[.,]\d+)?)/);
  if (!numero) {
    return 'menos volumen y más descanso';
  }

  const valorOriginal = Number.parseFloat(numero[1].replace(',', '.'));
  if (!Number.isFinite(valorOriginal) || valorOriginal <= 0) {
    return 'menos volumen y más descanso';
  }

  const valorAdaptado = Math.max(1, Math.round(valorOriginal * factorSeguro));
  const resultado = volumen.replace(numero[1], valorAdaptado.toString());
  if (valorAdaptado !== 1) {
    return resultado;
  }
  const inicio = (numero.index ?? 0) + 1;
  return (
    resultado.slice(0, inicio) +
    resultado.slice(inicio).replace(/^ (series|minutos|segundos|repeticiones)\b/, (_, unidad: string) => ` ${SINGULAR_UNIDAD[unidad]}`)
  );
}

/**
 * Búsqueda de vídeos del botón «Buscar un vídeo» (boceto fase3-bloque1): la consulta de la vista vieja
 * (`construirQueryBusquedaRetoDiario`, «<título> tecnica correcta <deporte> paso a paso») en Google vídeos.
 * `nombreDeporte` es el del primer deporte activo; sin él, «entrenamiento deportivo».
 */
export function urlBuscarVideoReto(titulo: string | null | undefined, nombreDeporte: string | null | undefined): string {
  const deporte = (nombreDeporte ?? '').trim().toLowerCase() || 'entrenamiento deportivo';
  const consulta = `${titulo || 'ejercicio tecnica'} tecnica correcta ${deporte} paso a paso`;
  return `https://www.google.com/search?tbm=vid&q=${encodeURIComponent(consulta)}`;
}

function normalizarTexto(valor: string): string {
  return (valor || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}
