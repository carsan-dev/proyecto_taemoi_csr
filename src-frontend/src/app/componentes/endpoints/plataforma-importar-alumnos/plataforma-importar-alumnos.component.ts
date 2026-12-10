import { HttpErrorResponse } from '@angular/common/http';
import { Location } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, OnInit, afterNextRender, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import { EscuelaLogo } from '../../../interfaces/escuela-logo';
import { ConfirmacionService } from '../../../panel-nuevo/dialogo/confirmacion.service';
import { AcentoEscuelaDirective } from '../../../panel-nuevo/acento-escuela.directive';
import { ImportacionAlumnosService, Incidencia, InformeImportacion } from '../../../servicios/plataforma/importacion-alumnos.service';
import { LogoEscuelaService } from '../../../servicios/plataforma/logo-escuela.service';

export const TAMANO_MAX_BYTES = 5 * 1024 * 1024;
/** Filas que enseña cada lista antes de «Ver los N». */
export const FILAS_VISIBLES = 3;

export const AYUDA_FICHERO = 'Un fichero .xlsx, hasta 5 MB.';
export const AYUDA_FICHERO_NO_VALIDO = 'Usa la hoja maestra de la escuela, sin cambiar los títulos de las columnas.';

/** inicio: elegir escuela y hoja · ensayando/cargando: en vuelo · informe: resultado del ensayo · hecha · fallo (500 o red al cargar). */
export type FaseImportacion = 'inicio' | 'ensayando' | 'informe' | 'cargando' | 'hecha' | 'fallo';

export type ListaIncidencias = 'errores' | 'avisos';

const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

/** «N alumnos» y, si hay más inscripciones que alumnos, «N alumnos (M inscripciones)». */
export const textoAlumnos = (personas: number, inscripciones: number): string =>
  personas === inscripciones
    ? plural(personas, 'alumno', 'alumnos')
    : `${plural(personas, 'alumno', 'alumnos')} (${plural(inscripciones, 'inscripción', 'inscripciones')})`;

/** Filas distintas con alguna incidencia: una fila con dos problemas cuenta una vez. */
export function filasDistintas(incidencias: readonly Incidencia[]): number {
  return new Set(incidencias.map((i) => i.fila)).size;
}

