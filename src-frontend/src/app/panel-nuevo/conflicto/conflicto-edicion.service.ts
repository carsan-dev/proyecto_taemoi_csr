import { DOCUMENT } from '@angular/common';
import { ApplicationRef, ComponentRef, EnvironmentInjector, Injectable, createComponent, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, Subscription, defer, first } from 'rxjs';

import { cerrarSweetAlertAbierto } from '../capas/capa-modal';
import {
  ComparacionEdicion,
  DatoEdicion,
  Elecciones,
  armarReenvio,
  compararEdicion,
  esConflictoDeEdicion,
} from './comparar-edicion';
import type { DatoEnConflicto, DialogoConflictoComponent, VistaConflicto } from './dialogo-conflicto.component';

/** Cómo se enseña el valor de un dato. */
export interface ValorDeDato {
  readonly texto: string;
  /** Texto de varias líneas (unas observaciones): sin negrita. */
  readonly largo?: boolean;
}

/** Un dato de la pantalla con sus textos. */
export interface DatoDePantalla<T> extends DatoEdicion<T> {
  /** El nombre del campo como se lee en la pantalla («Teléfono principal»). */
  readonly etiqueta: string;
  /** Lo que vale el dato en `valores`, en texto; también cuando está vacío («Sin precio»). */
  readonly mostrar: (valores: T) => ValorDeDato;
}

export interface PeticionConflicto<T extends object, R> {
  /** El 409 que lo empieza. */
  readonly error: unknown;
  /** Lo que la pantalla leyó al abrirse. */
  readonly leido: T;
  /** Lo que se envió en esa pulsación (no el formulario de ahora). */
  readonly mio: T;
  /** Todos los datos que la pantalla deja editar, en su orden: uno que falte aquí nunca se envía como mío. */
  readonly datos: readonly DatoDePantalla<T>[];
  /** Relee sin caché y con el error a cargo de la pantalla. */
  readonly leer: () => Observable<T>;
  /** El mismo guardado de la pantalla, con `antes` como lo leído. */
  readonly enviar: (valores: T, antes: T) => Observable<R>;
  /** «Volver a la ficha». */
  readonly volver: string;
  /** Falso cuando la ventana espera a la persona; verdadero cuando vuelve a leer o a enviar. */
  readonly alOcupar?: (ocupado: boolean) => void;
}

export type DesenlaceConflicto<T, R> =
  /** Lo mío está guardado. Sin `envio` no hizo falta pedirlo: la otra persona había escrito lo mismo. */
  | { readonly tipo: 'guardado'; readonly valores: T; readonly envio?: { readonly respuesta: R } }
  /** Se eligió lo que hay ahora y no quedaba nada por enviar: la pantalla pasa a `ahora`, sin aviso de éxito. */
  | { readonly tipo: 'sinCambios'; readonly ahora: T }
  /** Volvió sin guardar: la pantalla conserva lo escrito y lo que leyó al principio. */
  | { readonly tipo: 'cerrado' }
  /** No se pudo: la pantalla lo avisa como cualquier error al guardar y conserva lo escrito. */
  | { readonly tipo: 'error'; readonly error: unknown };

/**
 * Lleva el 409 de edición simultánea de una pantalla hasta su final (pieza 5): relee, compara, pregunta solo por lo que
 * cambiaron las dos personas y reenvía. El observable empieza al suscribirse, da un único desenlace y nunca falla.
 * Cancelar la suscripción cierra la ventana; un guardado ya enviado sigue su curso, sin que nadie espere su respuesta.
 */
@Injectable({ providedIn: 'root' })
export class ConflictoEdicionService {
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly documento = inject(DOCUMENT);
  private readonly router = inject(Router);

  resolver<T extends object, R>(peticion: PeticionConflicto<T, R>): Observable<DesenlaceConflicto<T, R>> {
    return new Observable((salida) => {
      const flujo = new FlujoConflicto<T, R>(
        peticion,
        () => this.cargarComponente(),
        (componente) => this.abrir(componente),
        (desenlace) => {
          salida.next(desenlace);
          salida.complete();
        }
      );
      flujo.empezar();
      return () => flujo.abandonar();
    });
  }

  /** Aparte del paquete inicial y de las pantallas: casi nunca hace falta. */
  protected cargarComponente(): Promise<typeof DialogoConflictoComponent> {
    return import('./dialogo-conflicto.component').then((m) => m.DialogoConflictoComponent);
  }

