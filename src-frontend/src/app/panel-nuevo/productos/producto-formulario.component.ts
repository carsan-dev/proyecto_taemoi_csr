import { Location } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, NavigationCancel, NavigationEnd, NavigationError, Router, RouterLink } from '@angular/router';
import { Observable, Subject, Subscription } from 'rxjs';
import { filter, map, take, takeUntil, tap } from 'rxjs/operators';

import { Producto } from '../../interfaces/producto';
import { EndpointsService } from '../../servicios/endpoints/endpoints.service';
import { AcentoEscuelaDirective } from '../acento-escuela.directive';
import { AvisosService } from '../avisos/avisos.service';
import { BloqueErrorComponent } from '../carga/bloque-error.component';
import { EsqueletoComponent } from '../carga/esqueleto.component';
import { LecturasPanelService } from '../carga/lecturas-panel.service';
import { esConflictoDeEdicion } from '../conflicto/comparar-edicion';
import { ConflictoEdicionService, DesenlaceConflicto } from '../conflicto/conflicto-edicion.service';
import { numero } from '../formato/formato-es';
import {
  CampoProducto,
  DATOS_PRODUCTO,
  ProductoLeido,
  ProductoPanel,
  cuerpoProducto,
  importeParaCampo,
  leerImporte,
  mensajesError,
  productoLeido,
  validarPrecio,
} from './productos-vista';

type Estado = 'cargando' | 'listo' | 'error' | 'invalido';

interface ErrorResumen {
  campo: CampoProducto;
  id: string;
  mensaje: string;
}

const EXITO_CREAR = 'Producto creado correctamente.';
const FALLO_CREAR = 'No se pudo crear el producto.';
const EXITO_EDITAR = 'Producto actualizado correctamente.';
const FALLO_EDITAR = 'No se pudo actualizar el producto.';

const IDS: Record<CampoProducto, string> = { concepto: 'producto-concepto', precio: 'producto-precio' };

/**
 * Crear y editar producto del panel nuevo (8b-3g): concepto, precio en es-ES («1.010,50», también con el punto decimal
 * de hoy) y «Lo puede vender el profesor», con etiquetas «obligatorio», resumen de errores arriba con enlaces a cada
 * campo y barra fija abajo con «Cancelar» y la acción (con errores, `aria-disabled`; «Guardando…» sin doble envío). Las
 * MISMAS peticiones que `CrearProductoComponent` y `EditarProductoComponent`: `POST /productos` y `PUT /productos/{id}`
 * con `{concepto, precio, vendibleProfesor}`, el precio como número (el mismo de hoy). El `PUT` lleva además `antes`, lo
 * que se leyó: la API solo guarda lo que cambió y da 409 si otra persona cambió lo mismo; entonces se pregunta qué se
 * guarda (`ConflictoEdicionService`). Sin SweetAlert2 ni cargador global. Va en su propio chunk detrás de `estilosPanelGuard` (`productosCrear` y `productosEditar/:id`).
 */
