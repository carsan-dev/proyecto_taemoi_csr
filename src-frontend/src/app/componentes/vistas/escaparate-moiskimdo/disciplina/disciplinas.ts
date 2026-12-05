import { ClaveDeporte } from '../deportes/deportes';
import { ClaseEscaparate } from '../escaparate-reserva.service';
import { ClaveDisciplina, PREGUNTAS_DISCIPLINA, PreguntaFrecuente } from './preguntas-disciplinas';

export type { ClaveDisciplina, PreguntaFrecuente } from './preguntas-disciplinas';

/** Foto real de la escuela (`src/assets/media`), con sus medidas para reservar el hueco. */
export interface FotoDisciplina {
  readonly src: string;
  readonly alt: string;
  readonly ancho: number;
  readonly alto: number;
}

/** Uno de los tres apartados de «cómo es» (los de la página vieja, ordenados en columnas). */
export interface ApartadoDisciplina {
  readonly titulo: string;
  readonly parrafos: readonly string[];
  readonly claves: readonly string[];
}

export interface Disciplina {
  readonly clave: ClaveDisciplina;
  readonly ruta: string;
  /** Deporte que da la banda de «De un vistazo» y el sello de «También ofrecemos». */
  readonly principal: ClaveDeporte;
  /** Las filas de «Para quién» y «Cuánto» (Taekwondo: infantil y adulto). */
  readonly filas: readonly ClaveDeporte[];
  /**
   * Clase que deja elegida «Pide tu clase gratis» en la reserva de la home. Taekwondo no elige ninguna: la reserva
   * distingue infantil y adulto, y la página es de los dos.
   */
  readonly claseReserva: ClaseEscaparate | null;
  readonly h1: string;
  readonly entrada: string;
  /** Foto de la cabeza, con su pie a mano. */
  readonly foto: FotoDisciplina & { readonly pie: string };
  /** Línea de cada fila de «Para quién». */
  readonly lineas: Readonly<Partial<Record<ClaveDeporte, string>>>;
  readonly notaPara: string;
  /** Nota de «Cuánto» tras «Sin permanencia.»; vacía si no hay (solo taekwondo lleva los descuentos). */
  readonly notaCuanto: string;
  readonly como: readonly ApartadoDisciplina[];
  /** Fotos clavadas en el tablón; vacía, no se pinta la tira. */
  readonly fotos: readonly FotoDisciplina[];
  readonly preguntas: readonly PreguntaFrecuente[];
}

const MEDIA = 'assets/media/';

/**
 * Las cuatro páginas de disciplina de la web de Moiskimdo (boceto aprobado «fase2-bloque2»): una sola plantilla
 * (`EscaparateDisciplinaComponent`) y estos datos. Los textos salen de las páginas viejas (`vistas/taekwondo/`,
 * `kickboxing/`, `pilates/`, `defensa-personal-femenina/`) y de la home; las preguntas, de `preguntas-disciplinas.ts`.
 * Días, horas y precios no van aquí: salen del API de turnos y de `tarifas/tarifas.ts`.
 */
