import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { disciplinaDeEtiquetaHorario } from '../../../../features/catalogo/legado-taemoi';
import { EndpointsService } from '../../../../servicios/endpoints/endpoints.service';
import { Deporte, deporte } from '../deportes/deportes';
import { IconoDeporteComponent } from '../deportes/icono-deporte.component';
import { conHorarioFijo } from '../escaparate-grupos/horarios-grupos';
import { PARAMETRO_CLASE } from '../escaparate-reserva.service';
import { PARAMETRO_DEPORTE, TurnoApi, TurnoHorario, prepararTurnos } from '../horarios/turnos-horario';
import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { FRAGMENTO_RESERVA, RUTA_RESERVA } from '../interior/escaparate-reserva-interior.service';
import { FinDeEntrada } from '../interior/fin-de-entrada';
import { Tarifa, importeVariante, precioTexto, tarifaDe } from '../tarifas/tarifas';
import { IconoWhatsappComponent } from '../whatsapp/icono-whatsapp.component';
import { ContactoPagina, Telefono, contactoDeDisciplina, enlaceWhatsApp, mensajeWhatsAppDeporte } from '../contacto/datos-contacto';
import { DISCIPLINAS, Disciplina, ORDEN_DISCIPLINAS, esClaveDisciplina } from './disciplinas';
import { SemanaDeporte, semanaDeDisciplina } from './semana-disciplina';

/** Clave de `data` de la ruta con la disciplina de la página. */
export const DATO_DISCIPLINA = 'disciplina';

/** Una fila de «Para quién» y «Cuánto». */
interface FilaDisciplina {
  readonly deporte: Deporte;
  readonly linea: string;
  readonly tarifa: Tarifa;
}

/** Un caso de «Cuánto» por casos, con sus filas de días ya con la cifra de `tarifas.ts`. */
interface CasoVista {
  readonly titulo: string;
  readonly detalle: string;
  readonly sellos: readonly Deporte[];
  readonly filas: readonly { readonly texto: string; readonly detalle: string; readonly importe: number }[];
}

/** Otra disciplina de «También ofrecemos en Umbrete». */
interface OtraDisciplina {
  readonly ruta: string;
  readonly deporte: Deporte;
  readonly detalle: string;
}

/**
 * Página de una disciplina de la web de Moiskimdo (fase 2 del rediseño, boceto «fase2-bloque2»): una sola plantilla
 * para `/taekwondo`, `/kickboxing`, `/pilates`, `/defensa-personal-femenina` y `/acondicionamiento-fisico` (boceto
 * «fase2-acondicionamiento»), que la ruta elige con `data.disciplina`. Textos en `disciplinas.ts`; días y horas de `/api/turnos/dto` (como Horarios); precios de
 * `tarifas/tarifas.ts` (como Tarifas).
 */
