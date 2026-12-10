import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { CatalogoService } from '../../../features/catalogo/catalogo.service';
import { EndpointsService } from '../../../servicios/endpoints/endpoints.service';
import { AcentoEscuelaDirective } from '../../acento-escuela.directive';
import { AvisosService } from '../../avisos/avisos.service';
import { CONSULTA_HOJA, anchoDeHoja } from '../../capas/capa-modal';
import { BloqueErrorComponent } from '../../carga/bloque-error.component';
import { BotonOcupadoComponent } from '../../carga/boton-ocupado.component';
import { CinturonComponent } from '../../cinturon/cinturon.component';
import { EsqueletoComponent } from '../../carga/esqueleto.component';
import { LecturasPanelService } from '../../carga/lecturas-panel.service';
import { ConfirmacionService } from '../../dialogo/confirmacion.service';
import { plural } from '../../formato/formato-es';
import { ENLACES_LEGALES } from '../../navegacion/menu-panel';
import { textoSalirSinGuardar } from '../../productos-alumno/productos-alumno-vista';
import { mensajeDeErrorApi } from '../../../servicios/plataforma/deportes-plataforma.service';
import {
  ConfiguracionDeportesService,
  DeporteConfiguracion,
  EdicionDeportes,
  GradoConfiguracion,
  cambiosDeporte,
  cambiosTotales,
  celdaEditable,
  celdaModificada,
  copiarEdicion,
  edicionDesde,
  federacionDistinta,
  hayFederacionDistinta,
  nombreModificado,
  peticionDeportes,
  restablecerFederacion,
  resumenDeporte,
  textoCambiosConfiguracion,
  validarDeportes,
} from './configuracion-deportes';
import { SECCIONES, SeccionConfiguracion, validarLimite } from './configuracion-vista';

/**
 * Configuración del panel nuevo (8b-3k). Un solo componente con dos distribuciones según el ancho (decisión 261): por
 * debajo de 768 px, P1, solo «Alumnos por turno»; desde 768 px, P2, un índice de ajustes a la izquierda («Alumnos por
 * turno» y «Avisos legales y cookies») y la sección elegida a la derecha. Las secciones son las mismas plantillas
 * (`ng-template`) en las dos: sin lógica duplicada.
 *
 * «Roles y permisos» salió en la pieza 9-8 (los roles y la contraseña se gestionan desde la ficha de Miembros). Las
 * llamadas: `GET /turnos/limite` (con `LecturasPanelService`, `ERROR_HANDLED_LOCALLY`) y `actualizarLimiteTurno` de
 * `EndpointsService`. La confirmación, con el diálogo del panel; los avisos, los del panel. Solo del propietario
 * (`adminOnlyGuard` en la ruta).
 */
