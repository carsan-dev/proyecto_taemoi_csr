import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, HostListener, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { map, tap } from 'rxjs/operators';

import { CatalogoService } from '../../../features/catalogo/catalogo.service';
import { mensajeDeErrorApi } from '../../../servicios/plataforma/deportes-plataforma.service';
import { AcentoEscuelaDirective } from '../../acento-escuela.directive';
import { AvisosService } from '../../avisos/avisos.service';
import { BloqueErrorComponent } from '../../carga/bloque-error.component';
import { BotonOcupadoComponent } from '../../carga/boton-ocupado.component';
import { EsqueletoComponent } from '../../carga/esqueleto.component';
import { DatoAusenteError, esConflictoDeEdicion } from '../../conflicto/comparar-edicion';
import { ConflictoEdicionService, DesenlaceConflicto } from '../../conflicto/conflicto-edicion.service';
import { ConfirmacionService } from '../../dialogo/confirmacion.service';
import { textoSalirSinGuardar } from '../../productos-alumno/productos-alumno-vista';
import {
  CampoPrecio,
  EdicionTarifas,
  ErrorTarifa,
  TarifaCambio,
  TarifaEscuela,
  TarifasDeDeporte,
  TarifasEscuelaService,
  ValoresTarifas,
  avisoTarifa,
  cambiosDeTarifas,
  cambiosTarifa,
  camposPrecio,
  copiarTarifas,
  datosDeTarifas,
  edicionDeTarifas,
  erroresDeTarifas,
  peticionTarifas,
  precioModificado,
  resumenTarifas,
  tarifasPorReenviar,
  textoAlumnos,
  textoCambiosTarifas,
  textoSinPrecio,
  tienePrecio,
  valoresDeTarifas,
} from './tarifas-escuela';

/** El mismo motivo que da la API al guardar una tarifa que ya no está. */
const TARIFA_AUSENTE = 'Hay una tarifa que no está en la lista de la escuela.';

/**
 * Escuela › Tarifas (boceto del catálogo común, estados 12-15; d592, d596): un bloque plegable por deporte, como en
 * Configuración, el primero abierto; en cada tarifa, su precio al mes (dos en Padres e hijos), si está activa y cuántos
 * alumnos la tienen. Sin precio no se activa: el interruptor lo explica y, si se pulsa, el campo pide el precio. Los
 * avisos de lo que pasa con los alumnos que ya la tienen van en la fila, sin diálogos. Los cambios, por campo, en la
 * barra inferior. Si otra persona cambió los mismos precios, se pregunta cuál se guarda. Solo el propietario (`adminOnlyGuard`). Usa los estilos de Configuración y añade los suyos.
 */
