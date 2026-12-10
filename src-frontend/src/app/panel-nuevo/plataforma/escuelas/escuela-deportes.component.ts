import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import {
  CambioGrado,
  CambiosDeDeporte,
  DeporteDeEscuela,
  DeporteDisponible,
  DeportesDeEscuela,
  DeportesPlataformaService,
  GradoMolde,
  mensajeDeErrorApi,
} from '../../../servicios/plataforma/deportes-plataforma.service';
import { CatalogoService } from '../../../features/catalogo/catalogo.service';
import { AcentoEscuelaDirective } from '../../acento-escuela.directive';
import { AvisosService } from '../../avisos/avisos.service';
import { BloqueErrorComponent } from '../../carga/bloque-error.component';
import { BotonOcupadoComponent } from '../../carga/boton-ocupado.component';
import { CinturonComponent } from '../../cinturon/cinturon.component';
import { plural } from '../../formato/formato-es';
import { DialogoPlataformaComponent } from '../dialogo-plataforma.component';
import {
  Trozo,
  cintosCambio,
  detalleCambio,
  frasesBloqueo,
  textoAplicado,
  textoAplicar,
  textoMotivo,
  textoResumenCambios,
  textoRevisar,
  tipoCambio,
} from './escuelas-vista';

interface Bloqueo {
  deporte: string;
  situacion: Trozo[];
  salida: string;
}

interface Revision {
  deporte: DeporteDeEscuela;
  cambios: CambiosDeDeporte;
  molde: Map<number, GradoMolde>;
}

/**
 * Plataforma › Escuelas › {escuela} › Deportes (boceto del catálogo común, estados 7-10): una tarjeta por deporte que
 * imparte (alumnos activos, grupos, grados y si están al día) con «Quitar» y «Revisar y aplicar», y los que no imparte
 * con «Activar». Activar copia los grados enlazados al catálogo, sin tarifas ni productos (d581); quitar con alumnos o
 * grupos se bloquea con su recuento (d578, 409); revisar enseña cada cambio con si se aplicará y, si no, por qué (d583,
 * d585, d591). Solo la plataforma (d577, `plataformaGuard`).
 */
@Component({
  selector: 'pn-escuela-deportes',
  standalone: true,
  imports: [RouterLink, AcentoEscuelaDirective, BloqueErrorComponent, BotonOcupadoComponent, CinturonComponent, DialogoPlataformaComponent],
  templateUrl: './escuela-deportes.component.html',
  styleUrls: ['./escuela-deportes.component.scss'],
})
export class EscuelaDeportesComponent implements OnInit {
  private readonly servicio = inject(DeportesPlataformaService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly avisos = inject(AvisosService);
  private readonly catalogo = inject(CatalogoService);
  private readonly destroyRef = inject(DestroyRef);

  organizacionId = 0;
  readonly datos = signal<DeportesDeEscuela | null>(null);
  readonly error = signal(false);
  /** Deporte con una acción en vuelo (quitar o abrir la revisión). */
  readonly enVuelo = signal<number | null>(null);

  readonly activando = signal<DeporteDisponible | null>(null);
  readonly ocupadoActivar = signal(false);
  readonly bloqueo = signal<Bloqueo | null>(null);
  readonly revision = signal<Revision | null>(null);
  readonly ocupadoAplicar = signal(false);

  readonly plural = plural;
  readonly resumen = textoResumenCambios;
  readonly tipo = tipoCambio;
  readonly detalle = detalleCambio;
  readonly motivo = textoMotivo;

  ngOnInit(): void {
    this.organizacionId = Number(this.ruta.snapshot.paramMap.get('id'));
    this.cargar();
  }

  get nombreEscuela(): string {
    return this.datos()?.nombre ?? '';
  }

  cargar(): void {
    this.error.set(false);
    this.servicio
      .deportesDeEscuela(this.organizacionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => this.datos.set({ ...d, imparte: d.imparte ?? [], noImparte: d.noImparte ?? [] }),
        error: () => this.error.set(true),
      });
  }

  /** Si la escuela tocada es la de la sesión, su catálogo (deportes, grados, tarifas) ha cambiado: se vuelve a pedir. */
  private recargarCatalogoSiEsLaDeLaSesion(): void {
    if (this.catalogo.catalogo()?.organizacion.id === this.organizacionId) {
      this.catalogo.recargar().subscribe({ error: () => undefined });
    }
  }

