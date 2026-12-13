import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Iconos dibujados del boceto de acceso (24×24, trazo redondo), cada uno en un solo `path`. */
const ICONOS = {
  flecha: 'M5 12h14M13 6l6 6-6 6',
  entrar: 'M14 4h5v16h-5M10 8l4 4-4 4M14 12H4',
  ojo: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  ojoNo:
    'M3 3l18 18M10.6 6.1A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-3 3.6M6.6 7.6A16 16 0 0 0 2.5 12S6 18 12 18a9 9 0 0 0 4.3-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  error: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7.5v5.5M12 16.5h.01',
  info: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 11v5.5M12 7.5h.01',
  tic: 'm5 12.5 4.5 4.5L19 7.5',
  punto: 'M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0',
  equis: 'm7 7 10 10M17 7 7 17',
  sobre: 'M5 5.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM3.5 7l8.5 6 8.5-6',
  candado: 'M6.5 10.5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 10.5V7.5a4 4 0 0 1 8 0v3',
  candadoOk:
    'M6.5 10.5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 10.5V7.5a4 4 0 0 1 8 0v3M9.5 15.5l2 2 3.5-3.5',
  persona: 'M8 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6',
  personaOk: 'M6.2 8a3.8 3.8 0 1 0 7.6 0a3.8 3.8 0 1 0-7.6 0M3.5 20c.8-3.6 3.4-5.6 6.5-5.6 1.4 0 2.7.4 3.8 1.2M15 18l2 2 4-4',
  reloj: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M12 7.5V12l3 2',
  sinRed:
    'M3 3l18 18M8.5 16.4a5 5 0 0 1 5.6-.9M5 12.9a10 10 0 0 1 4.6-2.6M14.6 10.4a10 10 0 0 1 4.4 2.5M2 9.3a15 15 0 0 1 4.3-2.8M10.6 5.1A15 15 0 0 1 22 9.3M12 20h.01',
  reintentar: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4h-4',
  guardar: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
} as const;

export type IconoAcceso = keyof typeof ICONOS;

/** Icono decorativo de las pantallas de acceso (estilos en `acceso.scss`). */
@Component({
  selector: 'app-acceso-icono',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg class="icono" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="trazos[nombre()]" /></svg>`,
})
export class AccesoIconoComponent {
  readonly nombre = input.required<IconoAcceso>();
  protected readonly trazos = ICONOS;
}
