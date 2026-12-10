import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import {
  AplicaGrado,
  DeportesPlataformaService,
  FichaDeporte,
  mensajeDeErrorApi,
} from '../../../servicios/plataforma/deportes-plataforma.service';
import { AcentoEscuelaDirective } from '../../acento-escuela.directive';
import { AvisosService } from '../../avisos/avisos.service';
import { BloqueErrorComponent } from '../../carga/bloque-error.component';
import { BotonOcupadoComponent } from '../../carga/boton-ocupado.component';
import { CinturonComponent } from '../../cinturon/cinturon.component';
import { ConfirmacionService } from '../../dialogo/confirmacion.service';
import { plural } from '../../formato/formato-es';
import { textoSalirSinGuardar } from '../../productos-alumno/productos-alumno-vista';
import {
  EdicionFicha,
  FilaGrado,
  OPCIONES_APLICA,
  admiteAdultos,
  admiteMenores,
  anadirGrado,
  aplicarAplicaA,
  codigoDesdeNombre,
  contarCambios,
  copiar,
  deshacerQuitar,
  edicionDesdeFicha,
  edicionVacia,
  estadoFila,
  mover,
  peticionDesde,
  quitarGrado,
  textoCambios,
  textoEntradilla,
  textoGuardado,
  validarEdicion,
} from './ficha-deporte-vista';

/**
 * Ficha de un deporte del catálogo (boceto, estados 3-5; «Nuevo deporte» es la misma ficha vacía). Datos (nombre,
 * tiene grados, edad adulta, competición y licencia, d587) y grados en orden de progresión: cinturón con su editor de
 * color (abajo y arriba), nombre, «A quién aplica» (d586, d590) y meses de menores y adultos (las celdas que no aplican,
 * deshabilitadas, d591). Subir y bajar sin arrastrar; quitar deja el grado tachado con «Deshacer» hasta guardar. Los
 * cambios van a la barra inferior y se guardan todos o ninguno; tras guardar, el aviso de que las escuelas no cambian
 * hasta que se sincronicen (d575). Solo la plataforma (`plataformaGuard`).
 */
@Component({
  selector: 'pn-ficha-deporte',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink, AcentoEscuelaDirective, BloqueErrorComponent, BotonOcupadoComponent, CinturonComponent],
  templateUrl: './ficha-deporte.component.html',
  styleUrls: ['./ficha-deporte.component.scss'],
})
export class FichaDeporteComponent implements OnInit {
  private readonly servicio = inject(DeportesPlataformaService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly avisos = inject(AvisosService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly opcionesAplica = OPCIONES_APLICA;
  readonly admiteMenores = admiteMenores;
  readonly admiteAdultos = admiteAdultos;
  readonly codigoDesdeNombre = codigoDesdeNombre;

  /** null: deporte nuevo. */
  deporteId: number | null = null;
  readonly ficha = signal<FichaDeporte | null>(null);
  readonly cargando = signal(true);
  readonly error = signal(false);
  readonly guardando = signal(false);
  readonly original = signal<EdicionFicha>(edicionVacia());
  readonly edicion = signal<EdicionFicha>(edicionVacia());
  /** Grado con el editor de color abierto. */
  readonly colorAbierto = signal<string | null>(null);
  /** Control marcado con el error de la última validación. */
  readonly campoConError = signal<string | null>(null);

  readonly cambios = computed(() => contarCambios(this.original(), this.edicion()));
  readonly textoBarra = computed(() => textoCambios(this.cambios()));
  readonly filaColor = computed(() => this.edicion().grados.find((g) => g.clave === this.colorAbierto()) ?? null);
  readonly vigentes = computed(() => this.edicion().grados.filter((g) => !g.quitado));

  get nueva(): boolean {
    return this.deporteId === null;
  }

  get titulo(): string {
    return this.ficha()?.nombre ?? 'Nuevo deporte';
  }

  get entradilla(): string {
    const ficha = this.ficha();
    return ficha ? textoEntradilla(ficha) : '';
  }

  ngOnInit(): void {
    const id = this.ruta.snapshot.paramMap.get('id');
    this.deporteId = id && id !== 'nuevo' ? Number(id) : null;
    this.cargar();
  }

  cargar(): void {
    if (this.deporteId === null) {
      this.ponerEdicion(edicionVacia());
      this.cargando.set(false);
      return;
    }
    this.cargando.set(true);
    this.error.set(false);
    this.servicio
      .ficha(this.deporteId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ficha) => {
          this.ficha.set(ficha);
          this.ponerEdicion(edicionDesdeFicha(ficha));
          this.cargando.set(false);
        },
        error: () => {
          this.cargando.set(false);
          this.error.set(true);
        },
      });
  }