@Component({
  selector: 'pn-tarifas-escuela',
  standalone: true,
  imports: [AcentoEscuelaDirective, BloqueErrorComponent, BotonOcupadoComponent, EsqueletoComponent],
  templateUrl: './tarifas-escuela.component.html',
  styleUrls: ['../configuracion/configuracion.component.scss', './tarifas-escuela.component.scss'],
})
export class TarifasEscuelaComponent implements OnInit {
  private readonly servicio = inject(TarifasEscuelaService);
  private readonly catalogo = inject(CatalogoService);
  private readonly avisos = inject(AvisosService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly conflictos = inject(ConflictoEdicionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  deportes: TarifasDeDeporte[] | null = null;
  edicion: EdicionTarifas = {};
  abiertos: Record<string, boolean> = {};
  cargando = true;
  error = false;
  guardando = false;
  /** Errores bajo los campos, por id de tarifa. */
  errores: Record<number, ErrorTarifa> = {};

  /** El 409 que se está resolviendo; su final cierra la ventana. */
  private conflicto?: Subscription;
  /** Guardar no se cancela al salir: si falla, se avisa igual, pero la respuesta ya no toca la pantalla. */
  private destruida = false;

  readonly camposPrecio = camposPrecio;
  readonly textoAlumnos = textoAlumnos;
  readonly textoSinPrecio = textoSinPrecio;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destruida = true;
      this.conflicto?.unsubscribe();
    });
  }

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = false;
    this.servicio
      .tarifas()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lista) => {
          this.ponerGuardadas(lista ?? []);
          this.abiertos = lista?.length ? { [lista[0].deporteCodigo]: true } : {};
          this.cargando = false;
        },
        error: () => {
          this.cargando = false;
          this.error = true;
        },
      });
  }

  private ponerGuardadas(lista: TarifasDeDeporte[]): void {
    this.deportes = lista;
    this.edicion = edicionDeTarifas(lista);
    this.errores = {};
  }

  get numCambios(): number {
    return this.deportes ? cambiosDeTarifas(this.deportes, this.edicion) : 0;
  }

  get textoCambios(): string {
    return textoCambiosTarifas(this.numCambios);
  }

  // ------------------------------------------------------------------ bloques

  abierto(d: TarifasDeDeporte): boolean {
    return !!this.abiertos[d.deporteCodigo];
  }

  alternarBloque(d: TarifasDeDeporte): void {
    this.abiertos = { ...this.abiertos, [d.deporteCodigo]: !this.abierto(d) };
  }

  resumen(d: TarifasDeDeporte): string {
    return resumenTarifas(d, this.edicion);
  }

  deporteModificado(d: TarifasDeDeporte): boolean {
    return d.tarifas.some((t) => this.tarifaModificada(t));
  }

  // ------------------------------------------------------------------ filas

  tarifaModificada(t: TarifaEscuela): boolean {
    return cambiosTarifa(t, this.edicion[t.id]) > 0;
  }

  valor(t: TarifaEscuela, campo: CampoPrecio): string {
    return this.edicion[t.id]?.[campo] ?? '';
  }

  activa(t: TarifaEscuela): boolean {
    return !!this.edicion[t.id]?.activa;
  }

  /** Sin precio (o sin los dos) y apagada: el interruptor no se puede encender. */
  bloqueada(t: TarifaEscuela): boolean {
    return !this.activa(t) && !tienePrecio(t, this.edicion[t.id]);
  }

  errorEn(t: TarifaEscuela, campo: CampoPrecio): boolean {
    return this.errores[t.id]?.campo === campo;
  }

  aviso(t: TarifaEscuela): string | null {
    return avisoTarifa(t, this.edicion[t.id]);
  }

  precioModificado(t: TarifaEscuela, campo: CampoPrecio): boolean {
    return precioModificado(t, campo, this.edicion[t.id]);
  }

  idCampo(t: TarifaEscuela, campo: CampoPrecio): string {
    return `tar-${t.id}-${campo}`;
  }

  escribir(t: TarifaEscuela, campo: CampoPrecio, evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    const copia = copiarTarifas(this.edicion);
    copia[t.id][campo] = valor;
    this.edicion = copia;
    if (this.errores[t.id]) {
      const resto = { ...this.errores };
      delete resto[t.id];
      this.errores = resto;
    }
  }

  alternarActiva(t: TarifaEscuela): void {
    if (this.guardando) return;
    if (this.bloqueada(t)) {
      // Estado 13: al intentar activar sin precio, el campo lo pide.
      const campo = camposPrecio(t).find((c) => !this.valor(t, c).trim()) ?? camposPrecio(t)[0];
      this.errores = { ...this.errores, [t.id]: { id: t.id, campo, mensaje: textoSinPrecio(t) } };
      this.enfocar(this.idCampo(t, campo));
      return;
    }
    const copia = copiarTarifas(this.edicion);
    copia[t.id].activa = !copia[t.id].activa;
    this.edicion = copia;
  }

  private enfocar(id: string): void {
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(`#${id}`)?.focus());
  }

  // ------------------------------------------------------------------ barra

  descartar(): void {
    if (this.guardando || !this.deportes) return;
    this.ponerGuardadas(this.deportes);
  }

  guardar(): void {
    if (this.guardando || this.conflicto || !this.deportes || !this.numCambios) return;
    const errores = erroresDeTarifas(this.deportes, this.edicion);
    if (errores.length) {
      this.errores = Object.fromEntries(errores.map((e) => [e.id, e]));
      const primero = errores[0];
      const deporte = this.deportes.find((d) => d.tarifas.some((t) => t.id === primero.id));
      if (deporte) this.abiertos = { ...this.abiertos, [deporte.deporteCodigo]: true };
      this.enfocar(`tar-${primero.id}-${primero.campo}`);
      return;
    }
    const lista = this.deportes;
    const enviadas = peticionTarifas(lista, this.edicion);
    this.guardando = true;
    this.servicio.guardar(enviadas).subscribe({
      next: (guardadas) => this.alGuardar(guardadas),
      error: (e) => {
        if (esConflictoDeEdicion(e) && !this.destruida) {
          this.resolverConflicto(lista, enviadas, e);
        } else {
          this.alFallar(e);
        }
      },
    });
  }

  private alGuardar(lista: TarifasDeDeporte[]): void {
    if (!this.destruida) {
      this.guardando = false;
      this.ponerGuardadas(lista ?? []);
    }
    this.avisos.exito('Tarifas guardadas.');
    this.recargarCatalogo();
  }

  /**
   * El catálogo de la sesión guarda los precios: la ficha, el alta y la preinscripción rellenan la cuantía con él, así
   * que se vuelve a pedir para que no se asigne el precio viejo.
   */
  private recargarCatalogo(): void {
    this.catalogo.recargar().subscribe({ error: () => undefined });
  }

  /** Lo escrito se queda: se avisa y, si el API dice qué tarifa falla, se marca en su fila. */
  private alFallar(e: unknown): void {
    const mensaje = e instanceof DatoAusenteError ? TARIFA_AUSENTE : (mensajeDeErrorApi(e) ?? 'No se pudieron guardar las tarifas.');
    this.avisos.error(mensaje);
    if (!this.destruida) {
      this.guardando = false;
      this.marcarErrorDelApi(e, mensaje);
    }
  }

  /**
   * Otra persona cambió lo mismo: pregunta por todas las tarifas enviadas (el 409 solo nombra la primera) y reenvía las
   * que cambian respecto a lo que hay ahora.
   */
  private resolverConflicto(lista: TarifasDeDeporte[], enviadas: TarifaCambio[], error: unknown): void {
    /** La última lectura completa, con las tarifas que no se tocaron. */
    let releidas = lista;
    let acabado = false;
    const seguimiento = this.conflictos
      .resolver<ValoresTarifas, TarifasDeDeporte[]>({
        error,
        leido: valoresDeTarifas(enviadas.map((t) => ({ ...t.antes, id: t.id }))),
        mio: valoresDeTarifas(enviadas),
        datos: datosDeTarifas(lista, enviadas),
        volver: 'Volver a las tarifas',
        leer: () =>
          this.servicio.tarifas().pipe(
            map((ahora) => {
              const valores = valoresDeTarifas(ahora.flatMap((d) => d.tarifas));
              releidas = ahora;
              return valores;
            })
          ),
        enviar: (valores, antes) =>
          this.servicio.guardar(tarifasPorReenviar(enviadas, valores, antes)).pipe(
            // Si ya se ha salido, nadie más recibe la respuesta.
            tap({
              next: (guardadas) => this.destruida && this.alGuardar(guardadas),
              error: (e) => this.destruida && this.alFallar(e),
            })
          ),
        alOcupar: (ocupado) => (this.guardando = ocupado),
      })
      .subscribe((desenlace) => {
        acabado = true;
        this.conflicto = undefined;
        this.guardando = false;
        this.acabarConflicto(desenlace, releidas);
      });
    if (!acabado) {
      this.conflicto = seguimiento;
    }
  }

  private acabarConflicto(desenlace: DesenlaceConflicto<ValoresTarifas, TarifasDeDeporte[]>, releidas: TarifasDeDeporte[]): void {
    switch (desenlace.tipo) {
      case 'guardado':
        this.alGuardar(desenlace.envio ? desenlace.envio.respuesta : releidas);
        break;
      case 'sinCambios':
        this.ponerGuardadas(releidas);
        this.recargarCatalogo();
        break;
      case 'error':
        this.alFallar(desenlace.error);
        break;
    }
  }

  /** 400 `{mensaje, id, codigo}`: marca el campo de esa tarifa, abre su bloque y lo enfoca. */
  private marcarErrorDelApi(e: unknown, mensaje: string): void {
    const id = e instanceof HttpErrorResponse ? e.error?.id : undefined;
    if (typeof id !== 'number' || !this.deportes) return;
    const deporte = this.deportes.find((d) => d.tarifas.some((t) => t.id === id));
    const t = deporte?.tarifas.find((x) => x.id === id);
    if (!deporte || !t) return;
    const campo = camposPrecio(t).find((c) => !this.valor(t, c).trim()) ?? camposPrecio(t)[0];
    this.errores = { [id]: { id, campo, mensaje } };
    this.abiertos = { ...this.abiertos, [deporte.deporteCodigo]: true };
    this.enfocar(this.idCampo(t, campo));
  }

  async puedeSalir(): Promise<boolean> {
    if (!this.numCambios && !this.guardando) {
      return true;
    }
    const r = await this.confirmacion.confirmar({
      titulo: '¿Salir sin guardar?',
      mensaje: textoSalirSinGuardar(this.numCambios),
      accion: 'Salir sin guardar',
      cancelar: 'Seguir editando',
      destructivo: true,
      nombre: 'salir-sin-guardar',
    });
    return r.confirmado;
  }

  @HostListener('window:beforeunload', ['$event'])
  antesDeDescargar(evento: BeforeUnloadEvent): void {
    if (this.numCambios || this.guardando) {
      evento.preventDefault();
      evento.returnValue = '';
    }
  }
}