@Component({
  selector: 'app-producto-formulario',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AcentoEscuelaDirective, EsqueletoComponent, BloqueErrorComponent],
  templateUrl: './producto-formulario.component.html',
  styleUrls: ['./producto-formulario.component.scss'],
})
export class ProductoFormularioComponent implements OnInit, OnDestroy {
  private readonly endpoints = inject(EndpointsService);
  private readonly lecturas = inject(LecturasPanelService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly avisos = inject(AvisosService);
  private readonly conflictos = inject(ConflictoEdicionService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Los validadores de hoy (concepto obligatorio; precio obligatorio y mayor o igual a 0) más el formato del precio. */
  readonly form = inject(FormBuilder).nonNullable.group({
    concepto: ['', Validators.required],
    precio: ['', validarPrecio],
    vendibleProfesor: [false],
  });

  readonly ids = IDS;

  modo: 'crear' | 'editar' = 'crear';
  productoId: number | null = null;
  estado: Estado = 'listo';
  guardando = false;
  /** Se pulsó la acción con errores: el resumen se ve y cada error, bajo su campo. */
  intentado = false;

  /** El producto como lo devolvió la API la última vez (al abrir o al guardar), no como está en el formulario. */
  private leido: ProductoLeido | null = null;
  private lectura?: Subscription;
  private readonly destroy$ = new Subject<void>();
  /**
   * Sube al abrir otro producto, al recargar y al salir. Guardar no se cancela al salir, pero una respuesta de una
   * apertura anterior ya no toca la pantalla ni navega: solo avisa.
   */
  private apertura = 0;
  /** El 409 que se está resolviendo; su final cierra la ventana y avisa de lo que quedó sin guardar. */
  private conflicto?: Subscription;

  /** Desde que se pulsa hasta el desenlace, ventana incluida, no se escribe: el final repone el formulario y se perdería. */
  get bloqueado(): boolean {
    return this.guardando || !!this.conflicto;
  }

  get titulo(): string {
    return this.modo === 'crear' ? 'Crear producto' : 'Editar producto';
  }

  get subtitulo(): string {
    return this.modo === 'crear'
      ? 'Registra un producto o servicio para asignar a los alumnos'
      : 'Modifica la información del producto o servicio';
  }

  get accion(): string {
    return this.modo === 'crear' ? 'Crear producto' : 'Guardar cambios';
  }

  ngOnInit(): void {
    this.ruta.params.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      this.nuevaApertura();
      const bruto = params['id'];
      const id = Number(bruto);
      if (bruto !== undefined && (!Number.isInteger(id) || id <= 0)) {
        // `productosEditar/abc`: editar un producto que no existe, no crear uno.
        this.modo = 'editar';
        this.productoId = null;
        this.estado = 'invalido';
      } else if (bruto !== undefined) {
        this.modo = 'editar';
        this.productoId = id;
        this.cargar();
      } else {
        this.modo = 'crear';
        this.productoId = null;
        this.estado = 'listo';
      }
    });
  }

  ngOnDestroy(): void {
    this.lectura?.unsubscribe();
    this.nuevaApertura();
    this.destroy$.next();
    this.destroy$.complete();
  }

  private nuevaApertura(): void {
    this.apertura++;
    this.guardando = false;
    this.conflicto?.unsubscribe();
    this.conflicto = undefined;
  }

  // ------------------------------------------------------------------ lectura (editar)

  /** `GET /productos/{id}` de hoy. */
  cargar(): void {
    if (this.productoId === null) {
      return;
    }
    this.lectura?.unsubscribe();
    this.nuevaApertura();
    this.leido = null;
    this.estado = 'cargando';
    this.lectura = this.lecturas.producto(this.productoId).subscribe({
      next: (producto: ProductoPanel) => {
        this.ponerLeido(producto);
        this.estado = 'listo';
        this.cdr.markForCheck();
      },
      error: () => {
        this.estado = 'error';
        this.cdr.markForCheck();
      },
    });
  }

  /** El formulario y lo leído salen siempre de la misma respuesta: si no, guardar repondría un precio anterior. */
  private ponerLeido(producto: ProductoLeido | ProductoPanel): void {
    this.leido = productoLeido(producto);
    this.form.reset({
      concepto: producto?.concepto ?? '',
      precio: importeParaCampo(producto?.precio),
      vendibleProfesor: !!producto?.vendibleProfesor,
    });
  }

  // ------------------------------------------------------------------ errores

  private visibleError(campo: CampoProducto): boolean {
    const control = this.form.controls[campo];
    return control.invalid && (control.touched || this.intentado);
  }

  private mensajesDe(campo: CampoProducto): string[] {
    return mensajesError(campo, this.form.controls[campo].errors, this.form.controls[campo].value);
  }

  erroresDe(campo: CampoProducto): string[] {
    return this.visibleError(campo) ? this.mensajesDe(campo) : [];
  }

