import { Acto } from './acto';

/**
 * Lo que una celebración no debe tapar: hojas y diálogos abiertos («¿Cómo se hace?», avisos del sistema), el aviso de
 * cookies y el menú «Cuenta». Tampoco sale con la pestaña en segundo plano: nadie la vería.
 */
const ESTORBOS =
  '[aria-modal="true"], dialog[open], .modal.show, .swal2-container, #cookie-consent, .boton-cuenta[aria-expanded="true"]';

export function hayEstorbo(doc: Document = document): boolean {
  if (doc.hidden) return true;
  return Array.from(doc.querySelectorAll<HTMLElement>(ESTORBOS)).some(
    (el) =>
      el.getAttribute('aria-hidden') !== 'true' &&
      !el.closest('app-area-capa-celebraciones') &&
      el.getClientRects().length > 0
  );
}

/** Se cumple en cuanto no estorba nada, o al cancelarse el acto (hay que mirar `acto.vivo`). */
export function sinEstorbos(acto: Acto, doc: Document = document): Promise<void> {
  if (!acto.vivo || !hayEstorbo(doc)) return Promise.resolve();
  return new Promise((listo) => {
    const acaba = (): void => {
      observador.disconnect();
      listo();
    };
    const quita = acto.alCancelar(acaba);
    const mira = (): void => {
      if (hayEstorbo(doc)) return;
      quita();
      acaba();
    };
    const observador = new MutationObserver(mira);
    observador.observe(doc.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'open', 'hidden', 'style', 'aria-modal', 'aria-hidden', 'aria-expanded'],
    });
    acto.oye(doc, 'visibilitychange', mira);
  });
}
