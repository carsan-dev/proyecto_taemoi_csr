import { CONTACTO_ACONDICIONAMIENTO, telefonoSinCortes } from '../contacto/datos-contacto';
import { importeVariante, tarifaDe } from '../tarifas/tarifas';

/** Las cinco páginas de disciplina de la web de Moiskimdo. */
export type ClaveDisciplina = 'taekwondo' | 'kickboxing' | 'pilates' | 'defensa' | 'acondicionamiento';

export interface PreguntaFrecuente {
  readonly pregunta: string;
  readonly respuesta: string;
}

/**
 * Preguntas frecuentes de cada disciplina. Fuente única: la página las muestra y `SeoService` las publica en el JSON-LD
 * `FAQPage` de su ruta (Google pide que el marcado coincida con lo visible). Fichero aparte y sin dependencias para que
 * el servicio de SEO, que va en el paquete inicial, no arrastre el resto de la página (solo los datos de contacto y las
 * tarifas, que tampoco tienen dependencias: las cifras de Acondicionamiento físico salen de `tarifas.ts`).
 */
const ACONDICIONAMIENTO = tarifaDe('acondicionamiento');

/** «20 €», de las variantes de Acondicionamiento físico en `tarifas.ts`. */
function euros(caso: 'ya-entrena' | 'solo-esta', dias: 1 | 2): string {
  return `${importeVariante(ACONDICIONAMIENTO, caso, dias)} €`;
}

