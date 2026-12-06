import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';

import { NavegacionPreviaService } from '../../../../servicios/generales/navegacion-previa.service';
import { SeoService } from '../../../../servicios/generales/seo.service';
import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { MakiSaludaDirective } from '../maki/maki-saluda.directive';
import { EscribeManoDirective } from '../texto-animado/escribe-mano';

/** Atajos de «¿Qué buscabas?», en el orden del boceto; `icono` elige el dibujo. */
export const ATAJOS_NO_ENCONTRADA: readonly { readonly texto: string; readonly ruta: string; readonly icono: string }[] = [
  { texto: 'Horarios', ruta: '/horarios', icono: 'reloj' },
  { texto: 'Tarifas', ruta: '/tarifas', icono: 'etiqueta' },
  { texto: 'Contacto', ruta: '/contacto', icono: 'sobre' },
  { texto: 'Taekwondo', ruta: '/taekwondo', icono: 'taekwondo' },
  { texto: 'Kickboxing Light', ruta: '/kickboxing', icono: 'kickboxing' },
  { texto: 'Pilates Balance', ruta: '/pilates', icono: 'pilates' },
  { texto: 'Defensa personal femenina', ruta: '/defensa-personal-femenina', icono: 'defensa' },
  { texto: 'Acondicionamiento físico', ruta: '/acondicionamiento-fisico', icono: 'acondicionamiento' },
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
  imports: [RouterLink, EscaparateInteriorComponent, EscaparateHojaComponent, MakiSaludaDirective, EscribeManoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-no-encontrada.component.html',
  styleUrl: './escaparate-no-encontrada.component.scss',
})
export class EscaparateNoEncontradaComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly navegacion = inject(NavegacionPreviaService);
  private readonly seoService = inject(SeoService);

  readonly atajos = ATAJOS_NO_ENCONTRADA;
  readonly enlacesCierre: readonly EnlaceCierre[] = [
    { texto: 'Ver horarios →', ruta: '/horarios' },
    { texto: 'Ver tarifas →', ruta: '/tarifas' },
    { texto: 'Contactar →', ruta: '/contacto' },
  ];

  /**
   * ¿Se muestra «Volver atrás»? Con la regla de `NavegacionPreviaService`: solo si la página anterior es de esta
   * aplicación, pública y no es una pantalla de acceso (al entrar directamente o desde fuera no la hay, y `back()`
   * sacaría de la web). Se lee al pintar: la cuenta se actualiza al acabar la navegación que trae aquí.
   */
  get hayAnterior(): boolean {
    return this.navegacion.vuelveAtras();
  }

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
    if (this.navegacion.vuelveAtras()) {
      this.location.back();
    } else {
      void this.router.navigateByUrl('/');
    }
  }
}