  private abrir(componente: typeof DialogoConflictoComponent): Ventana {
    cerrarSweetAlertAbierto(this.router);
    const ref = createComponent(componente, { environmentInjector: this.injector });
    this.appRef.attachView(ref.hostView);
    this.documento.body.appendChild(ref.location.nativeElement);
    return {
      ref,
      cerrar: () => {
        this.appRef.detachView(ref.hostView);
        ref.destroy();
      },
    };
  }
}

interface Ventana {
  readonly ref: ComponentRef<DialogoConflictoComponent>;
  readonly cerrar: () => void;
}

/**
 * - `trabajando`: leyendo o enviando por orden de la persona; no se cierra.
 * - `releyendo`: tras «Reintentar»; se puede cerrar.
 * - `eligiendo` y `fallo`: la ventana espera a la persona.
 */
type Fase = 'trabajando' | 'releyendo' | 'eligiendo' | 'fallo' | 'fin';

/** Respuestas de la relectura que no cambian por volver a pedirla. */
const SIN_REINTENTO: ReadonlySet<unknown> = new Set([401, 403, 404]);

class FlujoConflicto<T extends object, R> {
  private fase: Fase = 'trabajando';
  /** Lo último que vi antes de cada envío: al primer 409, lo leído; después, lo que había al reenviar. */
  private base: T;
  /** Lo que quiero que quede: al reenviar pasa a ser lo reenviado, con lo ya elegido dentro. */
  private mio: T;
  private ahora!: T;
  private comparacion!: ComparacionEdicion;
  /** El 409 que se enseña si no se puede seguir. */
  private error: unknown;
  /** Un reenvío sin preguntar por pulsación: si no, dos pantallas que guardan sin parar se perseguirían. */
  private quedaReenvio = true;
  /** Ya se envió algo elegido en la ventana: si vuelve a preguntar, es que otro 409 lo rechazó. */
  private haElegido = false;
  private lectura?: Subscription;
  private ventana?: Ventana;
  private precarga?: Promise<typeof DialogoConflictoComponent>;

  constructor(
    private readonly peticion: PeticionConflicto<T, R>,
    private readonly cargar: () => Promise<typeof DialogoConflictoComponent>,
    private readonly abrir: (componente: typeof DialogoConflictoComponent) => Ventana,
    private readonly alAcabar: (desenlace: DesenlaceConflicto<T, R>) => void
  ) {
    this.base = { ...peticion.leido };
    this.mio = { ...peticion.mio };
    this.error = peticion.error;
  }

  empezar(): void {
    // A la vez que la lectura: si la lectura falla por la conexión, la ventana que lo dice ya está aquí.
    this.precarga = this.cargar();
    this.precarga.catch(() => undefined);
    this.releer();
  }

  abandonar(): void {
    this.fase = 'fin';
    this.lectura?.unsubscribe();
    this.ventana?.cerrar();
    this.ventana = undefined;
  }

  private releer(): void {
    this.lectura = defer(() => this.peticion.leer())
      .pipe(first())
      .subscribe({
        next: (ahora) => this.intentar(() => this.decidir(ahora)),
        error: (error: unknown) => {
          // Ya no existe, o ya no hay sesión o permiso: reintentar no sirve, y la pantalla dice el motivo.
          if (SIN_REINTENTO.has((error as { status?: unknown } | null)?.status)) {
            this.acabar({ tipo: 'error', error });
            return;
          }
          this.esperar('fallo', { tipo: 'fallo' });
        },
      });
  }

  private decidir(ahora: T): void {
    const { datos } = this.peticion;
    this.ahora = ahora;
    this.comparacion = compararEdicion(this.base, this.mio, ahora, datos);
    if (this.comparacion.conflictos.length > 0) {
      this.esperar('eligiendo', {
        tipo: 'eleccion',
        datos: this.enConflicto(),
        otrosCambios: this.comparacion.mios.length > 0,
        otraVez: this.haElegido,
      });
      return;
    }
    const reenvio = armarReenvio(this.mio, ahora, datos, this.comparacion, {});
    if (!reenvio.cambia) {
      this.acabar({ tipo: 'guardado', valores: ahora });
      return;
    }
    if (!this.quedaReenvio) {
      this.acabar({ tipo: 'error', error: this.error });
      return;
    }
    this.quedaReenvio = false;
    this.enviar(reenvio.valores);
  }

