import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { MailService } from '../../../../servicios/contacto/mail.service';
import { CORREO_ESCUELA, DIRECCION, MAPA_ESCUELA, NOMBRE_ESCUELA, TELEFONOS } from './datos-contacto';
import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { EscaparateBotonAvionComponent } from '../formularios/escaparate-boton-avion.component';

/** Número de WhatsApp de la escuela, en formato internacional sin «+» (el de la página de siempre). */
export const WHATSAPP_ESCUELA = '34625752354';

/** Deportes del formulario: el valor viaja tal cual en el mensaje; la etiqueta es la que se ve. */
export const DEPORTES_CONTACTO: readonly { valor: string; etiqueta: string }[] = [
  { valor: 'Taekwondo', etiqueta: 'Taekwondo' },
  { valor: 'Kickboxing Light', etiqueta: 'Kickboxing Light' },
  { valor: 'Pilates Balance', etiqueta: 'Pilates Balance' },
  { valor: 'Defensa Personal Femenina', etiqueta: 'Defensa personal femenina' },
  { valor: 'Acondicionamiento Físico', etiqueta: 'Acondicionamiento físico' },
];

export type EstadoEnvio = 'nada' | 'enviado' | 'fallo';

type Campo = 'nombre' | 'apellidos' | 'email' | 'asunto' | 'deportes' | 'mensaje' | 'consentimiento';

/** Orden de los campos en pantalla: el foco va al primero que falle. */
const ORDEN: readonly Campo[] = ['nombre', 'apellidos', 'email', 'asunto', 'deportes', 'mensaje', 'consentimiento'];

/**
 * Página de contacto de la web de Moiskimdo (fase 2 del rediseño, boceto «fase2-bloque1»): cómo llegar, las vías
 * directas (WhatsApp, teléfonos, correo) y el formulario de siempre (`POST /api/mail/enviar` o WhatsApp), con los
 * resultados dentro de la página.
 */
@Component({
  selector: 'app-escaparate-contacto',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    EscaparateInteriorComponent,
    EscaparateHojaComponent,
    EscaparateBotonAvionComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-contacto.component.html',
  styleUrl: './escaparate-contacto.component.scss',
})
export class EscaparateContactoComponent {
  private readonly mailService = inject(MailService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly avisoEnviado = viewChild.required<ElementRef<HTMLElement>>('avisoEnviado');
  private readonly botonAvion = viewChild(EscaparateBotonAvionComponent);

  readonly deportes = DEPORTES_CONTACTO;
  readonly nombreEscuela = NOMBRE_ESCUELA;
  readonly direccion = DIRECCION;
  readonly mapa = MAPA_ESCUELA;
  readonly telefonos = TELEFONOS;
  readonly correo = CORREO_ESCUELA;
  readonly enlacesCierre: readonly EnlaceCierre[] = [
    { texto: 'Ver horarios →', ruta: '/horarios' },
    { texto: 'Ver tarifas →', ruta: '/tarifas' },
  ];

  /** Mismos campos y validaciones que la página de contacto de siempre. */
  readonly form = new FormGroup({
    nombre: new FormControl('', { nonNullable: true, validators: Validators.required }),
    apellidos: new FormControl('', { nonNullable: true, validators: Validators.required }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    asunto: new FormControl('', { nonNullable: true, validators: Validators.required }),
    deportes: new FormControl<string[]>([], { nonNullable: true, validators: Validators.required }),
    mensaje: new FormControl('', { nonNullable: true, validators: Validators.required }),
    consentimiento: new FormControl(false, { nonNullable: true, validators: Validators.requiredTrue }),
  });

  readonly enviando = signal(false);
  readonly estado = signal<EstadoEnvio>('nada');

  /** El error de un campo se ve cuando ya se ha tocado (o se ha intentado enviar), como siempre. */
  error(campo: Campo): boolean {
    const control = this.form.controls[campo];
    return control.invalid && control.touched;
  }

  seleccionado(valor: string): boolean {
    return this.form.controls.deportes.value.includes(valor);
  }

  alternarDeporte(valor: string): void {
    const control = this.form.controls.deportes;
    const actuales = control.value;
    control.setValue(actuales.includes(valor) ? actuales.filter((d) => d !== valor) : [...actuales, valor]);
    control.markAsTouched();
  }

  enviarCorreo(): void {
    if (this.enviando() || !this.validar()) {
      return;
    }
    const { nombre, apellidos, email, asunto, mensaje, deportes } = this.form.getRawValue();
    this.estado.set('nada');
    this.enviando.set(true);
    this.mailService
      // El fallo se pinta en la página: sin el diálogo global del interceptor.
      .enviarMail({ nombre, apellidos, email, asunto, mensaje: `${mensaje}\nDeportes de interes: ${textoDeportes(deportes)}` }, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        // La respuesta se enseña cuando el avión del botón acaba (pieza 6); `enviando` sigue en pie hasta entonces.
        next: () =>
          this.presentar(true, () => {
            this.enviando.set(false);
            this.form.reset();
            this.estado.set('enviado');
            // El aviso tiene que estar pintado para recibir el foco.
            this.cdr.detectChanges();
            this.avisoEnviado().nativeElement.focus();
          }),
        error: () =>
          this.presentar(false, () => {
            this.enviando.set(false);
            this.estado.set('fallo');
          }),
      });
  }

  /** Enseña el resultado del envío cuando el avión ha salido (bien) o ha vuelto a su sitio (fallo). */
  private presentar(ok: boolean, mostrar: () => void): void {
    const boton = this.botonAvion();
    if (boton) boton.aterrizar(ok, mostrar);
    else mostrar();
  }

  enviarWhatsApp(): void {
    if (!this.validar()) {
      return;
    }
    const { nombre, apellidos, email, asunto, mensaje, deportes } = this.form.getRawValue();
    const texto =
      `Nombre completo: ${nombre} ${apellidos}\nCorreo electrónico: ${email}\nAsunto: ${asunto}\n` +
      `Deportes de interes: ${textoDeportes(deportes)}\nCuerpo del mensaje: ${mensaje}`;
    window.open(`https://wa.me/${WHATSAPP_ESCUELA}?text=${encodeURIComponent(texto)}`, '_blank');
  }

  /** Con errores, los enseña todos y lleva el foco al primero. */
  private validar(): boolean {
    if (this.form.valid) {
      return true;
    }
    this.form.markAllAsTouched();
    this.cdr.detectChanges();
    const primero = ORDEN.find((campo) => this.form.controls[campo].invalid);
    const selector = primero === 'deportes' ? '.deportes-chips input' : `#c-${primero}`;
    this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus();
    return false;
  }
}

function textoDeportes(deportes: string[]): string {
  return deportes.length ? deportes.join(', ') : 'No especificado';
}
