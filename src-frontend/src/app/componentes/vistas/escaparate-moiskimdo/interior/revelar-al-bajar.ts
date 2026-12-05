/** Parte visible de una hoja para darla por vista (boceto «fase2-movimiento», pieza 2). */
export const UMBRAL_REVELAR = 0.12;

/** Constructor del observador (en las pruebas, uno falso). */
export type ConstructorObservador = new (
  callback: IntersectionObserverCallback,
  opciones?: IntersectionObserverInit
) => Pick<IntersectionObserver, 'observe' | 'disconnect'>;

/**
 * Hojas al bajar (pieza 2): si la hoja está entera fuera de la pantalla, queda lista para subir con un fundido (clase
 * `revela`) y la primera vez que asoma un 12 % se marca como vista (`visto`); después no vuelve a moverse. Lo que ya
 * está en pantalla no se toca, así que sin JS, sin `IntersectionObserver` o con un fallo nada queda invisible.
 * Devuelve cómo dejar de observar.
 */
export function revelarAlBajar(
  hoja: HTMLElement,
  altoPantalla: number = globalThis.innerHeight,
  Observador: ConstructorObservador | null = globalThis.IntersectionObserver ?? null
): () => void {
  if (!Observador || !altoPantalla) {
    return () => undefined;
  }
  const caja = hoja.getBoundingClientRect();
  if (caja.top < altoPantalla && caja.bottom > 0) {
    return () => undefined; // ya visible: quieta
  }
  // Si estaba colgándose (pieza 1) fuera de la pantalla, la deja: al llegar a ella sube como las demás.
  hoja.classList.remove('cuelga');
  hoja.classList.add('revela');
  const observador = new Observador(
    (entradas) => {
      if (entradas.some((e) => e.isIntersecting)) {
        hoja.classList.add('visto');
        observador.disconnect();
      }
    },
    { threshold: UMBRAL_REVELAR }
  );
  observador.observe(hoja);
  return () => observador.disconnect();
}