  private enConflicto(): DatoEnConflicto[] {
    const claves = new Set(this.comparacion.conflictos);
    return this.peticion.datos
      .filter((dato) => claves.has(dato.clave))
      .map((dato) => ({
        clave: dato.clave,
        etiqueta: dato.etiqueta,
        mio: dato.mostrar(this.mio),
        ahora: dato.mostrar(this.ahora),
      }));
  }

  private elegir(elecciones: Elecciones): void {
    if (this.fase !== 'eligiendo') {
      return;
    }
    const reenvio = armarReenvio(this.mio, this.ahora, this.peticion.datos, this.comparacion, elecciones);
    if (!reenvio.cambia) {
      this.acabar({ tipo: 'sinCambios', ahora: this.ahora });
      return;
    }
    this.quedaReenvio = true;
    this.haElegido = true;
    this.enviar(reenvio.valores);
  }

  private enviar(valores: T): void {
    const antes = this.ahora;
    this.trabajar('trabajando');
    // Sin guardar la suscripción: cerrar la pantalla no corta un guardado a medias.
    defer(() => this.peticion.enviar(valores, antes))
      .pipe(first())
      .subscribe({
        next: (respuesta) => this.acabar({ tipo: 'guardado', valores, envio: { respuesta } }),
        error: (error: unknown) => {
          if (this.fase === 'fin') {
            return;
          }
          if (!esConflictoDeEdicion(error)) {
            this.acabar({ tipo: 'error', error });
            return;
          }
          // Lo que la persona ya vio y eligió es la nueva base: donde eligió lo de la otra, ese dato ya no es suyo y, si
          // vuelve a cambiar, manda lo que haya; donde eligió lo suyo, si cambia otra vez, se vuelve a preguntar.
          this.error = error;
          this.base = antes;
          this.mio = valores;
          this.releer();
        },
      });
  }

  private reintentar(): void {
    if (this.fase !== 'fallo') {
      return;
    }
    this.quedaReenvio = true;
    this.trabajar('releyendo');
    this.releer();
  }

  private cerrar(): void {
    if (this.fase !== 'trabajando') {
      this.acabar({ tipo: 'cerrado' });
    }
  }

  private trabajar(fase: 'trabajando' | 'releyendo'): void {
    const esperaba = this.fase === 'eligiendo' || this.fase === 'fallo';
    this.fase = fase;
    this.pintarFase();
    if (esperaba) {
      this.peticion.alOcupar?.(true);
    }
  }

  /** Enseña la ventana y espera a la persona. La primera vez puede tener que esperar a que cargue. */
  private esperar(fase: 'eligiendo' | 'fallo', vista: VistaConflicto): void {
    const pintar = (ventana: Ventana) => {
      this.fase = fase;
      ventana.ref.setInput('vista', vista);
      this.pintarFase();
      this.peticion.alOcupar?.(false);
    };
    if (this.ventana) {
      pintar(this.ventana);
      return;
    }
    this.precarga!.catch(() => this.cargar()).then(
      (componente) => {
        if (this.fase !== 'fin') {
          this.intentar(() => pintar(this.crearVentana(componente)));
        }
      },
      () => this.acabar({ tipo: 'error', error: this.error })
    );
  }

  private crearVentana(componente: typeof DialogoConflictoComponent): Ventana {
    const ventana = this.abrir(componente);
    this.ventana = ventana;
    const { instance } = ventana.ref;
    ventana.ref.setInput('volver', this.peticion.volver);
    instance.guardar.subscribe((elecciones) => this.intentar(() => this.elegir(elecciones)));
    instance.reintentar.subscribe(() => this.reintentar());
    instance.cerrar.subscribe(() => this.cerrar());
    return ventana;
  }

  private pintarFase(): void {
    if (this.ventana) {
      this.ventana.ref.setInput('guardando', this.fase === 'trabajando');
      this.ventana.ref.setInput('releyendo', this.fase === 'releyendo');
      this.ventana.ref.changeDetectorRef.detectChanges();
    }
  }

  /** Un fallo al comparar o al pintar acaba el flujo sin guardar nada: no puede quedarse a medias ni callado. */
  private intentar(paso: () => void): void {
    try {
      paso();
    } catch (error) {
      this.acabar({ tipo: 'error', error });
    }
  }

  private acabar(desenlace: DesenlaceConflicto<T, R>): void {
    if (this.fase === 'fin') {
      return;
    }
    // Primero se cierra: el foco vuelve a la pantalla y su aviso no se pinta dentro de la ventana.
    this.abandonar();
    this.alAcabar(desenlace);
  }
}
