import { ClaveDeporte } from '../deportes/deportes';
import { ClaseEscaparate } from '../escaparate-reserva.service';
import { PROFESORES } from '../escaparate-equipo/profesores';
import { CasoTarifa, DiasTarifa } from '../tarifas/tarifas';
import { ClaveDisciplina, PREGUNTAS_DISCIPLINA, PreguntaFrecuente } from './preguntas-disciplinas';

export type { ClaveDisciplina, PreguntaFrecuente } from './preguntas-disciplinas';

/** Foto real de la escuela (`src/assets/media`), con sus medidas para reservar el hueco. */
export interface FotoDisciplina {
  readonly src: string;
  /** Variantes por ancho (`<nombre>-<ancho>.webp`); sin ella, solo `src`. El `sizes` lo pone la plantilla. */
  readonly srcset?: string;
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

/** Uno de los casos de «Cuánto» cuando la tarifa tiene variantes (Acondicionamiento físico). */
export interface CasoCuanto {
  readonly caso: CasoTarifa;
  /** Rótulo que decide qué caso te toca («Si ya entrenas en Moi's Kim Do»). */
  readonly titulo: string;
  /** Línea bajo el rótulo; vacía si no hay. */
  readonly detalle: string;
  /** Deportes cuyo sello va junto al rótulo (los que dan el precio reducido). */
  readonly sellos: readonly ClaveDeporte[];
}

/** Una fila de días de cada caso de «Cuánto»: la cifra sale de `tarifas.ts`. */
export interface DiasCuanto {
  readonly dias: DiasTarifa;
  readonly texto: string;
  /** Qué días son («viernes o sábado»). */
  readonly detalle: string;
}

/** «Cuánto» por casos y días (solo si la tarifa del deporte principal tiene variantes). */
export interface CuantoPorCasos {
  readonly casos: readonly CasoCuanto[];
  readonly dias: readonly DiasCuanto[];
}

/** Una persona de «Quién da la clase» (pieza al pie de «Cómo es»), con el retrato del equipo en pequeño. */
export interface ProfesorDisciplina {
  readonly nombre: string;
  /** Frase en negrita junto al retrato: nombre, función y grado. */
  readonly cargo: string;
  /** Frase que sigue al cargo; vacía, no se pinta. */
  readonly texto: string;
  readonly foto: FotoDisciplina;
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
  /** El h1 es una palabra larga («Acondicionamiento»): un punto menos para que quepa a 390 px. */
  readonly tituloLargo: boolean;
  readonly entrada: string;
  /** Foto de la cabeza, con su pie a mano. */
  readonly foto: FotoDisciplina & { readonly pie: string };
  /** Línea de cada fila de «Para quién». */
  readonly lineas: Readonly<Partial<Record<ClaveDeporte, string>>>;
  readonly notaPara: string;
  /** «Cuándo · {clasesPorSemana} clases por semana». */
  readonly clasesPorSemana: string;
  /** Nota bajo los días de «Cuándo»; vacía si no hay. */
  readonly notaCuando: string;
  /** «Cuánto» por casos y días; `null`: una fila por deporte, como siempre. */
  readonly cuantoPorCasos: CuantoPorCasos | null;
  /**
   * ¿Tiene preinscripción online? Sin ella, «¿Ya nos conoces? Inscríbete directamente →» se cambia por el teléfono y
   * «Ver horarios» va sin «y plazas libres».
   */
  readonly preinscripcion: boolean;
  /** «Quién da la clase» (el maestro primero); vacía, no se pinta. Solo informa: el contacto lo da `contactoDeDisciplina`. */
  readonly profesores: readonly ProfesorDisciplina[];
  /** Nota de «Cuánto» tras «Sin permanencia.»; vacía si no hay (solo taekwondo lleva los descuentos). */
  readonly notaCuanto: string;
  readonly como: readonly ApartadoDisciplina[];
  /** Fotos clavadas en el tablón; vacía, no se pinta la tira. */
  readonly fotos: readonly FotoDisciplina[];
  readonly preguntas: readonly PreguntaFrecuente[];
}

const MEDIA = 'assets/media/';

/** `srcset` de las variantes reducidas `<nombre>-<ancho>.webp` de una foto de `assets/media`. */
const variantes = (nombre: string, anchos: readonly number[]): string =>
  anchos.map((a) => `${MEDIA}${nombre}-${a}.webp ${a}w`).join(', ');

/**
 * Una persona de «Quién da la clase» con el nombre, la foto (y su `alt`) y los danes de su ficha del equipo
 * (`PROFESORES`, fuente única). El cargo dice «<nombre>, <función><unión>cinturón negro <danes>.º DAN.» (con «DAN» pegado
 * al grado: no se queda solo en la línea siguiente); sin danes (Pilates), solo «<nombre>, <función>.».
 */
function profesorDe(nombre: string, funcion: string, union = ', ', texto = '', conGrado = true): ProfesorDisciplina {
  const ficha = PROFESORES.find((p) => p.nombre === nombre);
  if (!ficha?.foto) {
    throw new Error(`Sin ficha con foto en el equipo: ${nombre}`);
  }
  const grado = ficha.danes == null || !conGrado ? '' : `${union}cinturón negro ${ficha.danes}.º DAN`;
  return {
    nombre: ficha.nombre,
    cargo: `${ficha.nombre}, ${funcion}${grado}.`,
    texto,
    // Retratos 3:4 (los de dobok del maestro y de Rafael, a más resolución): el tamaño lo da la hoja.
    foto: { src: ficha.foto.src, alt: ficha.foto.alt, ancho: 240, alto: 320 },
  };
}

/** Taekwondo y kickboxing: el maestro y quien le ayuda en las clases. */
const MAESTRO_Y_AYUDANTE: readonly ProfesorDisciplina[] = [
  profesorDe('Moisés Sánchez Fajardo', 'maestro y director de la escuela'),
  profesorDe('Rafael Castaño Conejo', 'ayuda en las clases'),
];

/**
 * Kickboxing: los mismos, sin grado (los danes son de taekwondo; el maestro no quiere ponerlos aquí). El maestro lleva
 * foto propia, con guantes; en el equipo y en taekwondo sigue la de su ficha.
 */
const MAESTRO_Y_AYUDANTE_KICK: readonly ProfesorDisciplina[] = [
  {
    ...profesorDe('Moisés Sánchez Fajardo', 'maestro y director de la escuela, con muchos años de experiencia', ', ', '', false),
    foto: {
      src: `${MEDIA}profesor_moises_fajardo_kickboxing.webp`,
      alt: 'Moisés Sánchez Fajardo, director de la escuela, en guardia con guantes de kickboxing',
      ancho: 240,
      alto: 320,
    },
  },
  profesorDe('Rafael Castaño Conejo', 'ayuda en las clases, con años de experiencia en artes marciales', ', ', '', false),
];

/** Anchos de las fotos de cabeza: se ven a 500 px como mucho (hasta 960 px en pantallas 2x). */
const ANCHOS_CABEZA = [480, 720, 960] as const;
/** Anchos de las fotos del tablón: se ven a 360 px como mucho. */
const ANCHOS_TABLON = [360, 720] as const;

/**
 * Las cinco páginas de disciplina de la web de Moiskimdo (boceto aprobado «fase2-bloque2»; Acondicionamiento físico,
 * «fase2-acondicionamiento»): una sola plantilla
 * (`EscaparateDisciplinaComponent`) y estos datos. Los textos salen de las páginas viejas (`vistas/taekwondo/`,
 * `kickboxing/`, `pilates/`, `defensa-personal-femenina/`) y de la home; las preguntas, de `preguntas-disciplinas.ts`.
 * Días, horas y precios no van aquí: salen del API de turnos (Acondicionamiento físico, de su horario fijo mientras no
 * tenga grupo en la base: `conHorarioFijo`) y de `tarifas/tarifas.ts`.
 */
export const DISCIPLINAS: Readonly<Record<ClaveDisciplina, Disciplina>> = {
  taekwondo: {
    clave: 'taekwondo',
    ruta: '/taekwondo',
    principal: 'tkd',
    filas: ['tkd-inf', 'tkd'],
    claseReserva: null,
    h1: 'Taekwondo en Umbrete para niños y adultos',
    tituloLargo: false,
    entrada: "Disciplina y técnica. Clases para todas las edades en Club Moi's Kim Do.",
    foto: {
      src: MEDIA + 'taekwondo_banner-720.webp',
      srcset: variantes('taekwondo_banner', ANCHOS_CABEZA),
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
    clasesPorSemana: '2',
    notaCuando: '',
    cuantoPorCasos: null,
    preinscripcion: true,
    profesores: MAESTRO_Y_AYUDANTE,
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
          'Estamos en Umbrete. Vengas de donde vengas, eres bienvenido.',
        ],
        claves: ['Mejora física y flexibilidad', 'Libera el estrés'],
      },
    ],
    fotos: [
      {
        src: MEDIA + 'taekwondo_competicion.webp',
        alt: 'Combate de taekwondo en una competición: patada al peto rojo ante la grada',
        ancho: 600,
        alto: 400,
      },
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
    tituloLargo: false,
    entrada: "Cardio y técnica. Entrena con seguridad en Club Moi's Kim Do.",
    foto: {
      src: MEDIA + 'kickboxing_grupo-720.webp',
      srcset: variantes('kickboxing_grupo', ANCHOS_CABEZA),
      alt: "Grupo de kickboxing light de Moi's Kim Do con guantes y protecciones en el tatami de Umbrete",
      ancho: 1280,
      alto: 960,
      pie: 'Entrenamiento seguro y dinámico',
    },
    lineas: { kick: 'Técnica y cardio, con contacto ligero.' },
    notaPara: 'No necesitas experiencia previa: empezamos desde cero y adaptamos la intensidad a tu nivel.',
    clasesPorSemana: '2',
    notaCuando: '',
    cuantoPorCasos: null,
    preinscripcion: true,
    profesores: MAESTRO_Y_AYUDANTE_KICK,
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
        src: MEDIA + 'kickboxing_manoplas-360.webp',
        srcset: variantes('kickboxing_manoplas', ANCHOS_TABLON),
        alt: 'Dos alumnas de kickboxing con la camiseta del club: una golpea con los guantes y la otra sostiene las manoplas',
        ancho: 720,
        alto: 472,
      },
      {
        src: MEDIA + 'kickboxing_patada-360.webp',
        srcset: variantes('kickboxing_patada', ANCHOS_TABLON),
        alt: 'Patada alta en un asalto de kickboxing light: un alumno con casco blanco lanza la pierna hacia su compañero, que se cubre con los guantes',
        ancho: 720,
        alto: 540,
      },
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
    tituloLargo: false,
    entrada: "Postura y movilidad. Clases guiadas para todos los niveles en Club Moi's Kim Do.",
    foto: {
      src: MEDIA + 'pilates_clase_fitball-720.webp',
      srcset: variantes('pilates_clase_fitball', ANCHOS_CABEZA),
      alt: 'Clase de pilates de pie con fitballs en el tatami: varias alumnas hacen ejercicios en la sala',
      ancho: 1280,
      alto: 960,
      pie: 'Bienestar y equilibrio',
    },
    lineas: { pilates: 'Fuerza y espalda, a tu ritmo.' },
    notaPara: 'Principiantes o con experiencia: adaptamos los ejercicios para avanzar sin prisas.',
    clasesPorSemana: '2',
    notaCuando: '',
    cuantoPorCasos: null,
    preinscripcion: true,
    profesores: [profesorDe('Minerva Teodoro Sanz', 'instructora de Pilates')],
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
    // Fotos reales de la clase.
    fotos: [
      {
        src: MEDIA + 'pilates_instructora_corrige.webp',
        alt: 'La instructora corrige la postura de una alumna tumbada con las piernas sobre un fitball amarillo',
        ancho: 560,
        alto: 420,
      },
      {
        src: MEDIA + 'pilates_alumna_fitball.webp',
        alt: 'Alumna de pilates tumbada con las piernas sobre un fitball amarillo, con otras alumnas al fondo',
        ancho: 560,
        alto: 420,
      },
      {
        src: MEDIA + 'pilates_alumna_primer_plano.webp',
        alt: 'Alumna de pilates tumbada de lado sobre una toalla turquesa, haciendo un ejercicio de movilidad en el tatami',
        ancho: 560,
        alto: 420,
      },
    ],
    preguntas: PREGUNTAS_DISCIPLINA.pilates,
  },
  defensa: {
    clave: 'defensa',
    ruta: '/defensa-personal-femenina',
    principal: 'dpf',
    filas: ['dpf'],
    claseReserva: 'dpf',
    h1: 'Defensa personal femenina en Umbrete',
    tituloLargo: false,
    entrada: "Seguridad y confianza. Clases prácticas en Club Moi's Kim Do, en Umbrete y el Aljarafe.",
    foto: {
      src: MEDIA + 'dp_grupo-720.webp',
      srcset: variantes('dp_grupo', ANCHOS_CABEZA),
      alt: 'Grupo de mujeres en una clase de defensa personal con el maestro',
      ancho: 2800,
      alto: 2100,
      pie: 'Empoderamiento y seguridad',
    },
    lineas: { dpf: 'Técnicas sencillas para sentirte segura.' },
    notaPara: 'Para mujeres de cualquier nivel: no necesitas experiencia previa para empezar.',
    clasesPorSemana: '2',
    notaCuando: '',
    cuantoPorCasos: null,
    preinscripcion: true,
    profesores: [profesorDe('Rafael Castaño Conejo', 'profesor de defensa personal femenina')],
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
      {
        src: MEDIA + 'dp_patada-360.webp',
        srcset: variantes('dp_patada', ANCHOS_TABLON),
        alt: 'Entrenamiento de defensa personal femenina en Umbrete',
        ancho: 4000,
        alto: 3000,
      },
      {
        src: MEDIA + 'dp_agarre-360.webp',
        srcset: variantes('dp_agarre', ANCHOS_TABLON),
        alt: 'Entrenamiento personalizado de defensa personal femenina en Umbrete',
        ancho: 3042,
        alto: 2160,
      },
      {
        src: MEDIA + 'defensa_personal_banner-360.webp',
        srcset: variantes('defensa_personal_banner', ANCHOS_TABLON),
        alt: "Grupo de defensa personal femenina de Moi's Kim Do en el tatami de Umbrete",
        ancho: 3866,
        alto: 2252,
      },
    ],
    preguntas: PREGUNTAS_DISCIPLINA.defensa,
  },
  // Boceto aprobado «fase2-acondicionamiento»: la misma plantilla, sin preinscripción online y con «Quién da la clase».
  acondicionamiento: {
    clave: 'acondicionamiento',
    ruta: '/acondicionamiento-fisico',
    principal: 'acondicionamiento',
    filas: ['acondicionamiento'],
    claseReserva: 'acondicionamiento',
    h1: 'Acondicionamiento físico en Umbrete',
    tituloLargo: true,
    entrada:
      'Sesiones enfocadas en mejorar la condición física general mediante circuitos dinámicos que combinan fuerza, resistencia cardiovascular, movilidad, coordinación y estabilidad.',
    foto: {
      src: MEDIA + 'acondicionamiento_banner-720.webp',
      srcset: variantes('acondicionamiento_banner', ANCHOS_CABEZA),
      alt: "Grupo de acondicionamiento físico de Moi's Kim Do, jóvenes y adultos, en el tatami de Umbrete",
      ancho: 1280,
      alto: 960,
      pie: 'Desde 12 años, en el mismo tatami',
    },
    lineas: { acondicionamiento: 'Jóvenes y adultos, en el mismo grupo.' },
    notaPara: 'Cada uno a su nivel: el profesor ajusta cada ejercicio a quien lo hace.',
    clasesPorSemana: '1 o 2',
    notaCuando: 'Vienes un día o los dos, como prefieras.',
    cuantoPorCasos: {
      casos: [
        {
          caso: 'ya-entrena',
          titulo: "Si ya entrenas en Moi's Kim Do",
          detalle: 'En taekwondo, kickboxing o defensa personal femenina.',
          sellos: ['tkd', 'kick', 'dpf'],
        },
        { caso: 'solo-esta', titulo: 'Si vienes solo a esta clase', detalle: '', sellos: [] },
      ],
      dias: [
        { dias: 1, texto: '1 día por semana', detalle: 'viernes o sábado' },
        { dias: 2, texto: '2 días por semana', detalle: 'viernes y sábado' },
      ],
    },
    preinscripcion: false,
    profesores: [
      profesorDe(
        'Moisés Sánchez Román',
        'preparador físico',
        ' y ',
        'Prepara cada sesión y corrige a cada alumno durante la clase.',
      ),
    ],
    notaCuanto: '',
    como: [
      {
        titulo: '¿Qué es el acondicionamiento físico?',
        parrafos: [
          'Trabajamos con el propio peso corporal y material funcional como mancuernas, bandas elásticas, steps, colchonetas y cajones.',
          'Entrenamientos variados, adaptados a cada nivel y supervisados por un entrenador, para mejorar progresivamente el rendimiento físico y la salud.',
        ],
        claves: ['Fuerza y resistencia', 'Movilidad', 'Con material funcional'],
      },
      {
        titulo: 'Qué hacemos en clase',
        parrafos: [
          'Ejercicios con mancuernas, bandas elásticas, steps y cajones, planchas, flexiones y trabajo de suelo en colchoneta, todo en grupo.',
          'Mientras entrenáis, el profesor pasa por cada uno y le corrige la postura.',
        ],
        claves: ['Mancuernas, bandas y cajones', 'Planchas y flexiones', 'Trabajo de suelo'],
      },
      {
        titulo: '¿Es para mí?',
        parrafos: [
          'Sí, desde los 12 años. Jóvenes y adultos entrenan juntos y cada uno va a su ritmo.',
          'No necesitas experiencia: empiezas por la versión más sencilla de cada ejercicio y subes cuando puedas.',
        ],
        claves: ['Desde 12 años', 'A tu nivel', '1 o 2 días por semana'],
      },
    ],
    // Fotogramas de los vídeos de clase, recortados a 4:3.
    fotos: [
      {
        src: MEDIA + 'acondicionamiento_1-360.webp',
        // El original (720 px) ya es la variante grande.
        srcset: `${variantes('acondicionamiento_1', [240, 360])}, ${MEDIA}acondicionamiento_1.webp 720w`,
        alt: 'Alumnos haciendo planchas laterales con el brazo arriba mientras el profesor los corrige',
        ancho: 720,
        alto: 540,
      },
      {
        src: MEDIA + 'acondicionamiento_2.webp',
        alt: 'Trabajo de suelo en una clase de acondicionamiento físico en Umbrete',
        ancho: 720,
        alto: 540,
      },
      {
        src: MEDIA + 'acondicionamiento_3-360.webp',
        srcset: variantes('acondicionamiento_3', ANCHOS_TABLON),
        alt: "Alumno en plancha lateral con el brazo arriba en el tatami de Moi's Kim Do",
        ancho: 960,
        alto: 720,
      },
    ],
    preguntas: PREGUNTAS_DISCIPLINA.acondicionamiento,
  },
};

/** Orden de las disciplinas en la web (el de la home y, al final, Acondicionamiento físico). */
export const ORDEN_DISCIPLINAS: readonly ClaveDisciplina[] = [
  'taekwondo',
  'kickboxing',
  'pilates',
  'defensa',
  'acondicionamiento',
];

export function esClaveDisciplina(valor: unknown): valor is ClaveDisciplina {
  return typeof valor === 'string' && (ORDEN_DISCIPLINAS as readonly string[]).includes(valor);
}
