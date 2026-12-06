/** Fundido cruzado de la lista al filtrar (boceto «fase2-movimiento», pieza 4): 160 ms, lineal; 100 ms con movimiento reducido. */
export const MS_CRUCE = 160;
export const MS_CRUCE_REDUCIDO = 100;

/** Clase de la copia de la lista que se va (las pruebas la excluyen al contar). */
export const CLASE_SALIENTE = 'lista-saliente';

/**
 * Cambia una lista con un fundido cruzado sin mover filas: antes de que cambie, una copia de la lista tal como está queda
 * encima, quieta y sin recibir nada (ni foco, ni lectores de pantalla), mientras se desvanece; la lista de verdad, ya
 * filtrada, aparece debajo. Solo opacidad. Si se vuelve a filtrar a mitad, la copia nueva parte de la opacidad que tenía
 * la lista en ese momento.
 */
export class FundidoCruzado {
  private saliente: HTMLElement | null = null;
  private entrante?: Animation;

  /** Llamar justo antes de cambiar la lista. `caja` es su contenedor (posicionado). */
  cruzar(caja: HTMLElement, lista: HTMLElement | null, reducido: boolean): void {
    if (!lista || typeof lista.animate !== 'function') {
      return;
    }
    const desde = Number(getComputedStyle(lista).opacity);
    this.saliente?.remove();
    this.entrante?.cancel();

    const copia = lista.cloneNode(true) as HTMLElement;
    copia.removeAttribute('id');
    copia.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    copia.classList.add(CLASE_SALIENTE);
    copia.setAttribute('aria-hidden', 'true');
    copia.inert = true;
    copia.style.top = `${lista.offsetTop}px`;
    caja.appendChild(copia);
    caja.classList.add('cruzando');
    this.saliente = copia;

    const duracion = reducido ? MS_CRUCE_REDUCIDO : MS_CRUCE;
    this.entrante = lista.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duracion, easing: 'linear' });
    const sale = copia.animate([{ opacity: desde }, { opacity: 0 }], { duration: duracion, easing: 'linear', fill: 'forwards' });
    sale.onfinish = () => {
      copia.remove();
      if (this.saliente === copia) {
        this.saliente = null;
        caja.classList.remove('cruzando');
      }
    };
  }

  /** Quita lo que quede a medias (al destruir la página o al cambiar de vista). */
  limpiar(): void {
    this.entrante?.cancel();
    if (this.saliente) {
      this.saliente.parentElement?.classList.remove('cruzando');
      this.saliente.remove();
      this.saliente = null;
    }
  }
}
