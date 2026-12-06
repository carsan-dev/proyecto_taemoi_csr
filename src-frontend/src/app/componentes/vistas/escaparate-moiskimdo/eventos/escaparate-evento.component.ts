import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import Swal from 'sweetalert2';

import { EventoFotosApiService, FotoEventoApi } from '../../../../panel-nuevo/eventos/evento-fotos-api.service';
import { EndpointsService } from '../../../../servicios/endpoints/endpoints.service';
import { SeoService } from '../../../../servicios/generales/seo.service';
import { urlFotoConAncho } from '../../eventos/evento-detalle/evento-fotos-url';
import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { EscaparateEventoVisorComponent, FotoVisor } from './escaparate-evento-visor.component';
import {
  ANCHO_CARTEL_DETALLE,
  ANCHO_MINIATURA,
  Casilla,
  DocumentoApi,
  EventoApi,
  EventoVista,
  casillasMosaico,
  esPrevisualizable,
  eventoVista,
  nombreDescarga,
  textoFotos,
  tipoCorto,
  urlCartel,
} from './eventos-escaparate';
import { EventosPublicosService } from './eventos-publicos.service';
import { IconoEventoComponent } from './icono-evento.component';

/** Un documento adjunto como lo pinta la hoja. */
interface DocumentoVista {
  readonly doc: DocumentoApi;
  readonly tipo: string;
  readonly previsualizable: boolean;
}

/** Casilla del mosaico con su foto. */
interface Miniatura extends Casilla {
  readonly src: string;
  readonly etiqueta: string;
}

/** Lo que abre el visor: la galería o el cartel. */
interface Visor {
  readonly fotos: readonly FotoVisor[];
  readonly indice: number;
  readonly etiqueta: string;
  readonly retorno: HTMLElement | null;
}

/**
 * Detalle de un evento de la web de Moiskimdo (fase 2 del rediseño, boceto «fase2-bloque3»): el cartel entero con
 * «Ampliar», la hoja «Detalles del evento» con la fecha, el texto y los documentos adjuntos (Previsualizar / Descargar,
 * con la misma lógica que la vista vieja) y, si las hay, las fotos del evento en mosaico con visor. El SEO (título,
 * descripción, imagen og, migas y JSON-LD `Event`) es el de la vista vieja.
 */
