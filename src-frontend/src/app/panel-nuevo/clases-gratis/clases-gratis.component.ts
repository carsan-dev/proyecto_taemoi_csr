import { DOCUMENT } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, takeUntil } from 'rxjs/operators';

import { PaginatedResponse } from '../../interfaces/paginated-response';
import { AcentoEscuelaDirective } from '../acento-escuela.directive';
import { BloqueErrorComponent } from '../carga/bloque-error.component';
import { BloqueVacioComponent } from '../carga/bloque-vacio.component';
import { EsqueletoComponent } from '../carga/esqueleto.component';
import { paginasVisibles } from '../convocatorias/convocatorias-vista';
import { numero, plural } from '../formato/formato-es';
import { PanelLateralComponent } from '../panel-lateral/panel-lateral.component';
import { AceptacionClaseGratis, AceptacionesClaseGratisService, FiltrosAceptaciones } from './aceptaciones-clase-gratis.service';
import {
  ESPERA_BUSQUEDA_MS,
  TAMANO_PAGINA,
  TEXTO_SIN_CLASE,
  contactoVisible,
  diaCorto,
  MENSAJE_FECHAS_CRUZADAS,
  SUBTITULO,
  fechaMadrid,
  fechasCruzadas,
  filtrosParaConsulta,
  filtrosVacios,
  hayFiltros,
  horaMadrid,
  nombreClase,
  numeroVale,
  textoEdad,
} from './clases-gratis-vista';
import { DetalleAceptacionComponent } from './detalle-aceptacion.component';
import { JustificanteImpresionComponent, imprimirJustificante } from './justificante-impresion.component';

/**
 * Alumnos › Clases gratis (boceto aprobado `boceto-panel-aceptaciones-clase-gratis.html`): las aceptaciones de la
 * asunción de responsabilidad que se dan al pedir la clase gratis en la web. Solo lectura: no se edita ni se borra
 * nada (se borran solas a los cinco años).
 *
 * Buscador siempre a la vista (se pide al servidor 300 ms tras la última tecla, o al pulsar Intro) y «Desde» / «Hasta»
 * opcionales; con las fechas cruzadas se avisa bajo los campos y no se filtra por fecha. Paginación numerada de 25, como
 * el registro de acciones. El detalle sale de la fila (sin otra petición) en el panel lateral, con «Imprimir
 * justificante». El contador «N de M» guarda el total de la última lectura sin filtros. Nada va a la URL.
 */
