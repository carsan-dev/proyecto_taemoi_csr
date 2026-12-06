import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { ClaseEscaparate, EscaparateReservaService } from '../escaparate-reserva.service';
import {
  EDAD_MAXIMA,
  EDAD_MINIMA,
  ErroresFormulario,
  MAX_CONTACTO,
  MAX_NOMBRE,
  construirSolicitud,
  validarSolicitud,
} from './solicitud-clase-prueba';
import { SolicitudClasePruebaService } from './solicitud-clase-prueba.service';
import { EscaparateValeComponent } from './escaparate-vale/escaparate-vale.component';
import { NOMBRES_CLASE } from './vale-clase-gratis';

type Estado = 'editando' | 'enviando' | 'fallo' | 'hecho';

const SIN_ERRORES: ErroresFormulario = { nombre: false, contacto: false, edad: false };

/** Chips de «¿Qué clase te interesa?», en el orden de la maqueta. */
const CLASES: ReadonlyArray<{ valor: ClaseEscaparate; texto: string }> = [
  { valor: 'nose', texto: 'Aún no lo sé' },
  { valor: 'tkd-inf', texto: NOMBRES_CLASE['tkd-inf'] },
  { valor: 'tkd', texto: NOMBRES_CLASE.tkd },
  { valor: 'kick', texto: NOMBRES_CLASE.kick },
  { valor: 'pilates', texto: NOMBRES_CLASE.pilates },
  { valor: 'dpf', texto: NOMBRES_CLASE.dpf },
  { valor: 'acondicionamiento', texto: NOMBRES_CLASE.acondicionamiento },
];

/**
 * Formulario «Pide tu clase de prueba gratis» (columna derecha de la reserva). La clase y el «para quién» viven en
 * `EscaparateReservaService`: los fijan los botones «Probar gratis →» y los chips de aquí. Valida al enviar (y, tras
 * el primer intento, mientras se corrige); si el envío falla, los datos se quedan donde estaban.
 */
@Component({
  selector: 'app-escaparate-reserva-formulario',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, EscaparateValeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-reserva-formulario.component.html',
  styleUrl: './escaparate-reserva-formulario.component.scss',
})
export class EscaparateReservaFormularioComponent {
  protected readonly reserva = inject(EscaparateReservaService);
  private readonly envio = inject(SolicitudClasePruebaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  protected readonly clases = CLASES;
  protected readonly maxNombre = MAX_NOMBRE;
  protected readonly maxContacto = MAX_CONTACTO;
  protected readonly edadMinima = EDAD_MINIMA;
  protected readonly edadMaxima = EDAD_MAXIMA;

  protected readonly formulario = new FormGroup({
    nombre: new FormControl('', { nonNullable: true }),
    contacto: new FormControl('', { nonNullable: true }),
    edad: new FormControl<number | null>(null),
    // Campo trampa: las personas no lo ven ni lo alcanzan; un bot lo rellena.
    web: new FormControl('', { nonNullable: true }),
  });

  protected readonly estado = signal<Estado>('editando');
  /** Lo que lleva el vale tras el envío: solo en memoria, mientras dura la página. */
  protected readonly vale = signal<{ nombre: string; clase: ClaseEscaparate; fecha: Date } | null>(null);
  /** Hasta el primer «Pedir mi clase gratis» no se marca nada. */
  private readonly intentado = signal(false);

  private readonly valores = toSignal(this.formulario.valueChanges.pipe(map(() => this.formulario.getRawValue())), {
    initialValue: this.formulario.getRawValue(),
  });

  protected readonly errores = computed<ErroresFormulario>(() =>
    this.intentado() ? validarSolicitud({ ...this.valores(), quien: this.reserva.quien() }) : SIN_ERRORES,
  );

  protected readonly paraPeque = computed(() => this.reserva.quien() === 'peque');

  private readonly campoNombre = viewChild<ElementRef<HTMLInputElement>>('campoNombre');
  private readonly campoContacto = viewChild<ElementRef<HTMLInputElement>>('campoContacto');
  private readonly campoEdad = viewChild<ElementRef<HTMLInputElement>>('campoEdad');
  private readonly notaHecho = viewChild<ElementRef<HTMLElement>>('notaHecho');

  enviar(): void {
    // Sin doble envío: mientras uno está en marcha (o ya llegó), otro «submit» no hace nada.
    if (this.estado() === 'enviando' || this.estado() === 'hecho') {
      return;
    }
    this.intentado.set(true);
    const { web, ...campos } = this.formulario.getRawValue();
    const datos = { ...campos, quien: this.reserva.quien() };
    const errores = validarSolicitud(datos);
    if (errores.nombre || errores.contacto || errores.edad) {
      // El foco va al primer campo con error, en el orden en que se ven.
      const primero = errores.nombre ? this.campoNombre() : errores.contacto ? this.campoContacto() : this.campoEdad();
      primero?.nativeElement.focus();
      return;
    }

    const solicitud = construirSolicitud({ ...datos, clase: this.reserva.clase() });
    this.estado.set('enviando');
    // El éxito es la respuesta (`next`), no el cierre del flujo: al destruirse el componente a mitad de envío,
    // `takeUntilDestroyed` completa sin respuesta y no debe contarse como enviado.
    this.envio
      .enviar(solicitud, web)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => this.estado.set('fallo'),
        next: () => {
          this.vale.set({ nombre: solicitud.nombre, clase: solicitud.clase, fecha: new Date() });
          this.estado.set('hecho');
          // El formulario desaparece con el foco dentro: se lleva a la nota para que se lea y no se pierda.
          afterNextRender(() => this.notaHecho()?.nativeElement.focus(), { injector: this.injector });
        },
      });
  }
}
