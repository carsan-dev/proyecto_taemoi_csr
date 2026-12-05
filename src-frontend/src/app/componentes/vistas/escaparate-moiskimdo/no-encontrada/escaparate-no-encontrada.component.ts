import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';

import { SeoService } from '../../../../servicios/generales/seo.service';
import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { MakiSaludaDirective } from '../maki/maki-saluda.directive';

/** Atajos de «¿Qué buscabas?», en el orden del boceto; `icono` elige el dibujo. */
export const ATAJOS_NO_ENCONTRADA: readonly { readonly texto: string; readonly ruta: string; readonly icono: string }[] = [
  { texto: 'Horarios', ruta: '/horarios', icono: 'reloj' },
  { texto: 'Tarifas', ruta: '/tarifas', icono: 'etiqueta' },
  { texto: 'Contacto', ruta: '/contacto', icono: 'sobre' },
  { texto: 'Taekwondo', ruta: '/taekwondo', icono: 'taekwondo' },
  { texto: 'Kickboxing Light', ruta: '/kickboxing', icono: 'kickboxing' },
  { texto: 'Pilates Balance', ruta: '/pilates', icono: 'pilates' },
  { texto: 'Defensa personal femenina', ruta: '/defensa-personal-femenina', icono: 'defensa' },
  { texto: 'Eventos', ruta: '/eventos', icono: 'calendario' },
];

/**
 * Página no encontrada de la web de Moiskimdo (fase 2 del rediseño, boceto «fase2-bloque4»): «404» a mano sobre el
 * título, una hoja de papel con Maki buscando y los atajos a las páginas de siempre, «Ir al inicio» y, si se llegó
 * desde otra página del sitio, «Volver atrás». Con el cierre común y sin barra de reserva.
 */
@Component({
  selector: 'app-escaparate-no-encontrada',
  standalone: true,
  imports: [RouterLink, EscaparateInteriorComponent, EscaparateHojaComponent, MakiSaludaDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-no-encontrada.component.html',
  styleUrl: './escaparate-no-encontrada.component.scss',
})
export class EscaparateNoEncontradaComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly seoService = inject(SeoService);

  readonly atajos = ATAJOS_NO_ENCONTRADA;
  readonly enlacesCierre: readonly EnlaceCierre[] = [
    { texto: 'Ver horarios →', ruta: '/horarios' },
    { texto: 'Ver tarifas →', ruta: '/tarifas' },
    { texto: 'Contactar →', ruta: '/contacto' },
  ];

  /**
   * ¿Hay una página anterior dentro del sitio? Solo si el router ya completó otra navegación en esta sesión antes de la
   * que trae aquí (al entrar directamente o desde fuera no la hay, y `back()` sacaría de la web).
   */
  readonly hayAnterior = !!(this.router.currentNavigation() ?? this.router.lastSuccessfulNavigation)?.previousNavigation;

  ngOnInit(): void {
    this.seoService.updateDynamicSeo({
      title: "Página no encontrada (404) | Moi's Kim Do",
      description:
        'La página que buscas no existe. Vuelve al inicio para explorar nuestras clases de Taekwondo, Kickboxing y Pilates en Umbrete.',
      canonical: 'https://moiskimdo.es/',
      breadcrumbs: [{ name: 'Inicio', url: '/' }],
      noIndex: true,
    });
  }

  volverAtras(): void {
    this.location.back();
  }
}
