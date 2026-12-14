/** Un profesor en su tarjeta: nombre con los dos apellidos, cargo, danes (si su disciplina lleva grado) y foto. */
export interface Profesor {
  readonly nombre: string;
  readonly cargo: string;
  /** Grado en danes; `null` si su disciplina no lleva grado (Pilates): sin cinturón ni grado en el texto. */
  readonly danes: number | null;
  /** Sin foto, la tarjeta lleva el hueco «Retrato pendiente». */
  readonly foto?: { readonly src: string; readonly alt: string };
}

export const PROFESORES: readonly Profesor[] = [
  {
    nombre: 'Moisés Sánchez Fajardo',
    cargo: 'Director',
    danes: 6,
    foto: {
      src: 'assets/media/profesor_moises_fajardo_dobok.webp',
      alt: 'Moisés Sánchez Fajardo, director de la escuela, con dobok amarillo, cinturón negro y los brazos cruzados',
    },
  },
  {
    nombre: 'Lola Román Ruíz',
    cargo: 'Presidenta',
    danes: 2,
    foto: {
      src: 'assets/media/profesora_podio.webp',
      alt: 'Lola Román Ruíz, presidenta del club, con dobok, cinturón negro y medalla en el podio',
    },
  },
  {
    nombre: 'Rafael Castaño Conejo',
    cargo: 'Defensa personal femenina',
    danes: 4,
    foto: {
      src: 'assets/media/profesor_rafael_castano_dobok.webp',
      alt: 'Rafael Castaño Conejo, profesor de defensa personal femenina, con dobok blanco y cinturón negro',
    },
  },
  {
    nombre: 'Minerva Teodoro Sanz',
    cargo: 'Instructora de Pilates',
    danes: null,
    foto: {
      src: 'assets/media/profesora_minerva.webp',
      alt: 'Minerva Teodoro Sanz, instructora de Pilates, sentada con un jersey azul y sus apuntes',
    },
  },
  {
    nombre: 'Moisés Sánchez Román',
    cargo: 'Preparador físico',
    danes: 3,
    foto: {
      src: 'assets/media/profesor_moises_roman.webp',
      alt: 'Moisés Sánchez Román, preparador físico, con dobok',
    },
  },
];
