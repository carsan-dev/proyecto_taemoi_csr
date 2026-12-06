import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ClaseEscaparate, EscaparateReservaService, QuienEscaparate } from '../escaparate-reserva.service';

/** Valor del filtro: nada elegido (se ven todas), «Para mí», «Para mi hijo o hija» o «Ver todas las clases». */
type FiltroQuien = QuienEscaparate | 'todas' | null;

interface NotaClase {
  readonly clase: ClaseEscaparate;
  readonly titulo: string;
  readonly edad: string;
  readonly linea: string;
  /** Para quién se muestra (el atributo `data-for` de la maqueta). */
  readonly para: readonly QuienEscaparate[];
  readonly imagen: { src: string; srcset: string; alt: string; ancho: number; alto: number } | null;
  readonly maki: boolean;
  readonly saberMas: string;
}

const NOTAS: readonly NotaClase[] = [
  {
    clase: 'tkd-inf',
    titulo: 'Taekwondo infantil',
    edad: '4 a 12 años',
    linea: 'Juego, respeto y disciplina desde el primer día.',
    para: ['peque'],
    imagen: {
      src: 'assets/media/ninos_pelotas-240.webp',
      srcset: 'assets/media/ninos_pelotas-240.webp 240w, assets/media/ninos_pelotas-480.webp 480w, assets/media/ninos_pelotas-720.webp 720w',
      alt: 'Clase infantil: niños con dobok jugando con pelotas en el tatami',
      ancho: 1600,
      alto: 800,
    },
    maki: true,
    saberMas: '/taekwondo',
  },
  {
    clase: 'tkd',
    titulo: 'Taekwondo',
    edad: 'desde 13 años',
    linea: 'Para empezar de cero o retomar. Nunca es tarde.',
    para: ['yo', 'peque'],
    imagen: {
      src: 'assets/media/pablo_ivan_patada-240.webp',
      srcset: 'assets/media/pablo_ivan_patada-240.webp 240w, assets/media/pablo_ivan_patada.webp 600w',
      alt: 'Dos alumnos lanzando una patada alta en el tatami',
      ancho: 600,
      alto: 400,
    },
    maki: false,
    saberMas: '/taekwondo',
  },
  {
    clase: 'kick',
    titulo: 'Kickboxing Light',
    edad: 'desde 12 años',
    linea: 'Técnica y cardio, con contacto ligero.',
    para: ['yo', 'peque'],
    imagen: {
      src: 'assets/media/kickboxing_quien_viene-240.webp',
      srcset: 'assets/media/kickboxing_quien_viene-240.webp 240w, assets/media/kickboxing_quien_viene-480.webp 480w, assets/media/kickboxing_quien_viene-720.webp 720w',
      alt: 'Clase de kickboxing en el tatami: dos chicos con guantes trabajan en pareja y, al fondo, otros alumnos golpean manoplas',
      ancho: 1280,
      alto: 960,
    },
    maki: false,
    saberMas: '/kickboxing',
  },
  {
    clase: 'pilates',
    titulo: 'Pilates Balance',
    edad: 'personas adultas',
    linea: 'Fuerza y espalda, a tu ritmo.',
    para: ['yo'],
    imagen: {
      src: 'assets/media/pilates_quien_fitball-240.webp',
      srcset: 'assets/media/pilates_quien_fitball-240.webp 240w, assets/media/pilates_quien_fitball-480.webp 480w, assets/media/pilates_quien_fitball.webp 720w',
      alt: 'Alumnas de pilates tumbadas en el tatami con las piernas sobre fitballs, una en primer plano y otras al fondo',
      ancho: 720,
      alto: 540,
    },
    maki: false,
    saberMas: '/pilates',
  },
  {
    clase: 'dpf',
    titulo: 'Defensa personal femenina',
    edad: 'adultas',
    linea: 'Técnicas sencillas para sentirte segura.',
    para: ['yo'],
    imagen: {
      src: 'assets/media/defensa_mano_alzada-240.webp',
      srcset: 'assets/media/defensa_mano_alzada-240.webp 240w, assets/media/defensa_mano_alzada-480.webp 480w, assets/media/defensa_mano_alzada-720.webp 720w',
      alt: 'Instructor enseñando a una alumna una técnica de defensa personal con la mano alzada, con otras alumnas mirando',
      ancho: 900,
      alto: 675,
    },
    maki: false,
    saberMas: '/defensa-personal-femenina',
  },
  {
    clase: 'acondicionamiento',
    // Con guion opcional: en el móvil «Acondicionamiento» no cabe en la columna de texto y parte con guion.
    titulo: 'Acondiciona­miento físico',
    edad: 'desde 12 años',
    linea: 'Fuerza y movilidad, todos juntos y cada uno a su nivel.',
    para: ['yo', 'peque'],
    // La misma foto (y el mismo texto alternativo) que la página de Acondicionamiento físico; no el banner.
    imagen: {
      src: 'assets/media/acondicionamiento_1-240.webp',
      srcset: 'assets/media/acondicionamiento_1-240.webp 240w, assets/media/acondicionamiento_1-360.webp 360w, assets/media/acondicionamiento_1.webp 720w',
      alt: 'Alumnos haciendo planchas laterales con el brazo arriba mientras el profesor los corrige',
      ancho: 720,
      alto: 540,
    },
    maki: false,
    saberMas: '/acondicionamiento-fisico',
  },
];

/** «¿Quién viene?»: filtro «Para mí» / «Para mi hijo o hija» sobre las notas clavadas de cada clase. */
@Component({
  selector: 'app-escaparate-quien',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-quien.component.html',
  styleUrl: './escaparate-quien.component.scss',
})
export class EscaparateQuienComponent {
  /**
   * Ancho al que se ve la foto de cada nota (medido): el 38 % de la nota en el móvil, unos 240 px en tableta y, en
   * escritorio, un tercio de la fila con tope de 325 px.
   */
  readonly sizesFoto = '(min-width: 960px) min(325px, calc(25vw - 8px)), (min-width: 760px) 240px, calc(38vw - 55px)';

  private readonly reserva = inject(EscaparateReservaService);

  readonly notas = NOTAS;
  /** Sin elegir se ven todas las clases y no hay botón «Ver todas las clases». */
  readonly filtro = signal<FiltroQuien>(null);
  readonly hayFiltro = computed(() => this.filtro() === 'yo' || this.filtro() === 'peque');

  visible(nota: NotaClase): boolean {
    const filtro = this.filtro();
    return filtro === null || filtro === 'todas' || nota.para.includes(filtro);
  }

  elegir(quien: QuienEscaparate): void {
    this.filtro.set(quien);
    // Como en la maqueta: quien filtra «para mi hijo o hija» llega al formulario ya con esa opción.
    this.reserva.elegirQuien(quien);
  }

  verTodas(): void {
    this.filtro.set('todas');
  }

  probar(clase: ClaseEscaparate): void {
    this.reserva.probar(clase);
  }
}