@Component({
  selector: 'app-escaparate-evento',
  standalone: true,
  imports: [
    RouterLink,
    EscaparateInteriorComponent,
    EscaparateHojaComponent,
    EscaparateEventoVisorComponent,
    IconoEventoComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-evento.component.html',
  styleUrl: './escaparate-evento.component.scss',
})
export class EscaparateEventoComponent implements OnDestroy {
  private readonly api = inject(EventosPublicosService);
  private readonly fotosApi = inject(EventoFotosApiService);
  private readonly endpoints = inject(EndpointsService);
  private readonly seo = inject(SeoService);
  private readonly destroyRef = inject(DestroyRef);
  private carga?: Subscription;
  private cargaFotos?: Subscription;
  private readonly ruta = inject(ActivatedRoute);

  readonly enlacesCierre: readonly EnlaceCierre[] = [
    { texto: 'Ver horarios →', ruta: '/horarios' },
    { texto: 'Ver tarifas →', ruta: '/tarifas' },
    { texto: 'Contactar →', ruta: '/contacto' },
  ];

  /** El id de la ruta; cambia si el componente se reutiliza (`/eventos/1` → `/eventos/2`). */
  eventoId = 0;
  readonly estado = signal<'cargando' | 'listo' | 'no-encontrado' | 'error'>('cargando');
  readonly evento = signal<EventoVista | null>(null);
  readonly documentos = signal<DocumentoVista[]>([]);
  readonly fotos = signal<FotoEventoApi[]>([]);
  readonly visor = signal<Visor | null>(null);

  readonly titulo = computed(() => this.evento()?.titulo ?? '');
  readonly numDocumentos = computed(() => this.documentos().length);
  readonly textoAdjuntos = computed(() => {
    const n = this.numDocumentos();
    return `${n} adjunto${n > 1 ? 's' : ''}`;
  });
  readonly totalFotos = computed(() => this.fotos().length);
  readonly textoTotalFotos = computed(() => textoFotos(this.totalFotos()));
  readonly fotosVisor = computed<FotoVisor[]>(() =>
    this.fotos().map((f, i) => ({ url: f.url, alt: this.altFoto(i) })),
  );
  readonly miniaturas = computed<Miniatura[]>(() =>
    casillasMosaico(this.totalFotos()).map((c) => {
      const alt = this.altFoto(c.indice);
      return {
        ...c,
        src: urlFotoConAncho(this.fotos()[c.indice].url, ANCHO_MINIATURA),
        etiqueta: c.resto ? `${alt}. Ver las ${this.totalFotos()} fotos` : `Ampliar: ${alt}`,
      };
    }),
  );

  constructor() {
    this.ruta.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.eventoId = Number(params.get('eventoId'));
      this.limpiar();
      this.cargar();
    });
  }

  ngOnDestroy(): void {
    this.seo.removeEventSchema();
  }

  /** Olvida lo del evento anterior: estado, fotos, visor y JSON-LD. */
  private limpiar(): void {
    this.carga?.unsubscribe();
    this.cargaFotos?.unsubscribe();
    this.evento.set(null);
    this.documentos.set([]);
    this.fotos.set([]);
    this.visor.set(null);
    this.seo.removeEventSchema();
  }

  /** «Volver a intentarlo»: relanza la petición del detalle. */
  reintentar(): void {
    this.cargar();
  }

  cargar(): void {
    this.carga?.unsubscribe();
    this.estado.set('cargando');
    if (!Number.isInteger(this.eventoId) || this.eventoId <= 0) {
      this.estado.set('no-encontrado');
      return;
    }
    this.carga = this.api
      .evento(this.eventoId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (evento) => this.mostrar(evento),
        error: (error: unknown) => this.estado.set(error instanceof HttpErrorResponse && error.status === 404 ? 'no-encontrado' : 'error'),
      });
  }

  abrirGaleria(indice: number, origen: Event): void {
    this.visor.set({
      fotos: this.fotosVisor(),
      indice,
      etiqueta: `Fotos del evento ${this.titulo()}`,
      retorno: origen.currentTarget instanceof HTMLElement ? origen.currentTarget : null,
    });
  }

  ampliarCartel(origen: Event): void {
    const url = this.evento()?.cartel;
    if (!url) {
      return;
    }
    this.visor.set({
      fotos: [{ url, alt: this.titulo() }],
      indice: 0,
      etiqueta: `Cartel del evento ${this.titulo()}`,
      retorno: origen.currentTarget instanceof HTMLElement ? origen.currentTarget : null,
    });
  }

  cerrarVisor(): void {
    this.visor.set(null);
  }

  // ───────── Documentos: la misma lógica que la vista vieja ─────────

  previsualizar(documento: DocumentoApi): void {
    if (!documento?.id || !this.eventoId) {
      this.avisar('No se pudo abrir la vista previa del documento.');
      return;
    }
    if (!esPrevisualizable(documento.tipo)) {
      this.descargar(documento);
      return;
    }
    if (this.esIOS()) {
      const url = this.endpoints.obtenerUrlDescargaDocumentoEvento(this.eventoId, documento.id, false);
      if (!globalThis.window?.open(url, '_blank', 'noopener')) {
        globalThis.window?.location.assign(url);
      }
      return;
    }
    this.endpoints.descargarDocumentoEvento(this.eventoId, documento.id, false).subscribe({
      next: (blob) => {
        const url = globalThis.URL.createObjectURL(blob);
        globalThis.window?.open(url, '_blank', 'noopener');
        setTimeout(() => globalThis.URL.revokeObjectURL(url), 60_000);
      },
      error: () => this.avisar('No se pudo abrir la vista previa del documento.'),
    });
  }

  descargar(documento: DocumentoApi): void {
    if (!documento?.id || !this.eventoId) {
      this.avisar('No se pudo descargar el documento del evento.');
      return;
    }
    if (this.esIOS()) {
      globalThis.window?.location.assign(
        this.endpoints.obtenerUrlDescargaDocumentoEvento(this.eventoId, documento.id, true),
      );
      return;
    }
    this.endpoints.descargarDocumentoEvento(this.eventoId, documento.id, true).subscribe({
      next: (blob) => {
        const url = globalThis.URL.createObjectURL(blob);
        const enlace = globalThis.document?.createElement('a');
        if (!enlace) {
          globalThis.URL.revokeObjectURL(url);
          return;
        }
        enlace.href = url;
        enlace.download = nombreDescarga(documento.nombre, documento.tipo);
        enlace.click();
        globalThis.URL.revokeObjectURL(url);
      },
      error: () => this.avisar('No se pudo descargar el documento del evento.'),
    });
  }

  private mostrar(evento: EventoApi): void {
    const vista = eventoVista(evento, new Date(), ANCHO_CARTEL_DETALLE);
    this.evento.set(vista);
    this.documentos.set(
      (evento.documentos ?? []).map((doc) => ({
        doc,
        tipo: tipoCorto(doc.tipo, doc.nombre),
        previsualizable: esPrevisualizable(doc.tipo),
      })),
    );
    this.estado.set('listo');
    this.actualizarSeo(evento, vista);
    this.cargarFotos();
  }

  /** La galería va aparte; si no hay fotos o falla, la sección no se pinta (como hoy). */
  private cargarFotos(): void {
    this.cargaFotos?.unsubscribe();
    this.cargaFotos = this.fotosApi
      .listar(this.eventoId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (fotos) => this.fotos.set(Array.isArray(fotos) ? fotos : []),
        error: () => this.fotos.set([]),
      });
  }

  private actualizarSeo(evento: EventoApi, vista: EventoVista): void {
    const descripcion = evento.descripcion ?? '';
    const corta = descripcion.length > 155 ? descripcion.substring(0, 152) + '...' : descripcion;
    const imagen = urlCartel(evento) ?? undefined;
    this.seo.updateDynamicSeo({
      title: `${evento.titulo} | Eventos Moi's Kim Do - Taekwondo en Umbrete`,
      description: corta,
      ogImage: imagen,
      canonical: `https://moiskimdo.es/eventos/${evento.id}`,
      ogType: 'article',
      breadcrumbs: [
        { name: 'Inicio', url: '/' },
        { name: 'Eventos', url: '/eventos' },
        { name: evento.titulo, url: `/eventos/${evento.id}` },
      ],
    });
    this.seo.setEventSchema({
      name: evento.titulo,
      description: descripcion,
      image: imagen,
      url: `/eventos/${evento.id}`,
      startDate: vista.fecha?.iso,
    });
  }

  private altFoto(indice: number): string {
    return `Foto ${indice + 1} de ${this.totalFotos()} del evento ${this.titulo()}`;
  }

  private avisar(texto: string): void {
    Swal.fire({ title: 'Error', text: texto, icon: 'error' });
  }

  private esIOS(): boolean {
    const nav = globalThis.navigator;
    if (!nav) {
      return false;
    }
    return /iPad|iPhone|iPod/.test(nav.userAgent ?? '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  }
}