/** «35 KB» o «1,2 MB». */
export function formatoTamano(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`;
}

@Component({
  selector: 'app-plataforma-importar-alumnos',
  standalone: true,
  imports: [FormsModule, AcentoEscuelaDirective],
  templateUrl: './plataforma-importar-alumnos.component.html',
  styleUrl: './plataforma-importar-alumnos.component.scss',
})
export class PlataformaImportarAlumnosComponent implements OnInit {
  private readonly importacion = inject(ImportacionAlumnosService);
  private readonly escuelasApi = inject(LogoEscuelaService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private destruido = false;

  readonly visibles = FILAS_VISIBLES;

  escuelas: EscuelaLogo[] = [];
  cargandoEscuelas = true;
  errorEscuelas = false;

  fase: FaseImportacion = 'inicio';
  escuelaId: number | null = null;
  archivo: File | null = null;

  errorEscuela: string | null = null;
  errorArchivo: string | null = null;
  /** La ayuda bajo la zona de subida: la de siempre, o la del fichero que no es la hoja (400). */
  ayudaArchivo = AYUDA_FICHERO;

  informe: InformeImportacion | null = null;
  /** El ensayo limpio vale solo para este fichero y esta escuela: si cambia cualquiera, deja de valer. */
  private ensayado: { archivo: File; escuelaId: number } | null = null;
  private desplegadas: Record<ListaIncidencias, boolean> = { errores: false, avisos: false };

  resultado: InformeImportacion | null = null;
  /** Nombre de la escuela del ensayo y del resultado, fijado al ensayar. */
  nombreEscuelaEnVuelo = '';
  descargando = false;
  errorDescarga: string | null = null;
  private confirmando = false;
  /** El resultado de la carga se perdió (red, 502, 504…): el servidor puede haber guardado. */
  resultadoDesconocido = false;
  /** Tras «Ensayar otra vez», el fichero que se elija se ensaya directamente. */
  private ensayarAlElegir = false;

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => (this.destruido = true));
    this.cargarEscuelas();
  }

  cargarEscuelas(): void {
    this.cargandoEscuelas = true;
    this.errorEscuelas = false;
    this.escuelasApi.escuelas().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (lista) => {
        this.escuelas = lista ?? [];
        this.cargandoEscuelas = false;
      },
      error: () => {
        this.cargandoEscuelas = false;
        this.errorEscuelas = true;
      },
    });
  }

  // ------------------------------------------------------------------ estado derivado

  get ocupado(): boolean {
    return this.fase === 'ensayando' || this.fase === 'cargando';
  }

  get nombreEscuela(): string {
    return this.escuelas.find((e) => e.id === this.escuelaId)?.nombre ?? '';
  }

  get errores(): Incidencia[] {
    return this.informe?.errores ?? [];
  }

  get avisos(): Incidencia[] {
    return this.informe?.avisos ?? [];
  }

  get filasConErrores(): number {
    return filasDistintas(this.errores);
  }

  get filasConAvisos(): number {
    return filasDistintas(this.avisos);
  }

  /** Cargar solo existe tras un ensayo limpio de este mismo fichero y esta misma escuela, con algo que cargar. */
  get puedeCargar(): boolean {
    const e = this.ensayado;
    return (
      this.fase === 'informe' &&
      !!this.informe &&
      this.informe.errores.length === 0 &&
      this.informe.listas > 0 &&
      !!e &&
      e.archivo === this.archivo &&
      e.escuelaId === this.escuelaId
    );
  }

  /** Ensayo sin errores pero sin nada que cargar (todo estaba ya cargado). */
  get nadaQueCargar(): boolean {
    return this.fase === 'informe' && !!this.informe && this.informe.errores.length === 0 && this.informe.listas === 0;
  }

  get detalleFichero(): string {
    const partes: string[] = [];
    if (this.archivo) {
      partes.push(formatoTamano(this.archivo.size));
    }
    if (this.informe && this.fase !== 'inicio') {
      partes.push(plural(this.informe.filas, 'fila', 'filas'));
    }
    const escuela = this.fase === 'inicio' ? '' : this.nombreEscuelaEnVuelo;
    if (escuela) {
      partes.push(escuela);
    }
    return partes.join(' · ');
  }

  get resumen(): string {
    if (this.fase === 'ensayando') {
      return 'Ensayando la hoja…';
    }
    if (this.fase === 'cargando') {
      return `Cargando ${this.textoAlumnosListos}…`;
    }
    if (this.fase === 'informe' && this.informe) {
      return this.informe.errores.length === 0
        ? this.informe.listas === 0
          ? 'No hay alumnos nuevos que cargar.'
          : `${this.textoListos} para ${this.nombreEscuelaEnVuelo}.`
        : '';
    }
    return !this.escuelaId || !this.archivo ? 'Elige la escuela y la hoja.' : '';
  }

  get tituloResultado(): string {
    const creados = this.resultado?.creados ?? 0;
    const inscripciones = this.resultado?.inscripciones ?? this.resultado?.listas ?? creados;
    return creados === inscripciones
      ? plural(creados, 'alumno cargado', 'alumnos cargados')
      : `${plural(creados, 'alumno nuevo', 'alumnos nuevos')}, ${plural(inscripciones, 'inscripción', 'inscripciones')}`;
  }

  /** Alumnos (personas distintas) listos para cargar; informes sin `personas` caen a las filas listas. */
  private get personasListas(): number {
    return this.informe?.personas ?? this.informe?.listas ?? 0;
  }

  private get inscripcionesListas(): number {
    return this.informe?.inscripciones ?? this.informe?.listas ?? 0;
  }

  /** «N alumnos» o «N alumnos (M inscripciones)». */
  get textoAlumnosListos(): string {
    return textoAlumnos(this.personasListas, this.inscripcionesListas);
  }

  private get textoListos(): string {
    const personas = this.personasListas;
    const inscripciones = this.inscripcionesListas;
    const base = plural(personas, 'alumno listo', 'alumnos listos');
    return personas === inscripciones ? base : `${base} (${plural(inscripciones, 'inscripción', 'inscripciones')})`;
  }

  get detalleResultado(): string {
    const ya = this.resultado?.yaCargados ?? 0;
    const base = `En ${this.nombreEscuelaEnVuelo}.`;
    if (ya === 0) {
      return `${base} Ninguno estaba ya cargado.`;
    }
    return `${base} ${ya === 1 ? '1 ya estaba cargado y no se ha tocado.' : `${ya} ya estaban cargados y no se han tocado.`}`;
  }

  /** Hay alguna cifra que enseñar en la lista de recuentos. */
  get hayRecuentos(): boolean {
    return (this.informe?.listas ?? 0) > 0 || this.filasConErrores > 0 || this.filasConAvisos > 0 || (this.informe?.yaCargados ?? 0) > 0;
  }

  get textoYaCargadas(): string {
    return (this.informe?.yaCargados ?? 0) === 1 ? 'ya cargada' : 'ya cargadas';
  }

  get tituloFallo(): string {
    return this.resultadoDesconocido ? 'No sabemos si la carga ha terminado' : 'No se ha cargado ningún alumno';
  }

  get textoFallo(): string {
    return this.resultadoDesconocido
      ? 'Se cortó la conexión antes de recibir la respuesta. Vuelve a ensayar la hoja: los alumnos ya cargados se reconocen y no se duplican.'
      : 'La carga se ha deshecho entera. Vuelve a ensayar la hoja antes de intentarlo otra vez.';
  }

  get textoCargar(): string {
    return `Cargar ${this.textoAlumnosListos}`;
  }

  get textoFilasConErrores(): string {
    return `${plural(this.filasConErrores, 'fila con errores', 'filas con errores')}.`;
  }

  // ------------------------------------------------------------------ listas

  filasVisibles(lista: ListaIncidencias): Incidencia[] {
    const todas = lista === 'errores' ? this.errores : this.avisos;
    return this.desplegadas[lista] ? todas : todas.slice(0, FILAS_VISIBLES);
  }

  puedeDesplegar(lista: ListaIncidencias): boolean {
    return !this.desplegadas[lista] && this.totalIncidencias(lista) > FILAS_VISIBLES;
  }

  totalIncidencias(lista: ListaIncidencias): number {
    return (lista === 'errores' ? this.errores : this.avisos).length;
  }

  desplegar(lista: ListaIncidencias): void {
    this.desplegadas[lista] = true;
    this.enfocar(() => this.host.nativeElement.querySelector<HTMLElement>(`[data-lista="${lista}"] li:nth-child(${FILAS_VISIBLES + 1})`));
  }

  referencia(i: Incidencia): string {
    return i.numeroFederacion === null || i.numeroFederacion === undefined ? `Fila ${i.fila}` : `Fila ${i.fila} · n.º ${i.numeroFederacion}`;
  }

  trackIncidencia = (indice: number, i: Incidencia): string => `${i.fila}-${i.columna ?? ''}-${indice}`;

  // ------------------------------------------------------------------ escuela y fichero

  /** Elegir otra escuela descarta el ensayo anterior. */
  alElegirEscuela(valor: number | string | null): void {
    this.escuelaId = valor === null || valor === '' ? null : Number(valor);
    this.errorEscuela = null;
    this.descartarEnsayo();
  }

  alElegirFichero(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const fichero = entrada.files?.[0] ?? null;
    // Se puede volver a elegir el mismo fichero.
    entrada.value = '';
    const ensayarYa = this.ensayarAlElegir;
    this.ensayarAlElegir = false;
    if (!fichero || this.ocupado) {
      return;
    }
    const problema = this.validarFichero(fichero);
    this.descartarEnsayo();
    this.fase = 'inicio';
    this.ayudaArchivo = AYUDA_FICHERO;
    if (problema) {
      this.archivo = null;
      this.errorArchivo = problema;
      return;
    }
    this.archivo = fichero;
    this.errorArchivo = null;
    if (ensayarYa && this.escuelaId) {
      this.ensayar();
    }
  }

  /** El selector se cerró sin elegir nada. */
  alCancelarSelector(): void {
    this.ensayarAlElegir = false;
  }

  private validarFichero(fichero: File): string | null {
    if (!/\.xlsx$/i.test(fichero.name)) {
      return 'Elige un fichero .xlsx.';
    }
    if (fichero.size > TAMANO_MAX_BYTES) {
      return 'El fichero pesa más de 5 MB.';
    }
    return null;
  }

  private descartarEnsayo(): void {
    this.informe = null;
    this.ensayado = null;
    this.errorDescarga = null;
    this.desplegadas = { errores: false, avisos: false };
  }

  elegirExcel(entrada: HTMLInputElement): void {
    if (!this.ocupado) {
      this.ensayarAlElegir = false;
      entrada.click();
    }
  }

  // ------------------------------------------------------------------ ensayar

  ensayar(): void {
    if (this.ocupado) {
      return;
    }
    this.errorEscuela = this.escuelaId ? null : 'Elige la escuela.';
    this.errorArchivo = this.archivo ? null : 'Elige la hoja de Excel.';
    if (this.errorEscuela || this.errorArchivo) {
      this.fase = 'inicio';
      this.enfocar(() => this.host.nativeElement.querySelector<HTMLElement>(this.errorEscuela ? '#ia-escuela' : '#ia-elegir'));
      return;
    }
    const archivo = this.archivo!;
    const escuelaId = this.escuelaId!;
    this.nombreEscuelaEnVuelo = this.nombreEscuela;
    this.descartarEnsayo();
    this.fase = 'ensayando';
    this.importacion.ensayar(escuelaId, archivo).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (informe) => {
        this.informe = informe;
        this.ensayado = { archivo, escuelaId };
        this.fase = 'informe';
        this.enfocar(() => this.titulo('resultado'));
      },
      error: (error: HttpErrorResponse) => this.falloDelEnsayo(error),
    });
  }

  /**
   * «Ensayar otra vez»: descarta el informe y el ensayo, conserva la escuela y abre el selector.
   * No se reenvía el File guardado: el navegador falla al releer un fichero editado en disco.
   */
  ensayarOtraVez(): void {
    if (this.ocupado) {
      return;
    }
    this.descartarEnsayo();
    this.archivo = null;
    this.errorArchivo = null;
    this.errorEscuela = null;
    this.ayudaArchivo = AYUDA_FICHERO;
    this.resultadoDesconocido = false;
    this.fase = 'inicio';
    this.ensayarAlElegir = true;
    this.host.nativeElement.querySelector<HTMLInputElement>('#ia-fichero')?.click();
  }

  private falloDelEnsayo(error: HttpErrorResponse): void {
    this.fase = 'inicio';
    this.archivo = null;
    this.informe = null;
    this.ayudaArchivo = AYUDA_FICHERO;
    if (error?.status === 400) {
      this.errorArchivo = this.mensaje(error) ?? 'Este fichero no es la hoja de alumnos.';
      this.ayudaArchivo = AYUDA_FICHERO_NO_VALIDO;
    } else if (error?.status === 0) {
      // El navegador no pudo leer el fichero (cambió en disco desde que se eligió).
      this.errorArchivo = 'No se ha podido leer el fichero. Vuelve a elegirlo.';
    } else {
      this.errorArchivo = 'No se ha podido ensayar la hoja. Inténtalo de nuevo.';
    }
    this.enfocar(() => this.host.nativeElement.querySelector<HTMLElement>('#ia-elegir'));
  }

  // ------------------------------------------------------------------ cargar

  async cargar(): Promise<void> {
    if (this.ocupado || this.confirmando || !this.puedeCargar) {
      return;
    }
    const personas = this.personasListas;
    const alumnos = this.textoAlumnosListos;
    this.confirmando = true;
    let confirmado = false;
    try {
      const respuesta = await this.confirmacion.confirmar({
        titulo: `¿Cargar ${alumnos} en ${this.nombreEscuelaEnVuelo}?`,
        mensaje: `${personas === 1 ? 'Se cargará' : 'Se cargarán'} ${alumnos} con su grado, su sede y su grupo. No se puede deshacer desde aquí.`,
        accion: `Cargar ${alumnos}`,
        cancelar: 'Cancelar',
        alerta: true,
        nombre: 'importar-alumnos',
      });
      confirmado = respuesta.confirmado;
    } finally {
      this.confirmando = false;
    }
    // La regla es dura: se vuelve a comprobar tras el diálogo.
    if (confirmado && this.puedeCargar) {
      this.enviarCarga();
    }
  }

  private enviarCarga(): void {
    const archivo = this.archivo!;
    const escuelaId = this.escuelaId!;
    this.fase = 'cargando';
    this.resultadoDesconocido = false;
    this.importacion.cargar(escuelaId, archivo).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (informe) => {
        this.resultado = informe;
        this.fase = 'hecha';
        // No se conserva la hoja ni su informe tras la carga.
        this.archivo = null;
        this.descartarEnsayo();
        this.enfocar(() => this.titulo('hecha'));
      },
      error: (error: HttpErrorResponse) => this.falloDeLaCarga(error),
    });
  }

  private falloDeLaCarga(error: HttpErrorResponse): void {
    this.ensayado = null;
    const cuerpo = error?.error as Partial<InformeImportacion> | null;
    if (error?.status === 422 && cuerpo && Array.isArray(cuerpo.errores)) {
      // La escuela cambió entre el ensayo y la carga: no se escribió nada y el informe manda.
      this.informe = {
        filas: cuerpo.filas ?? 0,
        listas: cuerpo.listas ?? 0,
        personas: cuerpo.personas ?? cuerpo.listas ?? 0,
        inscripciones: cuerpo.inscripciones ?? cuerpo.listas ?? 0,
        creados: 0,
        yaCargados: cuerpo.yaCargados ?? 0,
        errores: cuerpo.errores,
        avisos: cuerpo.avisos ?? [],
        yaCargadas: cuerpo.yaCargadas ?? [],
      };
      this.desplegadas = { errores: false, avisos: false };
      this.fase = 'informe';
      this.enfocar(() => this.titulo('resultado'));
      return;
    }
    if (error?.status === 400) {
      this.falloDelEnsayo(error);
      return;
    }
    // Con un 500 el servidor deshizo la carga; con cualquier otro fallo no se sabe si llegó a guardar.
    this.resultadoDesconocido = error?.status !== 500;
    this.fase = 'fallo';
    this.enfocar(() => this.titulo('fallo'));
  }

  // ------------------------------------------------------------------ otras acciones

  /** «Sustituir»: se elige otro fichero y el informe anterior deja de valer. */
  sustituir(entrada: HTMLInputElement): void {
    if (this.ocupado) {
      return;
    }
    this.descartarEnsayo();
    this.ensayarAlElegir = false;
    this.fase = 'inicio';
    entrada.click();
  }

  importarOtra(): void {
    this.fase = 'inicio';
    this.escuelaId = null;
    this.archivo = null;
    this.resultado = null;
    this.errorEscuela = null;
    this.errorArchivo = null;
    this.ayudaArchivo = AYUDA_FICHERO;
    this.nombreEscuelaEnVuelo = '';
    this.descartarEnsayo();
    this.enfocar(() => this.host.nativeElement.querySelector<HTMLElement>('#ia-escuela'));
  }

  descargarHoja(): void {
    if (this.descargando || !this.archivo || !this.escuelaId) {
      return;
    }
    this.descargando = true;
    this.errorDescarga = null;
    this.importacion.hojaConErrores(this.escuelaId, this.archivo).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ blob, nombre }) => {
        this.descargando = false;
        this.guardar(blob, nombre);
      },
      error: () => {
        this.descargando = false;
        this.errorDescarga = 'No se ha podido descargar la hoja. Inténtalo de nuevo.';
      },
    });
  }

  /** Descarga en el navegador, sin guardar la hoja en ningún otro sitio. */
  private guardar(blob: Blob, nombre: string): void {
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    enlace.rel = 'noopener';
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    // Diferida, como en el resto del repo: el navegador puede tardar en leer el blob.
    setTimeout(() => globalThis.URL.revokeObjectURL(url), 60_000);
  }

  cancelar(): void {
    if (this.ocupado) {
      return;
    }
    if (this.hayHistorial()) {
      this.location.back();
    } else {
      // Pantalla abierta directamente: no hay pantalla anterior a la que volver.
      void this.router.navigate(['/plataformaLogos']);
    }
  }

  /** Hay una pantalla anterior en el historial del navegador. */
  hayHistorial(): boolean {
    return window.history.length > 1;
  }

  // ------------------------------------------------------------------ foco y textos

  private titulo(nombre: 'resultado' | 'hecha' | 'fallo'): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(`[data-foco="${nombre}"]`);
  }

  private enfocar(buscar: () => HTMLElement | null): void {
    if (this.destruido) {
      return;
    }
    afterNextRender(() => buscar()?.focus(), { injector: this.injector });
  }

  private mensaje(error: HttpErrorResponse): string | null {
    const mensaje = error?.error?.mensaje;
    return typeof mensaje === 'string' && mensaje.trim() ? mensaje : null;
  }
}