@Component({
  selector: 'app-configuracion-panel',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    AcentoEscuelaDirective,
    EsqueletoComponent,
    BloqueErrorComponent,
    BotonOcupadoComponent,
    CinturonComponent,
  ],
  templateUrl: './configuracion.component.html',
  styleUrls: ['./configuracion.component.scss'],
})
export class ConfiguracionPanelComponent implements OnInit, OnDestroy {
  private readonly lecturas = inject(LecturasPanelService);
  private readonly endpoints = inject(EndpointsService);
  private readonly deportesApi = inject(ConfiguracionDeportesService);
  private readonly catalogo = inject(CatalogoService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly avisos = inject(AvisosService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroy$ = new Subject<void>();
  private destruido = false;
  private consulta: MediaQueryList | null = null;
  private readonly alCambiarAncho = (e: MediaQueryListEvent) => {
    this.ancho = !e.matches;
    this.cdr.detectChanges();
  };

  readonly legales = ENLACES_LEGALES;
  readonly plural = plural;

  /** Desde 768 px, P2 con índice; por debajo, P1. */
  ancho = !anchoDeHoja();
  seccion: SeccionConfiguracion = 'turno';

  // Alumnos por turno
  limiteOriginal: number | null = null;
  textoLimite = '';
  cargandoLimite = true;
  errorLimite = false;

  // Deportes (catálogo común, estado 11; rayas, decisiones 510-513): un bloque plegable por deporte, el primero abierto.
  /** Lo guardado; null hasta que llega. */
  deportes: DeporteConfiguracion[] | null = null;
  /** Lo escrito ahora, por código de disciplina. */
  edicion: EdicionDeportes = {};
  /** Bloques abiertos, por código. */
  abiertos: Record<string, boolean> = {};
  cargandoDeportes = true;
  errorDeportes = false;
  /** El API no la da (403) o la escuela no imparte ningún deporte: la sección no se ve. */
  deportesOcultos = false;
  guardandoDeportes = false;
  /** Control marcado con el error de la última validación. */
  campoConError: string | null = null;

  /** Las dos columnas de meses: clave, texto de la etiqueta accesible y rótulo del «—». */
  readonly edades = [
    { clave: 'menor', texto: 'menores', rotulo: 'Menores' },
    { clave: 'adulto', texto: 'adultos', rotulo: 'Adultos' },
  ] as const;

  /** Ejemplo de la sección (decorativo): media, 2 y media y las 5 rallas, con colores del catálogo de Moiskimdo. */
  readonly ejemploRallas = [
    { texto: 'Media', color1: '#FFFF00', color2: null, medias: 1 },
    { texto: '2 y media', color1: '#FFFF00', color2: '#FFA500', medias: 5 },
    { texto: '5: listo para examen', color1: '#008000', color2: null, medias: 10 },
  ];

  ngOnInit(): void {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.consulta = window.matchMedia(CONSULTA_HOJA);
      this.consulta.addEventListener?.('change', this.alCambiarAncho);
    }
    this.cargarLimite();
    this.cargarDeportes();
  }

  /** Las secciones del índice; sin la de deportes si no se ve. */
  get secciones(): ReadonlyArray<{ clave: SeccionConfiguracion; titulo: string }> {
    return this.verDeportes ? SECCIONES : SECCIONES.filter((s) => s.clave !== 'deportes');
  }

  get verDeportes(): boolean {
    return !this.deportesOcultos;
  }

  ngOnDestroy(): void {
    this.destruido = true;
    this.consulta?.removeEventListener?.('change', this.alCambiarAncho);
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ------------------------------------------------------------------ índice (P2)

  elegirSeccion(clave: SeccionConfiguracion): void {
    this.seccion = clave;
  }

  /** Flechas arriba y abajo (con vuelta), Inicio y Fin, como un grupo de pestañas vertical. */
  teclaIndice(evento: KeyboardEvent): void {
    const claves = this.secciones.map((s) => s.clave);
    const actual = claves.indexOf(this.seccion);
    let siguiente: number;
    switch (evento.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        siguiente = (actual + 1) % claves.length;
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        siguiente = (actual - 1 + claves.length) % claves.length;
        break;
      case 'Home':
        siguiente = 0;
        break;
      case 'End':
        siguiente = claves.length - 1;
        break;
      default:
        return;
    }
    evento.preventDefault();
    this.seccion = claves[siguiente];
    this.cdr.detectChanges();
    this.host.nativeElement.querySelector<HTMLElement>(`#conf-tab-${this.seccion}`)?.focus();
  }

  // ------------------------------------------------------------------ deportes

  cargarDeportes(): void {
    this.cargandoDeportes = true;
    this.errorDeportes = false;
    this.deportesApi
      .configuracion()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (lista) => {
          this.ponerGuardados(lista ?? []);
          this.abiertos = lista?.length ? { [lista[0].codigo]: true } : {};
          this.deportesOcultos = !lista?.length;
          if (this.deportesOcultos && this.seccion === 'deportes') this.seccion = 'turno';
          this.cargandoDeportes = false;
          this.cdr.detectChanges();
        },
        error: (e) => {
          this.cargandoDeportes = false;
          // Sin permiso, la sección no existe para quien entra; cualquier otro fallo, con «Reintentar».
          if (e?.status === 403) {
            this.deportesOcultos = true;
            if (this.seccion === 'deportes') this.seccion = 'turno';
          } else {
            this.errorDeportes = true;
          }
          this.cdr.detectChanges();
        },
      });
  }

