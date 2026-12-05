import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject } from '@angular/core';

/**
 * Clase del body mientras se ve una página de la web de Moiskimdo (la home o una interior). La lee el aviso de cookies,
 * que cuelga del skeleton y también sale en el acceso y en el área de usuarios: su movimiento nuevo (boceto
 * «fase2-movimiento», pieza 8) solo se aplica en la web; fuera de ella se ve y se comporta como antes.
 */
export const CLASE_WEB = 'escaparate-web';

/** Páginas de la web montadas a la vez (al navegar entre dos, la nueva llega antes de irse la vieja o al revés). */
let montadas = 0;

/** Marca el body mientras viva el componente que lo llama (en su constructor). */
export function marcarWeb(): void {
  const body = inject(DOCUMENT).body;
  montadas++;
  body.classList.add(CLASE_WEB);
  // La web ya tiene su propio azul: el de la primera carga (clase de index.html) ya no hace falta.
  body.ownerDocument.documentElement.classList.remove('escaparate-carga');
  inject(DestroyRef).onDestroy(() => {
    montadas = Math.max(0, montadas - 1);
    if (montadas === 0) {
      body.classList.remove(CLASE_WEB);
    }
  });
}
