import { Injectable } from '@angular/core';

import { DatosVale, NOMBRE_FICHERO_VALE, crearImagenVale, descargarBlob } from '../vale-clase-gratis';

/** Crea el PNG del vale y lo descarga. Aparte del componente para poder sustituirlo en las pruebas. */
@Injectable({ providedIn: 'root' })
export class GeneradorValeService {
  async descargar(datos: DatosVale): Promise<void> {
    const imagen = await crearImagenVale(datos);
    descargarBlob(imagen, NOMBRE_FICHERO_VALE);
  }
}