  private ponerGuardados(lista: DeporteConfiguracion[]): void {
    this.deportes = lista;
    this.edicion = edicionDesde(lista);
    this.campoConError = null;
  }

  private editar(cambio: (e: EdicionDeportes) => void): void {
    const copia = copiarEdicion(this.edicion);
    cambio(copia);
    this.edicion = copia;
    this.campoConError = null;
  }

  get numCambiosDeportes(): number {
    return this.deportes ? cambiosTotales(this.deportes, this.edicion) : 0;
  }

  get textoCambiosDeportes(): string {
    return textoCambiosConfiguracion(this.numCambiosDeportes);
  }

  abierto(d: DeporteConfiguracion): boolean {
    return !!this.abiertos[d.codigo];
  }

  alternarBloque(d: DeporteConfiguracion): void {
    this.abiertos = { ...this.abiertos, [d.codigo]: !this.abierto(d) };
  }

  resumen(d: DeporteConfiguracion): string {
    return resumenDeporte(d, this.edicion[d.codigo]);
  }

  deporteModificado(d: DeporteConfiguracion): boolean {
    return cambiosDeporte(d, this.edicion[d.codigo]) > 0;
  }

  nombreModificado(d: DeporteConfiguracion): boolean {
    return nombreModificado(d, this.edicion[d.codigo]);
  }

  escribirNombre(d: DeporteConfiguracion, evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.editar((e) => (e[d.codigo].nombre = valor));
  }

  activa(d: DeporteConfiguracion): boolean {
    return !!this.edicion[d.codigo]?.rallas;
  }

  rallasModificadas(d: DeporteConfiguracion): boolean {
    return this.activa(d) !== d.rallasActivas;
  }

  /** Apagadas ahora y encendidas en lo guardado: la nota de que no se borran. */
  seApaga(d: DeporteConfiguracion): boolean {
    return d.rallasActivas && !this.activa(d);
  }

  /** Rojo-negro (PUM) y negro (DAN) solo existen en el sistema de grados de taekwondo. */
  descripcionRallas(d: DeporteConfiguracion): string {
    return d.codigo === 'TAEKWONDO' ? 'Todos los grados de color. Rojo-negro (PUM) y negro (DAN) no llevan.' : 'Todos los grados de color.';
  }

  alternarRallas(d: DeporteConfiguracion): void {
    if (this.guardandoDeportes) return;
    this.editar((e) => (e[d.codigo].rallas = !e[d.codigo].rallas));
  }

  editable(g: GradoConfiguracion, edad: 'menor' | 'adulto'): boolean {
    return celdaEditable(g, edad);
  }

  meses(d: DeporteConfiguracion, g: GradoConfiguracion, edad: 'menor' | 'adulto'): string {
    return this.edicion[d.codigo]?.[edad][g.id] ?? '';
  }

  federacion(d: DeporteConfiguracion, g: GradoConfiguracion, edad: 'menor' | 'adulto'): number | null {
    return federacionDistinta(g, edad, this.edicion[d.codigo]);
  }

  celdaModificada(d: DeporteConfiguracion, g: GradoConfiguracion, edad: 'menor' | 'adulto'): boolean {
    return celdaEditable(g, edad) && celdaModificada(g, edad, this.edicion[d.codigo]);
  }

  escribirMeses(d: DeporteConfiguracion, g: GradoConfiguracion, edad: 'menor' | 'adulto', evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.editar((e) => (e[d.codigo][edad][g.id] = valor));
  }

  puedeRestablecer(d: DeporteConfiguracion): boolean {
    return hayFederacionDistinta(d, this.edicion[d.codigo]);
  }

  restablecer(d: DeporteConfiguracion): void {
    if (this.guardandoDeportes) return;
    this.editar((e) => restablecerFederacion(d, e[d.codigo]));
  }

  descartarDeportes(): void {
    if (this.guardandoDeportes || !this.deportes) return;
    this.ponerGuardados(this.deportes);
  }

