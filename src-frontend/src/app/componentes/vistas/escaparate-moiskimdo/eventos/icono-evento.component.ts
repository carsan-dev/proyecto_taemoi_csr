import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type NombreIconoEvento =
  | 'calendario'
  | 'fotos'
  | 'clip'
  | 'flecha'
  | 'atras'
  | 'ojo'
  | 'bajar'
  | 'lupa'
  | 'vacio'
  | 'aviso'
  | 'imagen'
  | 'reintentar'
  | 'cerrar'
  | 'izquierda'
  | 'derecha';

/**
 * Iconos de trazo único de las páginas de eventos (los del boceto «fase2-bloque3»). Se usa sobre un `<svg>` que trae
 * la clase de tamaño de la página: `<svg class="icono" appIconoEvento="fotos"></svg>`.
 */
@Component({
  selector: 'svg[appIconoEvento]',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
  template: `
    @switch (appIconoEvento()) {
      @case ('calendario') {
        <svg:rect x="3.5" y="5" width="17" height="15.5" rx="2" /><svg:path d="M3.5 10h17M8 3v4M16 3v4" />
      }
      @case ('fotos') {
        <svg:rect x="3" y="6" width="18" height="14" rx="2" /><svg:circle cx="12" cy="13" r="3.6" />
        <svg:path d="M8.5 6l1.6-2.5h3.8L15.5 6" />
      }
      @case ('clip') {
        <svg:path d="M20.5 11.5 12 20a5.5 5.5 0 0 1-7.8-7.8l8.9-8.9a3.7 3.7 0 0 1 5.2 5.2l-8.9 8.9a1.8 1.8 0 0 1-2.6-2.6l8.2-8.2" />
      }
      @case ('flecha') {
        <svg:path d="M5 12h14M13 6l6 6-6 6" />
      }
      @case ('atras') {
        <svg:path d="M19 12H5M11 6l-6 6 6 6" />
      }
      @case ('ojo') {
        <svg:path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
        <svg:circle cx="12" cy="12" r="3" />
      }
      @case ('bajar') {
        <svg:path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
      }
      @case ('lupa') {
        <svg:circle cx="10.5" cy="10.5" r="6.5" /><svg:path d="m15.5 15.5 5 5M10.5 7.5v6M7.5 10.5h6" />
      }
      @case ('vacio') {
        <svg:rect x="3.5" y="5" width="17" height="15.5" rx="2" />
        <svg:path d="M3.5 10h17M8 3v4M16 3v4M9.5 13.5l5 5M14.5 13.5l-5 5" />
      }
      @case ('aviso') {
        <svg:path d="M12 3.5 2.5 20h19z" /><svg:path d="M12 10v4.5M12 17.2v.3" />
      }
      @case ('imagen') {
        <svg:rect x="3" y="4.5" width="18" height="15" rx="2" /><svg:circle cx="9" cy="10" r="1.8" />
        <svg:path d="m4 18 5.5-5.5 4 4 2.5-2.5L20 18" />
      }
      @case ('reintentar') {
        <svg:path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4.5H15" />
      }
      @case ('cerrar') {
        <svg:path d="M6 6l12 12M18 6 6 18" />
      }
      @case ('izquierda') {
        <svg:path d="m15 5-7 7 7 7" />
      }
      @case ('derecha') {
        <svg:path d="m9 5 7 7-7 7" />
      }
    }
  `,
})
export class IconoEventoComponent {
  readonly appIconoEvento = input.required<NombreIconoEvento>();
}