@Component({
  selector: 'app-escaparate-disciplina',
  standalone: true,
  imports: [RouterLink, EscaparateInteriorComponent, EscaparateHojaComponent, IconoDeporteComponent, IconoWhatsappComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-disciplina.component.html',
  styleUrl: './escaparate-disciplina.component.scss',
  // La misma que usa el marco: el horario se pinta al acabar la entrada de la cabecera.
  providers: [FinDeEntrada],
})
export class EscaparateDisciplinaComponent {
  private readonly endpoints = inject(EndpointsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);
  private readonly finDeEntrada = inject(FinDeEntrada);
  private carga?: Subscription;
  private cancelarPintado: () => void = () => undefined;
  private readonly cuando = viewChild<ElementRef<HTMLElement>>('cuando');

  readonly d: Disciplina;
  readonly principal: Deporte;
  readonly filas: readonly FilaDisciplina[];
  /** «Cuánto» por casos y días (Acondicionamiento físico); `null`, una fila por deporte. */
  readonly casos: readonly CasoVista[] | null;
  /** Las edades de sus filas, para la banda («4 a 12 años · desde 13 años»). */
  readonly edades: string;
  readonly otras: readonly OtraDisciplina[];
  /** Quién atiende esta página: la escuela o, en Acondicionamiento, su profesor. */
  readonly contacto: ContactoPagina;
  readonly telefono: Telefono;

  /**
   * Ancho al que se ve la foto de cabeza (medido): a lo ancho de la página menos márgenes y marco, con tope de 500 px;
   * en escritorio, en su columna, unos 460 px.
   */
  readonly sizesCabeza = '(min-width: 960px) 460px, min(500px, calc(100vw - 75px))';
  /** Fotos del tablón: dos columnas en el móvil y tres desde tableta, con tope de 360 px. */
  readonly sizesTablon = '(min-width: 760px) min(360px, calc(33.3vw - 60px)), calc(50vw - 52px)';
  /** La última foto impar del tablón ocupa todo el ancho en el móvil. */
  readonly sizesTablonAncha = '(min-width: 760px) min(360px, calc(33.3vw - 60px)), calc(100vw - 75px)';

  readonly rutaReserva = RUTA_RESERVA;
  readonly fragmentoReserva = FRAGMENTO_RESERVA;
  /** La reserva de la home con la clase de esta disciplina ya elegida (Taekwondo, sin elegir: hay dos). */
  readonly paramsReserva: Record<string, string> | null;
  /** Horarios con este deporte ya marcado en la leyenda. */
  readonly paramsHorarios: Record<string, string>;
  /** La preinscripción con este deporte ya elegido (`?deporte=`, el mismo de la lista de espera de Horarios). */
  readonly paramsInscripcion: Record<string, string> | null;
  /** Mensaje ya escrito de WhatsApp: «Hola, quiero información sobre <deporte>.». */
  readonly mensajeWhatsApp: string;
  /** WhatsApp con ese mensaje: el gemelo de «Pide tu clase gratis» cuando no hay preinscripción online. */
  readonly whatsapp: string;

  readonly enlacesCierre: readonly EnlaceCierre[] = [
    { texto: 'Ver horarios →', ruta: '/horarios' },
    { texto: 'Ver tarifas →', ruta: '/tarifas' },
    { texto: 'Contactar →', ruta: '/contacto' },
  ];

  readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  private readonly turnos = signal<TurnoHorario[]>([]);
  readonly semana = computed<SemanaDeporte[]>(() => semanaDeDisciplina(this.turnos(), this.d.filas));

  constructor() {
    const clave = inject(ActivatedRoute).snapshot.data[DATO_DISCIPLINA];
    this.d = DISCIPLINAS[esClaveDisciplina(clave) ? clave : 'taekwondo'];
    this.principal = deporte(this.d.principal);
    this.contacto = contactoDeDisciplina(this.d.clave);
    this.telefono = this.contacto.telefono;
    this.filas = this.d.filas.map((c) => ({ deporte: deporte(c), linea: this.d.lineas[c] ?? '', tarifa: tarifaDe(c) }));
    this.edades = this.filas.map((f) => f.deporte.edad).join(' · ');
    const porCasos = this.d.cuantoPorCasos;
    const tarifa = tarifaDe(this.d.principal);
    this.casos = porCasos
      ? porCasos.casos.map((c) => ({
          titulo: c.titulo,
          detalle: c.detalle,
          sellos: c.sellos.map(deporte),
          filas: porCasos.dias.map((x) => ({
            texto: x.texto,
            detalle: x.detalle,
            importe: importeVariante(tarifa, c.caso, x.dias),
          })),
        }))
      : null;
    this.otras = ORDEN_DISCIPLINAS.filter((c) => c !== this.d.clave).map((c) => {
      const o = DISCIPLINAS[c];
      const edades = o.filas.map((f) => deporte(f).edad).join(' · ');
      return { ruta: o.ruta, deporte: deporte(o.principal), detalle: `${edades} · ${precioTexto(tarifaDe(o.filas[0]))}` };
    });
    this.paramsReserva = this.d.claseReserva ? { [PARAMETRO_CLASE]: this.d.claseReserva } : null;
    this.paramsHorarios = { [PARAMETRO_DEPORTE]: this.principal.etiquetaHorario };
    const codigo = disciplinaDeEtiquetaHorario(this.principal.etiquetaHorario);
    this.paramsInscripcion = codigo ? { deporte: codigo } : null;
    this.mensajeWhatsApp = mensajeWhatsAppDeporte(this.principal.nombre);
    this.whatsapp = enlaceWhatsApp(this.mensajeWhatsApp, this.contacto.whatsapp);
    this.cargar();
    this.destroyRef.onDestroy(() => this.cancelarPintado());
  }

  /** «Volver a intentar»: el botón desaparece al recargar; el foco pasa al bloque de «Cuándo». */
  reintentar(): void {
    this.cargar();
    this.cuando()?.nativeElement.focus();
  }

  cargar(): void {
    this.carga?.unsubscribe();
    this.cancelarPintado();
    this.estado.set('cargando');
    // Como Horarios: frescos y sin el diálogo de error del interceptor (el fallo se pinta aquí).
    this.carga = this.endpoints
      .obtenerTurnosDTO(true, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (turnos: TurnoApi[]) => {
          // Aquí no se pintan plazas: el límite común no hace falta.
          // Con el horario fijo de Acondicionamiento físico mientras su grupo no esté en la base.
          const listos = prepararTurnos(conHorarioFijo(Array.isArray(turnos) ? turnos : []), 0);
          this.pintar(() => {
            this.turnos.set(listos);
            this.estado.set('listo');
          });
        },
        error: () => this.pintar(() => this.estado.set('error')),
      });
  }

  /**
   * Pinta el resultado de la carga al acabar la entrada de la cabecera: pintar el horario es una tarea larga del hilo
   * principal que, en plena entrada, da un tirón a la entradilla. Mientras, el esqueleto guarda el sitio (el bloque cae
   * al borde de la primera pantalla en escritorio y fuera en el móvil: sin saltos). Con menos movimiento, al momento.
   */
  private pintar(fn: () => void): void {
    this.cancelarPintado();
    this.cancelarPintado = this.finDeEntrada.cuandoTermine(() => this.zone.run(fn));
  }

  /** «desde 13 años» → «Desde 13 años» (etiqueta de «Cuánto» cuando hay varias filas). */
  mayuscula(texto: string): string {
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }
}