  guardarDeportes(): void {
    if (this.guardandoDeportes || !this.deportes || !this.numCambiosDeportes) return;
    const error = validarDeportes(this.deportes, this.edicion);
    if (error) {
      this.campoConError = error.campo;
      const codigo = this.deportes.find((d) => error.campo === `nombre-${d.codigo}` || d.grados.some((g) => error.campo.endsWith(`-${g.id}`)))?.codigo;
      if (codigo) this.abiertos = { ...this.abiertos, [codigo]: true };
      this.avisos.error(error.mensaje);
      this.cdr.detectChanges();
      this.host.nativeElement.querySelector<HTMLElement>(`#conf-${error.campo}`)?.focus();
      return;
    }
    this.guardandoDeportes = true;
    this.deportesApi
      .guardar(peticionDeportes(this.deportes, this.edicion))
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (lista) => {
          this.guardandoDeportes = false;
          this.ponerGuardados(lista ?? []);
          this.avisos.exito('Deportes guardados.');
          // Los nombres visibles viven en el catálogo de la sesión: se vuelve a pedir para que el resto del panel los vea.
          this.catalogo.recargar().subscribe({ error: () => undefined });
          this.cdr.detectChanges();
        },
        // Lo escrito se queda: solo se avisa.
        error: (e) => {
          this.guardandoDeportes = false;
          this.avisos.error(mensajeDeErrorApi(e) ?? 'No se pudo guardar la configuración.');
          this.cdr.detectChanges();
        },
      });
  }

  async puedeSalir(): Promise<boolean> {
    if (!this.numCambiosDeportes && !this.guardandoDeportes) {
      return true;
    }
    const r = await this.confirmacion.confirmar({
      titulo: '¿Salir sin guardar?',
      mensaje: textoSalirSinGuardar(this.numCambiosDeportes),
      accion: 'Salir sin guardar',
      cancelar: 'Seguir editando',
      destructivo: true,
      nombre: 'salir-sin-guardar',
    });
    return r.confirmado;
  }

  // ------------------------------------------------------------------ alumnos por turno

  cargarLimite(): void {
    this.cargandoLimite = true;
    this.errorLimite = false;
    this.lecturas
      .limiteTurno()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (limite) => {
          this.limiteOriginal = limite;
          this.textoLimite = String(limite);
          this.cargandoLimite = false;
        },
        error: () => {
          this.cargandoLimite = false;
          this.errorLimite = true;
        },
      });
  }

  get validacionLimite(): { valor: number | null; error: string | null } {
    return validarLimite(this.textoLimite);
  }

  /** Lo escrito no es lo guardado (vale también para un valor que no se puede guardar). */
  get limiteModificado(): boolean {
    return this.limiteOriginal !== null && this.textoLimite.trim() !== String(this.limiteOriginal);
  }

  get puedeGuardarLimite(): boolean {
    const { valor, error } = this.validacionLimite;
    return !error && valor !== null && valor !== this.limiteOriginal;
  }

  escribirLimite(evento: Event): void {
    this.textoLimite = (evento.target as HTMLInputElement).value;
  }

  restaurarLimite(): void {
    if (this.limiteOriginal !== null) {
      this.textoLimite = String(this.limiteOriginal);
    }
  }

  async guardarLimite(): Promise<void> {
    const { valor } = this.validacionLimite;
    if (!this.puedeGuardarLimite || valor === null || this.limiteOriginal === null) {
      return;
    }
    const resultado = await this.confirmacion.confirmar({
      titulo: 'Cambiar el límite por turno',
      mensaje: `El límite de alumnos por turno pasa de ${this.limiteOriginal} a ${valor}.`,
      accion: 'Guardar',
      accionOcupada: 'Guardando…',
      nombre: 'limite-turno',
      ejecutar: () => this.endpoints.actualizarLimiteTurno(valor),
    });
    if (!resultado.confirmado || this.destruido) {
      return;
    }
    if (resultado.error) {
      this.avisos.error('No se pudo guardar la configuración.');
      this.cdr.detectChanges();
      return;
    }
    this.limiteOriginal = valor;
    this.textoLimite = String(valor);
    this.avisos.exito(`Límite por turno guardado: ${plural(valor, 'alumno', 'alumnos')}.`);
    this.cdr.detectChanges();
  }
}
