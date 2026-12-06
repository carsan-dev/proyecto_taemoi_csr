import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { MENSAJE_WHATSAPP_GENERICO, WHATSAPP_ESCUELA, enlaceWhatsApp } from '../contacto/datos-contacto';
import { EscaparateBarraReservaComponent } from '../escaparate-barra-reserva/escaparate-barra-reserva.component';
import { EscaparateCabeceraComponent } from '../escaparate-cabecera/escaparate-cabecera.component';
import { EscaparatePieComponent } from '../escaparate-pie/escaparate-pie.component';
import { EscaparateReservaService } from '../escaparate-reserva.service';
import { AlVerDirective } from '../texto-animado/al-ver';
import { marcarWeb } from '../marca-web';
import { EscaparateWhatsappComponent } from '../whatsapp/escaparate-whatsapp.component';
import { UMBRAL_SCROLL_WHATSAPP } from '../whatsapp/escaparate-whatsapp.component';
import { EnlaceCierre, EscaparateCierreComponent, GemeloCierre } from './escaparate-cierre.component';
import { EscaparateReservaInteriorService } from './escaparate-reserva-interior.service';
import { FinDeEntrada } from './fin-de-entrada';

/** Hojas que se cuelgan al llegar a la página (boceto «fase2-movimiento», pieza 1): el resto aparece sin más. */
export const HOJAS_QUE_SE_CUELGAN = 3;

/**
 * Marco común de las páginas interiores de la web de Moiskimdo (Horarios, Tarifas, Contacto): la cabecera de la home
 * en estado sólido, el título sobre el tablón azul, el contenido (hojas clavadas) proyectado, el cierre con la clase
 * gratis, el pie, la barra fija del móvil y, en escritorio, el botón flotante de WhatsApp.
 *
 * ```html
 * <app-escaparate-interior titulo="Horarios" entrada="…" [enlacesCierre]="[{ texto: 'Ver tarifas →', ruta: '/tarifas' }]">
 *   <a antesTitulo>…</a>                        <!-- opcional: antes del h1 (volver a eventos, a mi área) -->
 *   <fieldset cabeza>…</fieldset>               <!-- opcional: va bajo la entrada, sobre el azul -->
 *   <figure cabezaFoto>…</figure>               <!-- opcional, con [conFoto]="true": a la derecha del título -->
 *   <app-escaparate-hoja>…</app-escaparate-hoja>
 * </app-escaparate-interior>
 * ```
 *
 * La ruta debe llevar `data: { sinMarcoGlobal: true }` (el skeleton no pinta la cabecera ni el pie viejos).
 */