  get errores(): ErrorResumen[] {
    const lista: ErrorResumen[] = [];
    for (const campo of ['concepto', 'precio'] as CampoProducto[]) {
      for (const mensaje of this.mensajesDe(campo)) {
        lista.push({ campo, id: IDS[campo], mensaje });
      }
    }
    return lista;
  }

  get tituloResumen(): string {
    const n = this.errores.length;
    return n === 1 ? 'Revisa 1 campo antes de guardar' : `Revisa ${numero(n)} campos antes de guardar`;
  }

  describirCampo(campo: CampoProducto): string {
    const ids = [`${IDS[campo]}-ayuda`];
    if (this.erroresDe(campo).length) {
      ids.push(`${IDS[campo]}-error`);
    }
    return ids.join(' ');
  }

  irACampo(evento: Event, id: string): void {
    evento.preventDefault();
    const campo = this.host.nativeElement.querySelector<HTMLElement>(`#${id}`);
    campo?.focus();
    campo?.scrollIntoView?.({ block: 'center' });
  }

  /** Al salir del precio, si se lee bien, se escribe en es-ES («1010.5» pasa a «1.010,50»): se ve qué se ha entendido. */
  alSalirDelPrecio(): void {
    const control = this.form.controls.precio;
    const lectura = leerImporte(control.value);
    if (control.valid && lectura.estado === 'valido') {
      const canonico = importeParaCampo(lectura.valor);
      if (canonico !== control.value) {
        control.setValue(canonico);
      }
    }
  }

  // ------------------------------------------------------------------ guardar y cancelar

  guardar(): void {
    if (this.guardando || this.conflicto || this.estado !== 'listo') {
      return;
    }
    if (this.form.invalid) {
      this.intentado = true;
      this.form.markAllAsTouched();
      this.cdr.detectChanges();
      this.host.nativeElement.querySelector<HTMLElement>('.producto-form__resumen')?.focus();
      return;
    }
    const cuerpo = cuerpoProducto(this.form.getRawValue());
    if (this.modo === 'crear') {
      this.enviar(this.endpoints.crearProducto(cuerpo as unknown as Producto), EXITO_CREAR, (error) =>
        this.avisos.error(mensajeError(error, FALLO_CREAR))
      );
    } else if (this.productoId !== null && this.leido) {
      const id = this.productoId;
      const leido = this.leido;
      const apertura = this.apertura;
      this.enviar(this.actualizar(id, cuerpo, leido), EXITO_EDITAR, (error) => {
        if (esConflictoDeEdicion(error) && apertura === this.apertura) {
          this.resolverConflicto(id, leido, cuerpo, error);
        } else {
          this.avisos.error(mensajeError(error, FALLO_EDITAR));
        }
      });
    }
  }

  /** `PUT /productos/{id}`: el método declara `FormData`, pero recibe JSON. La respuesta pasa a ser lo leído. */
  private actualizar(id: number, valores: ProductoLeido, antes: ProductoLeido): Observable<unknown> {
    const apertura = this.apertura;
    return this.endpoints.actualizarProducto(id, { ...valores, antes } as unknown as FormData).pipe(
      tap((guardado: ProductoPanel | null) => {
        if (apertura === this.apertura && typeof guardado?.id === 'number') {
          this.ponerLeido(guardado);
        }
      })
    );
  }

  /** `POST /productos` o `PUT /productos/{id}` de hoy; al terminar, como hoy, a Productos. */
  private enviar(peticion: Observable<unknown>, exito: string, alFallar: (error: unknown) => void): void {
    const apertura = this.apertura;
    this.guardando = true;
    peticion.subscribe({
      next: () => this.guardado(exito, apertura),
      error: (error) => {
        if (apertura === this.apertura) {
          this.guardando = false;
          this.cdr.markForCheck();
        }
        alFallar(error);
      },
    });
  }

