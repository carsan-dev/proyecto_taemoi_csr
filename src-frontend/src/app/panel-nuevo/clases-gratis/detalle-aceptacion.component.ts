import { Component, Input } from '@angular/core';

import { AceptacionClaseGratis } from './aceptaciones-clase-gratis.service';
import {
  TEXTO_SIN_CLASE,
  contactoVisible,
  fechaBorrado,
  fechaMadrid,
  horaMadrid,
  nombreClase,
  numeroVale,
  textoEdad,
} from './clases-gratis-vista';
import { TITULO_DOCUMENTO_RESPONSABILIDAD, textoDeVersion } from './textos-responsabilidad';

/**
 * El cuerpo del detalle de una aceptación (boceto aprobado, «Detalle»): los datos, el texto exacto de la versión
 * aceptada, la casilla que marcó y «Se borra sola el …». Lo usan el panel lateral y la hoja de impresión del justificante.
 */
@Component({
  selector: 'pn-detalle-aceptacion',
  standalone: true,
  template: `
    @let a = aceptacion;
    @let texto = textoDeVersion(a.versionTexto);
    <dl class="acd__datos">
      <div>
        <dt>Quién reserva y acepta</dt>
        <dd>{{ a.nombre }}@if (a.quien === 'peque') {<span class="acd__suave">Padre, madre o tutor</span>}</dd>
      </div>
      <div>
        <dt>Contacto</dt>
        <dd>{{ contactoVisible(a.contacto) }}</dd>
      </div>
      <div>
        <dt>Para quién es la clase</dt>
        <dd>
          @if (a.quien === 'peque') {
          {{ a.participante }}<span class="acd__suave">Su hijo o hija, {{ textoEdad(a.edad) }}</span>
          } @else {
          Para sí
          }
        </dd>
      </div>
      <div>
        <dt>Clase</dt>
        <dd>{{ nombreClase(a.clase) ?? sinClase }}</dd>
      </div>
      <div>
        <dt>Fecha y hora</dt>
        <dd data-cifras>{{ fechaMadrid(a.aceptadaEn) }}, {{ horaMadrid(a.aceptadaEn) }}</dd>
      </div>
      <div>
        <dt>N.º del vale</dt>
        <dd data-cifras>{{ numeroVale(a.numero) }}</dd>
      </div>
    </dl>
    <section class="acd__texto" [attr.aria-labelledby]="idTexto">
      <h3 class="acd__texto-titulo" [id]="idTexto">Texto aceptado</h3>
      @if (texto) {
      <p class="acd__version" data-cifras>Versión {{ a.versionTexto }} · {{ texto.fecha }}</p>
      <div class="acd__documento">
        <h4>{{ tituloDocumento }}</h4>
        <p class="acd__documento-version" data-cifras>Versión {{ a.versionTexto }} · {{ texto.fecha }}</p>
        @for (p of texto.parrafos; track $index) {
        <p>{{ p }}</p>
        }
        <p class="acd__declara">Quien acepta declara:</p>
        <blockquote><p>«{{ texto.declaracion }}»</p></blockquote>
      </div>
      <p class="acd__casilla">
        <span class="acd__marca" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"
            stroke-linecap="round" stroke-linejoin="round"><path d="m5.5 12.5 4 4 9-9.5"></path></svg></span>
        <span><strong>Casilla que marcó</strong>{{ texto.casilla[a.quien] }}</span>
      </p>
      } @else {
      <p class="acd__version" data-cifras>Versión {{ a.versionTexto }}</p>
      <p class="acd__desconocida">Este panel aún no tiene el texto de la versión {{ a.versionTexto }}. La aceptación está guardada igualmente.</p>
      }
    </section>
    <p class="acd__borrado">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
        stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"></circle><path d="M12 7.5V12l3 2"></path></svg>
      <span>Se borra sola el <strong data-cifras>{{ fechaBorrado(a.aceptadaEn) }}</strong>, cinco años después de aceptarla.</span>
    </p>
  `,
  styleUrls: ['./detalle-aceptacion.component.scss'],
})
export class DetalleAceptacionComponent {
  private static siguiente = 0;

  @Input({ required: true }) aceptacion!: AceptacionClaseGratis;

  readonly idTexto = `acd-texto-${++DetalleAceptacionComponent.siguiente}`;
  readonly sinClase = TEXTO_SIN_CLASE;
  readonly tituloDocumento = TITULO_DOCUMENTO_RESPONSABILIDAD;
  readonly textoDeVersion = textoDeVersion;
  readonly contactoVisible = contactoVisible;
  readonly textoEdad = textoEdad;
  readonly nombreClase = nombreClase;
  readonly fechaMadrid = fechaMadrid;
  readonly horaMadrid = horaMadrid;
  readonly fechaBorrado = fechaBorrado;
  readonly numeroVale = numeroVale;
}