@Component({
  selector: 'app-clases-gratis',
  standalone: true,
  imports: [
    AcentoEscuelaDirective,
    RouterLink,
    EsqueletoComponent,
    BloqueErrorComponent,
    BloqueVacioComponent,
    PanelLateralComponent,
    DetalleAceptacionComponent,
    JustificanteImpresionComponent,
  ],
  templateUrl: './clases-gratis.component.html',
  styleUrls: ['./clases-gratis.component.scss'],
})
export class ClasesGratisComponent implements OnInit, OnDestroy {
  private readonly servicio = inject(AceptacionesClaseGratisService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly documento = inject(DOCUMENT);
  private readonly destroy$ = new Subject<void>();
  private readonly busqueda$ = new Subject<void>();
  private consulta?: Subscription;

  @ViewChild('principal') private principal?: ElementRef<HTMLElement>;
  @ViewChild('buscador') private buscador?: ElementRef<HTMLInputElement>;

  readonly sinClase = TEXTO_SIN_CLASE;
  readonly mensajeFechas = MENSAJE_FECHAS_CRUZADAS;
  readonly subtitulo = SUBTITULO;
  readonly numero = numero;
  readonly numeroVale = numeroVale;
  readonly contactoVisible = contactoVisible;
  readonly nombreClase = nombreClase;
  readonly textoEdad = textoEdad;
  readonly horaMadrid = horaMadrid;
  readonly fechaMadrid = fechaMadrid;

  filtros: FiltrosAceptaciones = filtrosVacios();
  /** Lo que se pidió en la última lectura (decide «vacío» o «sin resultados» y el título de este). */
  pedidos: FiltrosAceptaciones = filtrosVacios();

  aceptaciones: AceptacionClaseGratis[] | null = null;
  cargando = true;
  error = false;
  pagina = 1;
  totalPaginas = 0;
  total = 0;
  /** El total de la última lectura sin filtros: el «de M» del contador. */
  totalSinFiltros: number | null = null;

  detalle: AceptacionClaseGratis | null = null;

  ngOnInit(): void {
    this.busqueda$.pipe(debounceTime(ESPERA_BUSQUEDA_MS), takeUntil(this.destroy$)).subscribe(() => this.aplicar());
    this.cargar();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.consulta?.unsubscribe();
  }

  get cruzadas(): boolean {
    return fechasCruzadas(this.filtros);
  }

  get conFiltros(): boolean {
    return hayFiltros(this.filtros);
  }

  get paginas(): (number | null)[] {
    return paginasVisibles(this.pagina, this.totalPaginas);
  }

  get rango(): string {
    const lista = this.aceptaciones ?? [];
    const inicio = (this.pagina - 1) * TAMANO_PAGINA + 1;
    return `${numero(inicio)}–${numero(inicio + lista.length - 1)} de ${numero(this.total)}`;
  }

  /** «38 aceptaciones» o, filtrando, «5 de 38 aceptaciones». */
  get contador(): string {
    const filtrada = hayFiltros(filtrosParaConsulta(this.pedidos));
    if (filtrada && this.totalSinFiltros !== null) {
      return `${numero(this.total)} de ${plural(this.totalSinFiltros, 'aceptación', 'aceptaciones')}`;
    }
    return plural(this.total, 'aceptación', 'aceptaciones');
  }

  /** Sin nada que enseñar y sin filtros: aún no hay ninguna. */
  get vacio(): boolean {
    return this.aceptaciones !== null && this.aceptaciones.length === 0 && !hayFiltros(filtrosParaConsulta(this.pedidos));
  }

  get tituloSinResultados(): string {
    const texto = this.pedidos.texto.trim();
    return texto ? `Ninguna aceptación coincide con «${texto}»` : 'Ninguna aceptación en esas fechas';
  }

  get textoSinResultados(): string {
    const p = filtrosParaConsulta(this.pedidos);
    return `Busca por nombre, participante, teléfono, correo o N.º del vale${p.desde || p.hasta ? ', o amplía las fechas' : ''}.`;
  }

  dia(a: AceptacionClaseGratis): string {
    return diaCorto(a.aceptadaEn);
  }

  etiquetaFila(a: AceptacionClaseGratis): string {
    return `Ver la aceptación N.º ${numeroVale(a.numero)} de ${a.nombre}`;
  }

  // ------------------------------------------------------------------ filtros

  escribir(evento: Event): void {
    this.filtros = { ...this.filtros, texto: (evento.target as HTMLInputElement).value };
    this.busqueda$.next();
  }

  /** Intro en el buscador: sin esperar. */
  buscarYa(evento: Event): void {
    evento.preventDefault();
    this.aplicar();
  }

  ponerFecha(clave: 'desde' | 'hasta', evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value || null;
    if (this.filtros[clave] === valor) {
      return;
    }
    this.filtros = { ...this.filtros, [clave]: valor };
    this.aplicar();
  }

  borrarBusqueda(): void {
    this.filtros = { ...this.filtros, texto: '' };
    this.aplicar();
    this.buscador?.nativeElement.focus();
  }

  quitarFiltros(): void {
    this.filtros = filtrosVacios();
    this.aplicar();
    this.buscador?.nativeElement.focus();
  }

  /** Pide la primera página con lo escrito, si cambió algo de lo que se pide. */
  private aplicar(): void {
    const nuevos = filtrosParaConsulta(this.filtros);
    const antes = filtrosParaConsulta(this.pedidos);
    if (!this.error && nuevos.texto === antes.texto && nuevos.desde === antes.desde && nuevos.hasta === antes.hasta) {
      this.pedidos = { ...this.filtros };
      return;
    }
    this.pedidos = { ...this.filtros };
    this.pagina = 1;
    this.cargar();
  }

  // ------------------------------------------------------------------ lista

  irAPagina(n: number): void {
    if (n < 1 || n > this.totalPaginas || n === this.pagina || this.cargando) {
      return;
    }
    this.pagina = n;
    this.cargar();
    this.principal?.nativeElement.scrollIntoView?.({ block: 'start' });
  }

  cargar(): void {
    this.cargando = true;
    this.error = false;
    this.consulta?.unsubscribe();
    const consulta = filtrosParaConsulta(this.pedidos);
    this.consulta = this.servicio.aceptaciones(consulta, this.pagina, TAMANO_PAGINA).subscribe({
      next: (respuesta: PaginatedResponse<AceptacionClaseGratis>) => {
        this.aceptaciones = respuesta?.content ?? [];
        this.totalPaginas = respuesta?.totalPages ?? 0;
        this.total = respuesta?.totalElements ?? this.aceptaciones.length;
        if (!hayFiltros(consulta)) {
          this.totalSinFiltros = this.total;
        }
        this.cargando = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.cargando = false;
        this.error = true;
        this.aceptaciones = null;
        this.totalPaginas = 0;
        this.total = 0;
        this.cdr.detectChanges();
      },
    });
  }

  // ------------------------------------------------------------------ detalle

  verDetalle(a: AceptacionClaseGratis): void {
    this.detalle = a;
  }

  cerrarDetalle(): void {
    this.detalle = null;
  }

  imprimir(): void {
    imprimirJustificante(this.documento);
  }
}
