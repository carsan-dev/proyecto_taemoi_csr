import { Injectable, signal } from '@angular/core';

/**
 * Dice si la introducción de la home («Maki te recibe») está en pantalla. La marca la propia introducción al mostrarse y
 * al retirarse (sola, saltada o destruida). La puerta lo consulta para no pedir, decodificar ni preparar las fotos
 * grandes del interior mientras el cinturón se anima: compiten con él por el hilo principal y la GPU.
 */
@Injectable({ providedIn: 'root' })
export class EscaparateIntroService {
  private readonly enPantalla = signal(false);
  private esperando: (() => void)[] = [];

  /** La introducción está en pantalla (también mientras se desvanece al saltarla). */
  readonly enCurso = this.enPantalla.asReadonly();

  empezar(): void {
    this.enPantalla.set(true);
  }

  acabar(): void {
    this.enPantalla.set(false);
    const avisos = this.esperando;
    this.esperando = [];
    avisos.forEach((avisar) => avisar());
  }

  /** Avisa cuando acabe la introducción; si no está en pantalla, enseguida. */
  alAcabar(avisar: () => void): void {
    if (this.enPantalla()) {
      this.esperando.push(avisar);
    } else {
      avisar();
    }
  }
}
