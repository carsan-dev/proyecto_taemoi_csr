import { ElementRef, Signal, effect } from '@angular/core';

/**
 * Lleva `valor` al input solo cuando difiere de lo que ya tiene. Con `[value]="valor()"` Angular reescribe el input en
 * cada pulsación; en un campo de fecha, al borrar un segmento el input da '' (fecha incompleta), Angular escribe '' y
 * Chrome borra la fecha entera. Así, lo que viene del propio input no se vuelve a escribir, y lo que llega de fuera
 * (limpiar el formulario, precargar el correo) sí. Llamar desde el constructor.
 */
export function sincronizarValor(
  entrada: Signal<ElementRef<HTMLInputElement> | undefined>,
  valor: Signal<string>
): void {
  effect(() => {
    const input = entrada()?.nativeElement;
    const nuevo = valor();
    if (input && input.value !== nuevo) {
      input.value = nuevo;
    }
  });
}
