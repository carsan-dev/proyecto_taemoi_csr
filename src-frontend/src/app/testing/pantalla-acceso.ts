import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Observable, throwError } from 'rxjs';

import { MarcaEscuelaLoginService } from '../componentes/vistas/vista-login/marca-escuela-login.service';
import { AuthenticationService } from '../servicios/authentication/authentication.service';

/** Solo para los specs: un fallo HTTP con el cuerpo que se diga. */
export const falloHttp = (status: number, error: unknown = null): Observable<never> =>
  throwError(() => new HttpErrorResponse({ status, error }));

/** El cuerpo de nginx en un 429: nunca se enseña. */
export const HTML_NGINX = '<html><body><h1>429 Too Many Requests</h1><hr>nginx</body></html>';

/**
 * Solo para los specs: una pantalla de acceso montada en el documento (el foco lo necesita), sin pedir la marca de la
 * escuela y con el router espiado. `token`: el `?token=` de la URL; null si no lo trae.
 */
export class PantallaAcceso<T> {
  readonly fixture: ComponentFixture<T>;
  readonly navigate: jasmine.Spy;
  readonly replaceState: jasmine.Spy;
  /** Cuántas veces se había llamado a `replaceState` cuando el marco pidió la marca (-1 si no la pidió). */
  private replaceAntesDeLaMarca = -1;
  readonly route = {
    snapshot: { queryParamMap: convertToParamMap(this.token === null ? {} : { token: this.token }) },
  };

  constructor(componente: Type<T>, auth: Partial<Record<keyof AuthenticationService, unknown>>, private readonly token: string | null = null) {
    TestBed.configureTestingModule({
      imports: [componente],
      providers: [
        provideRouter([]),
        { provide: AuthenticationService, useValue: auth },
        { provide: ActivatedRoute, useValue: this.route },
        {
          provide: MarcaEscuelaLoginService,
          useValue: {
            escuela: () => {
              this.replaceAntesDeLaMarca = this.replaceState.calls.count();
              return NEVER;
            },
          },
        },
      ],
    });
    this.navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    this.replaceState = spyOn(TestBed.inject(Location), 'replaceState');
    this.fixture = TestBed.createComponent(componente);
    document.body.appendChild(this.raiz);
    this.pintar();
  }

  get raiz(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
  }
  get hoja(): HTMLElement {
    return this.raiz.querySelector<HTMLElement>('.hoja')!;
  }
  /** El título de la hoja (solo hay uno). */
  get titulo(): string {
    const titulos = this.hoja.querySelectorAll('h1');
    expect(titulos.length).withContext('un solo h1').toBe(1);
    return titulos[0].textContent!.trim();
  }
  /** La frase de una pantalla de resultado. */
  get texto(): string {
    return limpio(this.hoja.querySelector('.resultado .texto'));
  }
  /** El aviso del servidor, arriba del formulario. */
  get aviso(): string {
    return Array.from(this.hoja.querySelectorAll('form [role=alert] p')).map(limpio).join(' ');
  }
  /** Los enlaces bajo la hoja: [texto, destino]. */
  get secundarios(): (string | null)[][] {
    return Array.from(this.raiz.querySelectorAll('.centro > .secundarios a')).map((a) => [limpio(a), a.getAttribute('href')]);
  }
  /** El único botón negro: el de enviar o el de la pantalla de resultado. */
  get boton(): HTMLButtonElement {
    const botones = this.hoja.querySelectorAll<HTMLButtonElement>('.boton-negro');
    expect(botones.length).withContext('un solo botón principal').toBe(1);
    return botones[0];
  }
  get textoBoton(): string {
    return limpio(this.boton);
  }
  /** ¿El foco está en el título de la hoja? */
  get focoEnTitulo(): boolean {
    return document.activeElement === this.hoja.querySelector('h1');
  }

  pintar(): void {
    this.fixture.detectChanges();
  }
  campo(id: string): HTMLInputElement {
    return this.hoja.querySelector<HTMLInputElement>(`#${id}`)!;
  }
  error(id: string): string {
    return limpio(this.hoja.querySelector(`#e-${id}`));
  }
  escribir(id: string, valor: string): void {
    this.campo(id).value = valor;
    this.campo(id).dispatchEvent(new Event('input', { bubbles: true }));
    this.pintar();
  }
  enviar(): void {
    this.hoja.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    this.pintar();
  }
  pulsar(): void {
    this.boton.click();
    this.pintar();
  }

  /** El token sale de la barra y del estado del router nada más abrir la página. */
  esperarTokenFuera(ruta: string): void {
    expect(this.replaceState).toHaveBeenCalledWith(ruta);
    // La petición de la marca lleva la URL del documento como Referer: el token tiene que estar fuera ya entonces.
    expect(this.replaceAntesDeLaMarca).withContext('token fuera de la barra antes de pedir la marca').toBeGreaterThan(0);
    expect(this.navigate).toHaveBeenCalledWith(
      [],
      jasmine.objectContaining({ relativeTo: this.route, queryParams: {}, replaceUrl: true })
    );
  }
  /** Nada que no sea para el usuario: ni HTML, ni «1 hora», ni «token». */
  esperarTextoLimpio(): void {
    expect(this.raiz.textContent).not.toMatch(/<|html|nginx|Too Many|1 hora|token|undefined|null/i);
  }
}

function limpio(elemento: Element | null): string {
  return elemento?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}
