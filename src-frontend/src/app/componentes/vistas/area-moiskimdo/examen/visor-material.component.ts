import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { PdfViewerComponent } from '../../../generales/pdf-viewer/pdf-viewer.component';
import { FilaMaterial } from '../logica/material';

/**
 * Lo de dentro del visor del material (boceto fase3-bloque4, `.marco-visor`): el PDF con `app-pdf-viewer` (el `Blob`
 * privado ya descargado; menú contextual bloqueado y sin «Expandir», que dentro del diálogo no tiene sitio) o el vídeo
 * con los mismos atributos que la vista vieja (`materiales-examen-user.component.html`, reproductor): sin descarga,
 * sin velocidad ni emisión remota, sin imagen en imagen y sin menú contextual.
 *
 * Va siempre dentro de un `@defer` de la pantalla de Examen: pdf.js (`pdfjs-dist`) queda en su propio chunk y solo se
 * baja al abrir el visor.
 */
@Component({
  selector: 'app-area-visor-material',
  standalone: true,
  imports: [PdfViewerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './visor-material.component.html',
  styleUrl: './visor-material.component.scss',
})
export class AreaVisorMaterialComponent {
  readonly fila = input.required<FilaMaterial>();
  /** El PDF ya descargado (documentos); `null` en los vídeos. */
  readonly blob = input<Blob | null>(null);
  /** El vídeo no se ha podido cargar: la pantalla cierra el visor y deja el aviso en la fila. */
  readonly falloVideo = output<void>();

  bloquear(evento: Event): void {
    evento.preventDefault();
    evento.stopPropagation();
  }
}