export const DISCIPLINAS: Readonly<Record<ClaveDisciplina, Disciplina>> = {
  taekwondo: {
    clave: 'taekwondo',
    ruta: '/taekwondo',
    principal: 'tkd',
    filas: ['tkd-inf', 'tkd'],
    claseReserva: null,
    h1: 'Taekwondo en Umbrete para niños y adultos',
    entrada: "Disciplina y técnica. Clases para todas las edades en Club Moi's Kim Do.",
    foto: {
      src: MEDIA + 'taekwondo_banner.webp',
      alt: "Alumnos y alumnas de taekwondo de Moi's Kim Do en el tatami de Umbrete",
      ancho: 3699,
      alto: 2252,
      pie: 'Arte marcial olímpico',
    },
    lineas: {
      'tkd-inf': 'Juego, respeto y disciplina desde el primer día.',
      tkd: 'Para empezar de cero o retomar. Nunca es tarde.',
    },
    notaPara: 'Desde iniciación hasta avanzado.',
    notaCuanto: 'Descuentos para familias, hermanos o hermanas y discapacidad (solo en taekwondo).',
    como: [
      {
        titulo: '¿Por qué entrenar taekwondo en Umbrete?',
        parrafos: [
          "En Club Moi's Kim Do, escuela de artes marciales en Umbrete, entrenas fuerza, coordinación y respeto en un entorno seguro y motivador.",
          'Trabajamos técnica, control y comunidad cercana para que disfrutes cada clase.',
        ],
        claves: ['Fuerza física y agilidad mental', 'Control y poder combinados', 'Movimientos elegantes y precisos'],
      },
      {
        titulo: 'Nuestras enseñanzas',
        parrafos: [
          'Clases por niveles con instructores certificados y atención cercana para niños, jóvenes y adultos en Umbrete.',
          'Trabajamos hábitos saludables, autocontrol y progreso constante dentro y fuera del tatami.',
        ],
        claves: ['Respeto y disciplina', 'Perseverancia constante', 'Desarrollo de carácter'],
      },
      {
        titulo: '¿Es taekwondo para mí?',
        parrafos: [
          'Sí. Tenemos clases para niños, jóvenes y adultos, desde iniciación hasta avanzado. Entrena a tu ritmo y gana flexibilidad, resistencia y equilibrio.',
          'Estamos en Umbrete y recibimos alumnado del Aljarafe sevillano.',
        ],
        claves: ['Mejora física y flexibilidad', 'Libera el estrés'],
      },
    ],
    fotos: [
      { src: MEDIA + 'pablo_ivan_patada.webp', alt: 'Dos alumnos lanzando una patada alta en el tatami', ancho: 600, alto: 400 },
      {
        src: MEDIA + 'sara_cambio_cinturon.webp',
        alt: 'Cambio de cinturón en una clase de taekwondo en Umbrete',
        ancho: 600,
        alto: 400,
      },
      { src: MEDIA + 'nunca_es_tarde.webp', alt: 'Alumna adulta practicando taekwondo en Umbrete', ancho: 600, alto: 400 },
    ],
    preguntas: PREGUNTAS_DISCIPLINA.taekwondo,
  },
  kickboxing: {
    clave: 'kickboxing',
    ruta: '/kickboxing',
    principal: 'kick',
    filas: ['kick'],
    claseReserva: 'kick',
    h1: 'Kickboxing Light en Umbrete, Aljarafe',
    entrada: "Cardio y técnica. Entrena con seguridad en Club Moi's Kim Do.",
    foto: {
      src: MEDIA + 'kickboxing_grupo.webp',
      alt: "Grupo de kickboxing light de Moi's Kim Do con guantes y protecciones en el tatami de Umbrete",
      ancho: 1280,
      alto: 960,
      pie: 'Entrenamiento seguro y dinámico',
    },
    lineas: { kick: 'Técnica y cardio, con contacto ligero.' },
    notaPara: 'No necesitas experiencia previa: empezamos desde cero y adaptamos la intensidad a tu nivel.',
    notaCuanto: '',
    como: [
      {
        titulo: '¿Por qué kickboxing light en Umbrete?',
        parrafos: [
          "En Club Moi's Kim Do, escuela de artes marciales en Umbrete, entrenamos kickboxing light con foco en técnica y control para empezar con seguridad.",
          'Clases dinámicas para mejorar condición física, coordinación y confianza.',
        ],
        claves: ['Fuerza, velocidad y resistencia', 'Defensa personal efectiva', 'Entrenamiento dinámico e intenso'],
      },
      {
        titulo: 'Nuestras enseñanzas',
        parrafos: [
          'Sesiones estructuradas en Umbrete con calentamiento, técnica, combinaciones y trabajo físico progresivo.',
          'Cuidamos la postura y la seguridad para que avances sin lesiones y disfrutes del proceso.',
        ],
        claves: ['Formación integral de combate', 'Disciplina y espíritu deportivo', 'Crecimiento personal y físico'],
      },
      {
        titulo: '¿Y si nunca lo he hecho?',
        parrafos: [
          'No necesitas experiencia previa. Te guiamos paso a paso para que disfrutes y avances a tu ritmo.',
          'Recibimos alumnado de Umbrete y municipios cercanos del Aljarafe.',
        ],
        claves: ['Adaptado a todos los niveles', 'Progresa a tu ritmo'],
      },
    ],
    // Las de la página vieja, hasta que llegue una buena de kickboxing.
    fotos: [
      {
        src: MEDIA + 'principiante_vs_avanzado.webp',
        alt: 'Clase de kickboxing en Umbrete para todos los niveles',
        ancho: 1533,
        alto: 1006,
      },
      { src: MEDIA + 'enfrentamiento.webp', alt: 'Entrenamiento de kickboxing light en Umbrete', ancho: 1920, alto: 1080 },
      { src: MEDIA + 'carretilla_flexion.webp', alt: 'Trabajo de fuerza en kickboxing light en Umbrete', ancho: 606, alto: 709 },
    ],
    preguntas: PREGUNTAS_DISCIPLINA.kickboxing,
  },
  pilates: {
    clave: 'pilates',
    ruta: '/pilates',
    principal: 'pilates',
    filas: ['pilates'],
    claseReserva: 'pilates',
    h1: 'Pilates Balance en Umbrete, Aljarafe',
    entrada: "Postura y movilidad. Clases guiadas para todos los niveles en Club Moi's Kim Do.",
    foto: {
      src: MEDIA + 'pilates_suelo.webp',
      alt: 'Clase de pilates: adultos haciendo ejercicios de suelo con soft balls en el tatami',
      ancho: 1709,
      alto: 919,
      pie: 'Bienestar y equilibrio',
    },
    lineas: { pilates: 'Fuerza y espalda, a tu ritmo.' },
    notaPara: 'Principiantes o con experiencia: adaptamos los ejercicios para avanzar sin prisas.',
    notaCuanto: '',
    como: [
      {
        titulo: '¿Por qué Pilates Balance?',
        parrafos: [
          'Con nuestro Pilates Balance, aprenderás a conectar con tu cuerpo a través de la respiración, a corregir y cuidar tu postura, a proteger tus lumbares activando tu centro y a disfrutar con el movimiento.',
          'Es una actividad cuerpo-mente porque es fundamental buscar el equilibrio en ambos puntos. En Umbrete (Aljarafe, Sevilla), te acompañamos con un enfoque cercano y seguro.',
        ],
        claves: ['Respiración y conexión corporal', 'Postura y cuidado lumbar', 'Activación del centro (core)'],
      },
      {
        titulo: 'Nuestras enseñanzas',
        parrafos: [
          'Valoramos mucho la importancia del suelo pélvico y aprendemos a utilizarlo dentro de la práctica.',
          'Trabajamos de forma segura, ganando confianza en nosotros mismos y logrando nuevos retos, con progresiones y correcciones personalizadas en cada sesión.',
        ],
        claves: ['Equilibrio cuerpo-mente', 'Suelo pélvico', 'Progresión segura y confianza'],
      },
      {
        titulo: '¿Es pilates para mí?',
        parrafos: [
          'Para nosotros lo más importante son los alumnos y sabemos que cada uno tiene sus tiempos y necesidades. Adaptamos los ejercicios para avanzar sin prisas.',
          'Estamos orgullosos de tener un equipo empático, alegre y con ganas de superarse cada día un poquito más. En Umbrete (Sevilla), buscamos encontrarnos cada día un poquito mejor y cada vez más felices.',
        ],
        claves: ['A tu ritmo y según tus necesidades', 'Equipo empático y cercano', 'Objetivo: sentirte mejor'],
      },
    ],
    // Sin tira: las fotos de la página vieja son de banco de imágenes; se pondrá cuando haya fotos reales.
    fotos: [],
    preguntas: PREGUNTAS_DISCIPLINA.pilates,
  },
  defensa: {
    clave: 'defensa',
    ruta: '/defensa-personal-femenina',
    principal: 'dpf',
    filas: ['dpf'],
    claseReserva: 'dpf',
    h1: 'Defensa personal femenina en Umbrete',
    entrada: "Seguridad y confianza. Clases prácticas en Club Moi's Kim Do, en Umbrete y el Aljarafe.",
    foto: {
      src: MEDIA + 'dp_grupo.webp',
      alt: 'Grupo de mujeres en una clase de defensa personal con el maestro',
      ancho: 2800,
      alto: 2100,
      pie: 'Empoderamiento y seguridad',
    },
    lineas: { dpf: 'Técnicas sencillas para sentirte segura.' },
    notaPara: 'Para mujeres de cualquier nivel: no necesitas experiencia previa para empezar.',
    notaCuanto: '',
    como: [
      {
        titulo: '¿Por qué defensa personal femenina en Umbrete?',
        parrafos: [
          "En Club Moi's Kim Do, escuela de artes marciales en Umbrete, aprendes prevención, distancia, escapes y reacción con un enfoque práctico y respetuoso.",
          'Trabajamos confianza, control emocional y seguridad real para tu día a día.',
        ],
        claves: ['Técnicas efectivas y prácticas', 'Empoderamiento personal', 'Aumento de la confianza'],
      },
      {
        titulo: 'Nuestra formación',
        parrafos: [
          'Entrenamiento progresivo en Umbrete con escenarios reales y gestión del estrés.',
          'Un espacio seguro y de apoyo para avanzar con tranquilidad.',
        ],
        claves: ['Estrategias mentales y físicas', 'Manejo del estrés', 'Entorno seguro y de apoyo'],
      },
      {
        titulo: '¿Y si nunca lo he hecho antes?',
        parrafos: [
          'No necesitas experiencia previa. Empezamos desde cero con una base sólida y te acompañamos paso a paso para que avances con seguridad.',
          'Si vienes desde Sevilla o el Aljarafe, aquí tienes un espacio seguro y cercano.',
        ],
        claves: ['Atención personalizada', 'Aprende a tu propio ritmo'],
      },
    ],
    fotos: [
      { src: MEDIA + 'dp_patada.webp', alt: 'Entrenamiento de defensa personal femenina en Umbrete', ancho: 4000, alto: 3000 },
      {
        src: MEDIA + 'dp_agarre.webp',
        alt: 'Entrenamiento personalizado de defensa personal femenina en Umbrete',
        ancho: 3042,
        alto: 2160,
      },
      {
        src: MEDIA + 'defensa_personal_banner.webp',
        alt: "Grupo de defensa personal femenina de Moi's Kim Do en el tatami de Umbrete",
        ancho: 3866,
        alto: 2252,
      },
    ],
    preguntas: PREGUNTAS_DISCIPLINA.defensa,
  },
};

/** Orden de las disciplinas en la web (el de la home). */
export const ORDEN_DISCIPLINAS: readonly ClaveDisciplina[] = ['taekwondo', 'kickboxing', 'pilates', 'defensa'];

export function esClaveDisciplina(valor: unknown): valor is ClaveDisciplina {
  return typeof valor === 'string' && (ORDEN_DISCIPLINAS as readonly string[]).includes(valor);
}