  private ponerEdicion(e: EdicionFicha): void {
    this.original.set(e);
    this.edicion.set(copiar(e));
    this.colorAbierto.set(null);
    this.campoConError.set(null);
  }

  /** Cambia la edición: una copia, para que las señales vean el cambio. */
  private editar(cambio: (e: EdicionFicha) => EdicionFicha | void): void {
    const copia = copiar(this.edicion());
    const resultado = cambio(copia);
    this.edicion.set(resultado ?? copia);
    this.campoConError.set(null);
  }

  // ------------------------------------------------------------------ datos

  escribirNombre(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.editar((e) => void (e.nombre = valor));
  }

  escribirEdad(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.editar((e) => void (e.edadAdulto = valor));
  }

  elegir(campo: 'tieneGrados' | 'permiteCompeticion' | 'requiereLicencia', valor: boolean): void {
    if (this.guardando()) return;
    this.editar((e) => void (e[campo] = valor));
  }

  // ------------------------------------------------------------------ grados

  numero(fila: FilaGrado): number {
    return this.vigentes().indexOf(fila) + 1;
  }

  esPrimero(fila: FilaGrado): boolean {
    return this.vigentes()[0] === fila;
  }

  esUltimo(fila: FilaGrado): boolean {
    const v = this.vigentes();
    return v[v.length - 1] === fila;
  }

  marcas(fila: FilaGrado) {
    return estadoFila(this.original(), fila);
  }

  escribirGrado(fila: FilaGrado, campo: 'nombre' | 'menor' | 'adulto', evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.editar((e) => {
      const f = e.grados.find((g) => g.clave === fila.clave);
      if (f) f[campo] = valor;
    });
  }

  elegirAplica(fila: FilaGrado, evento: Event): void {
    const valor = (evento.target as HTMLSelectElement).value as AplicaGrado;
    this.editar((e) => {
      const f = e.grados.find((g) => g.clave === fila.clave);
      if (f) aplicarAplicaA(f, valor);
    });
  }

  subir(fila: FilaGrado): void {
    this.editar((e) => mover(e, fila.clave, -1));
    this.enfocarTras(`[data-mover="subir"][data-grado="${fila.clave}"]`, `[data-mover="bajar"][data-grado="${fila.clave}"]`);
  }

  bajar(fila: FilaGrado): void {
    this.editar((e) => mover(e, fila.clave, 1));
    this.enfocarTras(`[data-mover="bajar"][data-grado="${fila.clave}"]`, `[data-mover="subir"][data-grado="${fila.clave}"]`);
  }

  quitar(fila: FilaGrado): void {
    if (this.colorAbierto() === fila.clave) this.colorAbierto.set(null);
    this.editar((e) => quitarGrado(e, fila.clave));
    this.enfocarTras(`[data-deshacer="${fila.clave}"]`);
  }

  deshacer(fila: FilaGrado): void {
    this.editar((e) => deshacerQuitar(e, fila.clave));
    this.enfocarTras(`[data-quitar="${fila.clave}"]`);
  }

  anadir(): void {
    this.editar((e) => anadirGrado(e));
    const nueva = this.edicion().grados[this.edicion().grados.length - 1];
    this.enfocarTras(`#fd-nombre-${nueva.clave}`);
  }

  alternarColor(fila: FilaGrado): void {
    this.colorAbierto.set(this.colorAbierto() === fila.clave ? null : fila.clave);
  }

  escribirColor(fila: FilaGrado, campo: 'color1' | 'color2', evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value.trim().toUpperCase();
    this.editar((e) => {
      const f = e.grados.find((g) => g.clave === fila.clave);
      if (f) f[campo] = valor;
    });
  }

