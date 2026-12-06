import { RelojAvion } from '../vuelo-avion';

/** Reloj de mentira del avión: los fotogramas avanzan a mano, de 16 en 16 ms. Con `reducir`, sin vuelo. */
export class RelojManual implements RelojAvion {
  t = 0;
  reducir = false;
  pedidos = 0;
  private cola = new Map<number, (t: number) => void>();
  private siguiente = 1;

  pedir(cb: (t: number) => void): number {
    this.pedidos++;
    const id = this.siguiente++;
    this.cola.set(id, cb);
    return id;
  }
  cancelar(id: number): void {
    this.cola.delete(id);
  }
  ahora(): number {
    return this.t;
  }
  reducido(): boolean {
    return this.reducir;
  }
  /** Avanza `ms` pintando un fotograma cada 16 ms. */
  avanzar(ms: number): void {
    const fin = this.t + ms;
    while (this.t < fin) {
      this.t = Math.min(this.t + 16, fin);
      const pendientes = [...this.cola.values()];
      this.cola.clear();
      pendientes.forEach((cb) => cb(this.t));
    }
  }
}