@Component({
  selector: 'app-escaparate-interior',
  standalone: true,
  imports: [
    EscaparateCabeceraComponent,
    EscaparateCierreComponent,
    EscaparatePieComponent,
    EscaparateBarraReservaComponent,
    EscaparateWhatsappComponent,
    AlVerDirective,
  ],
  providers: [
    { provide: EscaparateReservaService, useClass: EscaparateReservaInteriorService },
    // La de la página si la provee (para aplazar lo suyo hasta el mismo momento); si no, una propia.
    { provide: FinDeEntrada, useFactory: () => inject(FinDeEntrada, { skipSelf: true, optional: true }) ?? new FinDeEntrada() },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-interior.component.html',
  styleUrl: './escaparate-interior.component.scss',
})
export class EscaparateInteriorComponent {
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly finDeEntrada = inject(FinDeEntrada);

  /** El h1 visible (corto). */
  readonly titulo = input.required<string>();
  /** Línea bajo el título; vacía, no se pinta. */
  readonly entrada = input('');
  /** Id del h1 (la sección se etiqueta con él). */
  readonly idTitulo = input('titulo-pagina');
  /** Id del `h1` que etiqueta la página cuando `titulo` va vacío (el `h1` va proyectado, p. ej. oculto). */
  readonly idEtiqueta = input('');
  /** Enlaces secundarios del cierre. */
  readonly enlacesCierre = input<readonly EnlaceCierre[]>([]);
  /**
   * Cabeza a dos columnas (páginas de disciplina): el título y la entrada a la izquierda y, a la derecha, la foto que
   * la página proyecta con el atributo `cabezaFoto`.
   */
  readonly conFoto = input(false);
  /**
   * Títulos largos (boceto «fase2-bloque3»): `pagina` para el h1 de Eventos y `evento` para el título de un evento,
   * más pequeños que el de las páginas de una palabra. `palabra`: página de disciplina con una palabra larga en el
   * título («Acondicionamiento», boceto «fase2-acondicionamiento»). Vacío, el tamaño de siempre.
   */
  readonly tituloLargo = input<'' | 'pagina' | 'evento' | 'largo' | 'palabra'>('');
  /** Barra fija del móvil con «Pide tu clase gratis» (Contacto no la lleva). */
  readonly barraReserva = input(true);
  /** Cierre con la clase gratis (los textos legales no lo llevan: tras el contenido va el pie). */
  readonly conCierre = input(true);
  /**
   * ¿Hay preinscripción online para lo que cuenta la página? Con ella, el gemelo de «Pide tu clase gratis» en el cierre
   * es «Inscríbete ya» y la barra del móvil lleva «Inscríbete»; sin ella (Acondicionamiento físico), WhatsApp.
   */
  readonly inscripcion = input(true);
  /** Gemelos en el cierre; la propia Preinscripción no lo lleva (no se enlaza a sí misma). */
  readonly gemelos = input(true);
  /** La preinscripción con el deporte de la página ya elegido (`?deporte=`); `null`, sin elegir. */
  readonly paramsInscripcion = input<Record<string, string> | null>(null);
  /** Mensaje ya escrito de WhatsApp (barra, botón flotante y gemelo del cierre). */
  readonly mensajeWhatsApp = input(MENSAJE_WHATSAPP_GENERICO);

  /** Número de WhatsApp de la página: el de la escuela salvo que la atienda otra persona (Acondicionamiento físico). */
  readonly numeroWhatsApp = input(WHATSAPP_ESCUELA);

  readonly whatsapp = computed(() => enlaceWhatsApp(this.mensajeWhatsApp(), this.numeroWhatsApp()));
  readonly gemeloCierre = computed<GemeloCierre>(() =>
    !this.gemelos() ? null : this.inscripcion() ? 'inscribete' : 'whatsapp'
  );

  /** Las palabras del h1, cada una en su máscara (el texto entero va en `aria-label`). */
  readonly palabrasTitulo = computed(() => this.titulo().trim().split(/\s+/).filter(Boolean));

  readonly barraVisible = signal(false);
  /** El botón flotante de WhatsApp sale a los `UMBRAL_SCROLL_WHATSAPP` px, antes que la barra del móvil. */
  readonly flotanteVisible = signal(false);
  /** El cierre (con su Maki) está en pantalla: se esconden el Maki del botón flotante y el de la barra del móvil (nunca dos Makis). */
  readonly cierreVisible = signal(false);

  private readonly pie = viewChild(EscaparatePieComponent, { read: ElementRef });
  private readonly cierre = viewChild(EscaparateCierreComponent, { read: ElementRef });
  private pieVisible = false;
  private pendiente = false;
  private hojasColgadas = 0;
  private recienLlegada = true;

  constructor() {
    marcarWeb();
    afterNextRender(() => {
      this.recienLlegada = false;
      this.vigilarBarra();
    });
  }

  /** El h1 se ha visto y empieza su entrada (con menos movimiento no se llama). */
  alVerTitulo(): void {
    this.zone.runOutsideAngular(() => this.finDeEntrada.empieza());
  }

  /**
   * Turno de una hoja que se pinta con la página para colgarse (pieza 1): 0, 1 y 2 para las tres primeras; `null` para
   * las demás y para las que llegan después (al filtrar o al enviar un formulario no se cuelga nada).
   */
  turnoDeHoja(): number | null {
    if (!this.recienLlegada || this.hojasColgadas >= HOJAS_QUE_SE_CUELGAN) {
      return null;
    }
    return this.hojasColgadas++;
  }

  /**
   * Barra fija del móvil (pieza 8): sale cuando ya se ha bajado una pantalla y se aparta al llegar al pie. Fuera de la
   * zona: solo se vuelve a ella cuando la barra cambia. Se mide al llegar, antes de que empiece la entrada de la
   * cabecera, y luego al principio de un fotograma (`requestAnimationFrame`). Lo que avisa el pie durante la entrada se
   * mide al acabar ella: leer `scrollY` desde su aviso obligaba a maquetar la página entera en plena animación.
   */
  private vigilarBarra(): void {
    const medir = () => {
      const ver = !this.pieVisible && (globalThis.scrollY ?? 0) > (globalThis.innerHeight ?? 0);
      const flotante = !this.pieVisible && (globalThis.scrollY ?? 0) > UMBRAL_SCROLL_WHATSAPP;
      if (ver !== this.barraVisible() || flotante !== this.flotanteVisible()) {
        this.zone.run(() => {
          this.barraVisible.set(ver);
          this.flotanteVisible.set(flotante);
        });
      }
    };
    /** La entrada de la cabecera ha acabado (hasta entonces el aviso del pie solo apunta si se ve). */
    let lista = false;
    const alMover = () => {
      if (this.pendiente) {
        return;
      }
      this.pendiente = true;
      requestAnimationFrame(() => {
        this.pendiente = false;
        medir();
      });
    };
    this.zone.runOutsideAngular(() => {
      globalThis.addEventListener('scroll', alMover, { passive: true });
      const pie = this.pie();
      if (pie && typeof IntersectionObserver !== 'undefined') {
        const observador = new IntersectionObserver(([e]) => {
          this.pieVisible = e.isIntersecting;
          if (lista) {
            alMover();
          }
        });
        observador.observe(pie.nativeElement);
        this.destroyRef.onDestroy(() => observador.disconnect());
      }
      const cierre = this.cierre();
      if (cierre && typeof IntersectionObserver !== 'undefined') {
        const observador = new IntersectionObserver(([e]) => {
          if (e.isIntersecting !== this.cierreVisible()) {
            this.zone.run(() => this.cierreVisible.set(e.isIntersecting));
          }
        });
        observador.observe(cierre.nativeElement);
        this.destroyRef.onDestroy(() => observador.disconnect());
      }
    });
    this.destroyRef.onDestroy(() => globalThis.removeEventListener('scroll', alMover));
    medir();
    // Con menos movimiento la entrada ya ha terminado: el pie se atiende desde el principio.
    this.destroyRef.onDestroy(
      this.finDeEntrada.cuandoTermine(() => {
        if (!lista) {
          lista = true;
          alMover();
        }
      })
    );
  }
}