  /** Valor para `<input type="color">`: un hex válido o blanco. */
  colorNativo(valor: string): string {
    return /^#[0-9A-F]{6}$/i.test(valor) ? valor.toLowerCase() : '#ffffff';
  }

  etiquetaCinto(fila: FilaGrado): string {
    const nombre = fila.nombre.trim() || `grado ${this.numero(fila)}`;
    const colores = fila.color2 ? `${fila.color1} abajo y ${fila.color2} arriba` : fila.color1;
    return `Color de ${nombre}: ${colores}. Cambiar`;
  }

  nombreFila(fila: FilaGrado): string {
    return fila.nombre.trim() || `grado ${this.numero(fila)}`;
  }

  /** El foco tras un cambio que mueve o sustituye el botón pulsado. */
  private enfocarTras(...selectores: string[]): void {
    setTimeout(() => {
      for (const s of selectores) {
        const el = this.host.nativeElement.querySelector<HTMLElement>(s);
        if (el && !(el as HTMLButtonElement).disabled) {
          el.focus();
          if (el.ownerDocument.activeElement === el) return;
        }
      }
    });
  }

  // ------------------------------------------------------------------ barra de cambios

  descartar(): void {
    if (this.guardando()) return;
    this.ponerEdicion(this.original());
  }

  guardar(): void {
    if (this.guardando() || !this.cambios()) return;
    const error = validarEdicion(this.edicion());
    if (error) {
      this.campoConError.set(error.campo);
      if (error.campo.startsWith('cinto-')) this.colorAbierto.set(error.campo.slice(6));
      this.avisos.error(error.mensaje);
      this.enfocarTras(`#fd-${error.campo}`, `#fd-${error.campo} button`);
      return;
    }
    this.guardando.set(true);
    const peticion = peticionDesde(this.edicion());
    const llamada = this.deporteId === null ? this.servicio.crear(peticion) : this.servicio.guardar(this.deporteId, peticion);
    llamada.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (ficha) => {
        this.guardando.set(false);
        this.ficha.set(ficha);
        this.ponerEdicion(edicionDesdeFicha(ficha));
        this.avisarGuardado(ficha);
        if (this.deporteId === null) {
          this.deporteId = ficha.id;
          void this.router.navigate(['/plataformaDeportes', ficha.id], { replaceUrl: true });
        }
      },
      // Lo escrito se queda: solo se avisa con el mensaje de la API.
      error: (e) => {
        this.guardando.set(false);
        this.avisos.error(mensajeDeErrorApi(e) ?? `No se pudo guardar ${this.ficha()?.nombre ?? 'el deporte'}.`);
      },
    });
  }

  /** Estado 5: «Taekwondo guardado.» y que las escuelas no cambian hasta sincronizarlas, con «Ver escuelas». */
  private avisarGuardado(ficha: FichaDeporte): void {
    const detalle = textoGuardado(ficha);
    const texto = detalle ? `${ficha.nombre} guardado. ${detalle}` : `${ficha.nombre} guardado.`;
    if (!ficha.escuelas.length) {
      this.avisos.exito(texto);
      return;
    }
    const destino = ficha.escuelas.length === 1 ? ['/plataformaEscuelas', ficha.escuelas[0].id] : ['/plataformaEscuelas'];
    this.avisos.exito(texto, { texto: 'Ver escuelas', alPulsar: () => void this.router.navigate(destino) });
  }

  async puedeSalir(): Promise<boolean> {
    if (!this.cambios() && !this.guardando()) {
      return true;
    }
    const r = await this.confirmacion.confirmar({
      titulo: '¿Salir sin guardar?',
      mensaje: textoSalirSinGuardar(this.cambios()),
      accion: 'Salir sin guardar',
      cancelar: 'Seguir editando',
      destructivo: true,
      nombre: 'salir-sin-guardar',
    });
    return r.confirmado;
  }

  @HostListener('window:beforeunload', ['$event'])
  antesDeDescargar(evento: BeforeUnloadEvent): void {
    if (this.cambios() || this.guardando()) {
      evento.preventDefault();
      evento.returnValue = '';
    }
  }

  readonly plural = plural;
}