  // ------------------------------------------------------------------ activar (estado 8)

  abrirActivar(d: DeporteDisponible): void {
    this.activando.set(d);
  }

  cerrarActivar(): void {
    if (!this.ocupadoActivar()) this.activando.set(null);
  }

  confirmarActivar(): void {
    const d = this.activando();
    if (!d || this.ocupadoActivar()) return;
    this.ocupadoActivar.set(true);
    this.servicio
      .activar(this.organizacionId, d.deporteId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.ocupadoActivar.set(false);
          this.activando.set(null);
          this.avisos.exito(`${d.nombre} activado en ${this.nombreEscuela}.`);
          this.cargar();
          this.recargarCatalogoSiEsLaDeLaSesion();
        },
        error: (e) => {
          this.ocupadoActivar.set(false);
          this.activando.set(null);
          this.avisos.error(mensajeDeErrorApi(e) ?? `No se pudo activar ${d.nombre}.`);
          this.cargar();
        },
      });
  }

  // ------------------------------------------------------------------ quitar (estado 9)

  quitar(d: DeporteDeEscuela): void {
    if (this.enVuelo() !== null) return;
    this.enVuelo.set(d.deporteId);
    this.servicio
      .quitar(this.organizacionId, d.deporteId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.enVuelo.set(null);
          this.avisos.exito(`${d.nombre} quitado de ${this.nombreEscuela}.`);
          this.cargar();
          this.recargarCatalogoSiEsLaDeLaSesion();
        },
        error: (e) => {
          this.enVuelo.set(null);
          if (e instanceof HttpErrorResponse && e.status === 409 && e.error && 'alumnosActivos' in e.error) {
            const frases = frasesBloqueo(this.nombreEscuela, d.nombre, e.error);
            this.bloqueo.set({ deporte: d.nombre, ...frases });
            return;
          }
          this.avisos.error(mensajeDeErrorApi(e) ?? `No se pudo quitar ${d.nombre}.`);
        },
      });
  }

  cerrarBloqueo(): void {
    this.bloqueo.set(null);
  }

  // ------------------------------------------------------------------ revisar y aplicar (estado 10)

  revisar(d: DeporteDeEscuela): void {
    if (this.enVuelo() !== null) return;
    this.enVuelo.set(d.deporteId);
    forkJoin({
      cambios: this.servicio.cambios(this.organizacionId, d.deporteId),
      ficha: this.servicio.ficha(d.deporteId),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ cambios, ficha }) => {
          this.enVuelo.set(null);
          this.revision.set({ deporte: d, cambios, molde: new Map(ficha.grados.map((g) => [g.id, g])) });
        },
        error: (e) => {
          this.enVuelo.set(null);
          this.avisos.error(mensajeDeErrorApi(e) ?? `No se pudieron leer los cambios de ${d.nombre}.`);
        },
      });
  }

  cerrarRevision(): void {
    if (!this.ocupadoAplicar()) this.revision.set(null);
  }

  aplicables(r: Revision): number {
    return r.cambios.cambios.filter((c) => c.seAplica).length;
  }

  textoAplicar(r: Revision): string {
    return textoAplicar(this.aplicables(r));
  }

  textoRevisar(r: Revision): string {
    return textoRevisar(r.deporte.nombre, this.nombreEscuela, r.cambios.gradosSincronizadosEn);
  }

  cintos(r: Revision, c: CambioGrado) {
    return cintosCambio(c, r.molde);
  }

  aplicar(): void {
    const r = this.revision();
    if (!r || this.ocupadoAplicar() || !this.aplicables(r)) return;
    this.ocupadoAplicar.set(true);
    this.servicio
      .aplicar(this.organizacionId, r.deporte.deporteId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.ocupadoAplicar.set(false);
          this.revision.set(null);
          this.avisos.exito(textoAplicado(r.deporte.nombre, res.aplicados?.length ?? 0, res.noAplicados?.length ?? 0));
          this.cargar();
          this.recargarCatalogoSiEsLaDeLaSesion();
        },
        error: (e) => {
          this.ocupadoAplicar.set(false);
          this.revision.set(null);
          this.avisos.error(mensajeDeErrorApi(e) ?? `No se pudieron aplicar los cambios de ${r.deporte.nombre}.`);
          this.cargar();
        },
      });
  }
}