  private guardado(exito: string, apertura: number): void {
    this.avisos.exito(exito);
    if (apertura === this.apertura) {
      this.guardando = false;
      void this.router.navigate(['/productosListar']);
    }
  }

  // ------------------------------------------------------------------ otra persona cambió lo mismo

  /** Pregunta qué se guarda. `mio` es lo que se envió en esa pulsación, no lo que haya ahora en el formulario. */
  private resolverConflicto(id: number, leido: ProductoLeido, mio: ProductoLeido, error: unknown): void {
    const apertura = this.apertura;
    // El rechazo del que aún hay que avisar si se sale sin acabar; nulo mientras hay un reenvío en camino.
    let sinGuardar: unknown = error;
    let acabado = false;
    this.guardando = true;
    const seguimiento = this.conflictos
      .resolver<ProductoLeido, unknown>({
        error,
        leido,
        mio,
        datos: DATOS_PRODUCTO,
        volver: 'Volver al producto',
        leer: () => this.lecturas.producto(id).pipe(map((producto: ProductoPanel | null) => leidoDe(producto, id))),
        enviar: (valores, antes) => {
          sinGuardar = null;
          return this.actualizar(id, valores, antes).pipe(
            tap({
              next: () => {
                if (apertura !== this.apertura) {
                  this.avisos.exito(EXITO_EDITAR);
                }
              },
              error: (rechazo) => {
                sinGuardar = rechazo;
                if (apertura !== this.apertura) {
                  this.avisos.error(mensajeError(rechazo, FALLO_EDITAR));
                }
              },
            })
          );
        },
        alOcupar: (ocupado) => {
          this.guardando = ocupado;
          this.cdr.markForCheck();
        },
      })
      .subscribe((desenlace) => {
        acabado = true;
        this.conflicto = undefined;
        this.guardando = false;
        this.acabarConflicto(desenlace, apertura);
        this.cdr.markForCheck();
      });
    if (!acabado) {
      this.conflicto = seguimiento;
      seguimiento.add(() => {
        if (!acabado && sinGuardar !== null) {
          this.avisarAlLlegar(mensajeError(sinGuardar, FALLO_EDITAR));
        }
      });
    }
  }

  private acabarConflicto(desenlace: DesenlaceConflicto<ProductoLeido, unknown>, apertura: number): void {
    switch (desenlace.tipo) {
      case 'guardado':
        if (!desenlace.envio) {
          this.ponerLeido(desenlace.valores);
        }
        this.guardado(EXITO_EDITAR, apertura);
        break;
      case 'sinCambios':
        this.ponerLeido(desenlace.ahora);
        break;
      case 'error':
        this.avisos.error(mensajeError(desenlace.error, FALLO_EDITAR));
        break;
    }
  }

  /** Al cambiar de pantalla se quitan los avisos de error de la anterior: este se pone cuando ya se ha llegado. */
  private avisarAlLlegar(texto: string): void {
    if (!this.router.currentNavigation()) {
      this.avisos.error(texto);
      return;
    }
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError),
        take(1)
      )
      .subscribe(() => this.avisos.error(texto));
  }

  /** «Cancelar»: no envía nada y vuelve atrás, como hoy. */
  cancelar(): void {
    if (this.guardando) {
      return;
    }
    this.location.back();
  }
}

/** Lo que hay ahora en la API. Sin el producto en la respuesta, falla: si no, parecería que otra persona lo ha vaciado. */
function leidoDe(producto: ProductoPanel | null, id: number): ProductoLeido {
  if (producto?.id !== id) {
    throw new Error('La lectura no trae el producto.');
  }
  return productoLeido(producto);
}

/** El `mensaje` del servidor si lo trae (el 400 de renombrar con cargos); si no, el de hoy. */
function mensajeError(error: unknown, porDefecto: string): string {
  const mensaje = (error as { error?: { mensaje?: unknown } } | null)?.error?.mensaje;
  return typeof mensaje === 'string' && mensaje.trim() ? mensaje : porDefecto;
}