export const PREGUNTAS_DISCIPLINA: Readonly<Record<ClaveDisciplina, readonly PreguntaFrecuente[]>> = {
  taekwondo: [
    {
      pregunta: '¿Cómo es una clase de taekwondo?',
      respuesta: 'Calentamiento, técnica, patadas, poomsae (formas) y estiramientos para cerrar.',
    },
    {
      pregunta: '¿Hay clases de taekwondo para niños en Umbrete?',
      respuesta: 'Sí. Tenemos grupos para niños, jóvenes y adultos, con acceso desde Umbrete, Aljarafe y Sevilla.',
    },
    {
      pregunta: '¿Se puede empezar taekwondo sin experiencia previa?',
      respuesta: 'Sí. Las clases de iniciación están preparadas para personas que empiezan desde cero.',
    },
    {
      pregunta: '¿Cuándo se pasa de cinturón?',
      respuesta: 'Depende del progreso, la asistencia y las evaluaciones periódicas.',
    },
    {
      pregunta: '¿Necesito dobok o protecciones?',
      respuesta: 'Para empezar no; ven con ropa deportiva cómoda y te orientamos más adelante.',
    },
    {
      pregunta: '¿Dónde está la escuela para taekwondo en el Aljarafe?',
      respuesta: 'La escuela está en Umbrete, Sevilla, en Calle Parada de la Cigüeña 36.',
    },
  ],
  kickboxing: [
    {
      pregunta: '¿Qué es el kickboxing light?',
      respuesta: 'Es una modalidad con contacto controlado y foco en técnica, cardio y seguridad.',
    },
    {
      pregunta: '¿Cómo es una sesión?',
      respuesta: 'Calentamiento, técnica y combinaciones, trabajo físico y estiramientos.',
    },
    {
      pregunta: '¿Las clases de kickboxing en Umbrete son para principiantes?',
      respuesta:
        'Sí. Trabajamos con niveles de iniciación e intermedio para entrenar con seguridad, y adaptamos la intensidad a tu nivel desde la primera clase.',
    },
    {
      pregunta: '¿Qué material necesito?',
      respuesta: 'Ropa deportiva; sobre guantes y vendas te asesoramos nosotros sin compromiso.',
    },
    {
      pregunta: '¿Puedo entrenar kickboxing si vivo en Sevilla o el Aljarafe?',
      respuesta: 'Sí. Muchas alumnas y alumnos llegan desde municipios del Aljarafe y desde Sevilla.',
    },
  ],
  pilates: [
    {
      pregunta: '¿Qué se trabaja en Pilates Balance?',
      respuesta:
        'Respiración, postura y activación del centro para proteger las lumbares. También damos importancia al suelo pélvico y a disfrutar del movimiento.',
    },
    {
      pregunta: '¿Hay pilates para principiantes en Umbrete?',
      respuesta: 'Sí. Las sesiones se adaptan al nivel y objetivo de cada persona.',
    },
    {
      pregunta: '¿Cómo es el ritmo de las clases?',
      respuesta: 'Ritmo progresivo, con indicaciones claras y correcciones para cuidar la técnica.',
    },
    {
      pregunta: '¿Se adapta a mi nivel y necesidades?',
      respuesta:
        'Sí. Cada alumno tiene sus tiempos y necesidades. Trabajamos de forma segura para ganar confianza y alcanzar nuevos retos sin prisas.',
    },
    {
      pregunta: '¿El pilates está pensado solo para gente joven?',
      respuesta: 'No. Trabajamos con diferentes edades y niveles de condición física.',
    },
    {
      pregunta: '¿Qué necesito llevar?',
      respuesta: 'Ropa cómoda; si necesitas algo extra, te lo indicamos en clase.',
    },
    {
      pregunta: '¿Puedo venir desde Sevilla o el Aljarafe a clases de pilates?',
      respuesta: 'Sí. La escuela en Umbrete da servicio a alumnado de Aljarafe y Sevilla.',
    },
  ],
  defensa: [
    {
      pregunta: '¿A quién va dirigida la defensa personal femenina?',
      respuesta: 'A mujeres de cualquier nivel; no necesitas experiencia previa para empezar.',
    },
    {
      pregunta: '¿Qué se trabaja en clase?',
      respuesta: 'Prevención, distancia, lectura de situaciones y técnicas de liberación.',
    },
    {
      pregunta: '¿Se practica con contacto?',
      respuesta: 'Sí, pero de forma controlada y progresiva, priorizando la seguridad.',
    },
    {
      pregunta: '¿Las clases son solo para mujeres en forma?',
      respuesta: 'No. Las clases se adaptan a cualquier nivel de condición física y experiencia.',
    },
    {
      pregunta: '¿Se practica en grupo?',
      respuesta: 'Sí. Se trabaja en grupo y por parejas para entrenar técnicas útiles con seguridad y progresión.',
    },
    {
      pregunta: '¿Atendéis alumnas de Sevilla y del Aljarafe?',
      respuesta: 'Sí. La escuela de Umbrete recibe alumnas de Sevilla y municipios cercanos.',
    },
  ],
  acondicionamiento: [
    {
      pregunta: '¿Qué se hace en una clase de acondicionamiento físico?',
      respuesta:
        'Ejercicios con pesas y material de entrenamiento, lanzamientos de balón medicinal, planchas, flexiones y trabajo de suelo, en grupo y con el profesor corrigiendo la postura de cada uno.',
    },
    {
      pregunta: '¿Pueden venir niños?',
      respuesta:
        'Sí. Es una clase para todas las edades: niños, jóvenes y adultos entrenan juntos y cada uno hace el ejercicio a su nivel.',
    },
    {
      pregunta: '¿Tengo que venir los dos días?',
      respuesta:
        'No. Puedes venir un día por semana, el viernes o el sábado, o los dos. El precio depende de los días que vengas.',
    },
    {
      pregunta: '¿Cuánto cuesta si ya entreno en la escuela?',
      respuesta: `Si ya entrenas taekwondo, kickboxing o defensa personal femenina en Moi's Kim Do, ${euros('ya-entrena', 1)} al mes por un día a la semana y ${euros('ya-entrena', 2)} por dos. Si vienes solo a esta clase, ${euros('solo-esta', 1)} y ${euros('solo-esta', 2)}. Sin permanencia.`,
    },
    {
      pregunta: '¿Necesito experiencia o estar en forma?',
      respuesta: 'No. Empiezas por la versión más sencilla de cada ejercicio y el profesor te ajusta la intensidad.',
    },
    {
      pregunta: '¿Qué tengo que traer?',
      respuesta: 'Ropa deportiva cómoda. Se entrena sobre el tatami.',
    },
    {
      pregunta: '¿Cómo pruebo una clase gratis?',
      respuesta: `Pide tu clase gratis en la web o llámanos al ${telefonoSinCortes(CONTACTO_ACONDICIONAMIENTO.telefono)}.`,
    },
  ],
};
