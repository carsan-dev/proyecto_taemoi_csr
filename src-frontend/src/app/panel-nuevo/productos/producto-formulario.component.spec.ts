import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import Swal from 'sweetalert2';

import { valorDeHoy } from '../../testing/oraculo-hoy';
import { HOY } from './producto-formulario.component.hoy';
import { environment } from '../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../core/http-context';
import { PermisosSesionService } from '../../servicios/authentication/permisos-sesion.service';
import { LoadingService } from '../../servicios/generales/loading.service';
import { AvisosService } from '../avisos/avisos.service';
import { pintarCapas, ponerTokensDePrueba } from '../capas/tokens-prueba';
import { EstilosPanelService } from '../estilos-panel.service';
import { ProductoFormularioComponent } from './producto-formulario.component';

const API = environment.apiUrl;

const PRODUCTO = { id: 7, concepto: 'Viaje al campeonato', precio: 1010.5, vendibleProfesor: true };

/** Lo que se compara de una escritura: método, ruta, credenciales y cuerpo (JSON tal como viaja). */
function forma(r: TestRequest) {
  return {
    metodo: r.request.method,
    url: r.request.urlWithParams,
    credenciales: r.request.withCredentials,
    cuerpo: JSON.stringify(r.request.body),
  };
}

describe('ProductoFormularioComponent (8b-3g, crear y editar producto del panel nuevo)', () => {
  let fixture: ComponentFixture<ProductoFormularioComponent>;
  let http: HttpTestingController;
  let quitarTokens: () => void;
  /** El id de la ruta (sin él, crear): lo leen las dos pantallas, la de hoy por `snapshot` y la nueva por `params`. */
  let idRuta: string | undefined;
  /** Para cambiar de producto sin salir de la pantalla; sin él, los de `idRuta`. */
  let paramsVivos: Subject<{ id: string }> | undefined;
  let navegar: jasmine.Spy;
  let atras: jasmine.Spy;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (n: Element | null | undefined): string => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function esperar(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
    pintarCapas();
    fixture.detectChanges();
  }

  function botonEn(raiz: ParentNode, t: string): HTMLButtonElement {
    const b = Array.from(raiz.querySelectorAll<HTMLButtonElement>('button')).find(
      (x) => (x.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ').trim() === t || texto(x) === t
    );
    if (!b) {
      throw new Error(`Sin botón «${t}»`);
    }
    return b;
  }

  function avisos(): { tipo: string; texto: string }[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.pn-aviso')).map((a) => ({
      tipo: a.classList.contains('pn-aviso--error') ? 'error' : 'otro',
      texto: a.querySelector('.pn-aviso__texto')!.textContent!.replace(/\s+/g, ' ').trim(),
    }));
  }

  function escribirEn(raiz: HTMLElement, selector: string, valor: string, salir = true): void {
    const campo = raiz.querySelector<HTMLInputElement>(selector)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    if (salir) {
      campo.dispatchEvent(new Event('blur'));
    }
  }

  function escribir(id: string, valor: string, salir = true): void {
    escribirEn(el(), `#${id}`, valor, salir);
    fixture.detectChanges();
  }

  const guardar = (): HTMLButtonElement => el().querySelector<HTMLButtonElement>('.producto-form__guardar')!;
  const vendible = (): HTMLInputElement => el().querySelector<HTMLInputElement>('#producto-vendible')!;
  const precio = (): HTMLInputElement => el().querySelector<HTMLInputElement>('#producto-precio')!;

  function crear(id?: number): void {
    idRuta = id === undefined ? undefined : String(id);
    fixture = TestBed.createComponent(ProductoFormularioComponent);
    fixture.detectChanges();
  }

  function editar(producto: object = PRODUCTO): void {
    crear(7);
    http.expectOne(`${API}/productos/7`).flush(producto);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    Swal.close();
    document.querySelectorAll('.swal2-container').forEach((e) => e.remove());
    quitarTokens = ponerTokensDePrueba();
    await TestBed.configureTestingModule({
      imports: [ProductoFormularioComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            get params() {
              return paramsVivos ?? of(idRuta === undefined ? {} : { id: idRuta });
            },
            get snapshot() {
              return { params: idRuta === undefined ? {} : { id: idRuta } };
            },
          },
        },
        { provide: LoadingService, useValue: jasmine.createSpyObj('LoadingService', ['show', 'hide']) },
        { provide: PermisosSesionService, useValue: { tiene: () => false, obtener: () => of({}) } },
        { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
      ],
    }).compileComponents();
    idRuta = undefined;
    paramsVivos = undefined;
    http = TestBed.inject(HttpTestingController);
    navegar = spyOn(TestBed.inject(Router), 'navigate').and.returnValue(Promise.resolve(true));
    atras = spyOn(TestBed.inject(Location), 'back');
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.inject(AvisosService).cerrarTodos();
    pintarCapas();
    document.querySelectorAll('pn-dialogo').forEach((e) => e.remove());
    Swal.close();
    document.querySelectorAll('.swal2-container').forEach((e) => e.remove());
    quitarTokens();
  });

  // ------------------------------------------------------------------ crear

  it('crear: título, enlace «Productos», concepto y precio obligatorios, «Lo puede vender el profesor» con la ayuda de hoy', () => {
    crear();
    expect(texto(el().querySelector('h1'))).toBe('Crear producto');
    expect(el().querySelector('.producto-form__miga a')!.getAttribute('href')).toBe('/productosListar');
    expect(texto(el().querySelector('label[for="producto-concepto"]'))).toBe('Concepto obligatorio');
    expect(texto(el().querySelector('label[for="producto-precio"]'))).toBe('Precio obligatorio');
    expect(precio().type).toBe('text');
    expect(precio().getAttribute('inputmode')).toBe('decimal');
    expect(texto(el().querySelector('#producto-precio-ayuda'))).toBe('En euros, con coma para los decimales: 25 o 1.010,50.');
    expect(vendible().type).toBe('checkbox');
    expect(vendible().checked).toBeFalse();
    expect(texto(el().querySelector('label[for="producto-vendible"]'))).toBe('Lo puede vender el profesor');
    expect(texto(el().querySelector('#producto-vendible-ayuda'))).toBe(
      'Aparecerá en Mi caja para que el profesor lo cobre en efectivo. Las mensualidades, licencias, exámenes, reservas y productos de grado nunca se venden desde ahí.'
    );
    expect(texto(guardar())).toBe('Crear producto');
  });

  /**
   * Crea con la pantalla nueva y devuelve la petición. La de hoy (retirada en 8b-Z) va grabada en `HOY`
   * (producto-formulario.component.hoy.ts): la petición que hacía con el mismo concepto y el precio escrito como ella.
   */
  function crearConLaNueva(concepto: string, precioNuevo: string, marcar: boolean): TestRequest {
    crear();
    escribir('producto-concepto', concepto);
    escribir('producto-precio', precioNuevo);
    if (marcar) {
      vendible().click();
      fixture.detectChanges();
    }
    guardar().click();
    fixture.detectChanges();
    return http.expectOne(`${API}/productos`);
  }

  it('crear: el MISMO POST /productos de hoy, campo a campo (precio es-ES «1.010,50» = hoy «1010.50»)', () => {
    const casos: [string, string, string, boolean][] = [
      ['Viaje al campeonato', '1010.50', '1.010,50', false],
      ['Camiseta del club', '12.5', '12,5', true],
      ['Cuota', '25', '25', false],
      ['Seguro', '1.5', '1.5', true],
      ['Gratis', '0', '0', false],
    ];
    for (const [concepto, , nuevo, marcar] of casos) {
      const nueva = crearConLaNueva(concepto, nuevo, marcar);
      expect(forma(nueva)).withContext(nuevo).toEqual(valorDeHoy(HOY));
      expect(Object.keys(nueva.request.body)).toEqual(['concepto', 'precio', 'vendibleProfesor']);
      nueva.flush({ id: 2 });
      fixture.destroy();
    }
  });

  it('crear: tras guardar, aviso y a Productos (como hoy)', async () => {
    crear();
    escribir('producto-concepto', 'Camiseta del club');
    escribir('producto-precio', '12,50');
    guardar().click();
    fixture.detectChanges();
    const r = http.expectOne(`${API}/productos`);
    expect(r.request.body).toEqual({ concepto: 'Camiseta del club', precio: 12.5, vendibleProfesor: false });
    expect(guardar().getAttribute('aria-busy')).toBe('true');
    expect(texto(guardar())).toBe('Guardando…');
    // Sin doble envío.
    guardar().click();
    fixture.detectChanges();
    http.expectNone(`${API}/productos`);
    r.flush({ id: 30 });
    await esperar();
    expect(avisos()).toEqual([{ tipo: 'otro', texto: 'Producto creado correctamente.' }]);
    expect(navegar).toHaveBeenCalledOnceWith(['/productosListar']);
  });

  it('crear: un error avisa (mensaje del servidor o el de hoy) y deja el formulario como estaba', async () => {
    crear();
    escribir('producto-concepto', 'Camiseta');
    escribir('producto-precio', '12,50');
    guardar().click();
    fixture.detectChanges();
    http.expectOne(`${API}/productos`).flush({}, { status: 500, statusText: 'Error' });
    await esperar();
    expect(avisos()).toEqual([{ tipo: 'error', texto: 'No se pudo crear el producto.' }]);
    expect(navegar).not.toHaveBeenCalled();
    expect(precio().value).toBe('12,50');
    expect(guardar().getAttribute('aria-busy')).toBeNull();
  });

  it('con errores: la acción va con aria-disabled; pulsarla no envía y enseña el resumen con enlaces a cada campo', () => {
    crear();
    expect(guardar().getAttribute('aria-disabled')).toBe('true');
    guardar().click();
    fixture.detectChanges();
    http.expectNone(() => true);
    const resumen = el().querySelector<HTMLElement>('.producto-form__resumen')!;
    expect(resumen.getAttribute('role')).toBe('alert');
    expect(document.activeElement).toBe(resumen);
    expect(texto(resumen.querySelector('h2'))).toBe('Revisa 2 campos antes de guardar');
    const enlaces = Array.from(resumen.querySelectorAll<HTMLAnchorElement>('a'));
    expect(enlaces.map((a) => [a.getAttribute('href'), texto(a)])).toEqual([
      ['#producto-concepto', 'El concepto es obligatorio'],
      ['#producto-precio', 'El precio es obligatorio'],
    ]);
    enlaces[1].click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(precio());
    expect(precio().getAttribute('aria-invalid')).toBe('true');
    expect(precio().getAttribute('aria-describedby')).toBe('producto-precio-ayuda producto-precio-error');
  });

  it('precio: lo que hoy no valía sigue sin enviarse (vacío, texto, negativo) y lo ambiguo se pregunta; error bajo el campo', () => {
    crear();
    escribir('producto-concepto', 'Camiseta');
    const casos: [string, string][] = [
      ['', 'El precio es obligatorio'],
      ['abc', 'Escribe el precio con cifras, por ejemplo 25 o 1.010,50'],
      ['-5', 'El precio debe ser mayor o igual a 0'],
      ['1.234', '«1.234» puede ser 1234 € o 1,234 €: escríbelo sin punto (1234) o con coma (1,234)'],
      ['1,010.50', 'Escribe el precio con cifras, por ejemplo 25 o 1.010,50'],
    ];
    for (const [escrito, mensaje] of casos) {
      escribir('producto-precio', escrito);
      expect(texto(el().querySelector('#producto-precio-error'))).withContext(escrito).toBe(mensaje);
      expect(guardar().getAttribute('aria-disabled')).toBe('true');
      guardar().click();
      fixture.detectChanges();
      http.expectNone(`${API}/productos`);
    }
  });

  it('precio: al salir del campo se escribe en es-ES («1010.5» pasa a «1.010,50»); lo que no se lee se deja como está', () => {
    crear();
    escribir('producto-precio', '1010.5');
    expect(precio().value).toBe('1.010,50');
    escribir('producto-precio', '25');
    expect(precio().value).toBe('25,00');
    escribir('producto-precio', '1.234');
    expect(precio().value).toBe('1.234');
    // Mientras se escribe, no se toca.
    escribir('producto-precio', '7', false);
    expect(precio().value).toBe('7');
  });

  it('pulsar la acción con el foco en un campo no le quita el foco antes del clic (el error del campo movería el botón)', () => {
    crear();
    precio().focus();
    for (const boton of [guardar(), botonEn(el(), 'Cancelar')]) {
      const pulsar = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      boton.dispatchEvent(pulsar);
      expect(pulsar.defaultPrevented).withContext(texto(boton)).toBeTrue();
    }
  });

  it('cancelar: no envía nada y vuelve atrás, como hoy', () => {
    crear();
    escribir('producto-concepto', 'Camiseta');
    escribir('producto-precio', '12');
    botonEn(el(), 'Cancelar').click();
    fixture.detectChanges();
    http.expectNone(() => true);
    expect(atras).toHaveBeenCalledTimes(1);
  });

  // ------------------------------------------------------------------ editar

  it('editar: el GET /productos/{id} de hoy con ERROR_HANDLED_LOCALLY; campos con el precio en es-ES', () => {
    crear(7);
    const r = http.expectOne(`${API}/productos/7`);
    expect(r.request.method).toBe('GET');
    expect(r.request.withCredentials).toBeTrue();
    expect(r.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    r.flush(PRODUCTO);
    fixture.detectChanges();
    expect(texto(el().querySelector('h1'))).toBe('Editar producto');
    expect(el().querySelector<HTMLInputElement>('#producto-concepto')!.value).toBe('Viaje al campeonato');
    expect(precio().value).toBe('1.010,50');
    expect(vendible().checked).toBeTrue();
    expect(texto(guardar())).toBe('Guardar cambios');
    expect(guardar().getAttribute('aria-disabled')).toBeNull();
  });

  it('editar: un producto sin el campo queda desmarcado (como hoy)', () => {
    editar({ id: 7, concepto: 'Cuota', precio: 30 });
    expect(vendible().checked).toBeFalse();
  });

  /** Edita el producto con la pantalla nueva y devuelve la petición (la de hoy, grabada en `HOY`). */
  function editarConLaNueva(cambios: { concepto?: string; precioHoy?: string; precioNuevo?: string; alternar?: boolean }): TestRequest {
    editar();
    if (cambios.concepto !== undefined) {
      escribir('producto-concepto', cambios.concepto);
    }
    if (cambios.precioNuevo !== undefined) {
      escribir('producto-precio', cambios.precioNuevo);
    }
    if (cambios.alternar) {
      vendible().click();
      fixture.detectChanges();
    }
    guardar().click();
    fixture.detectChanges();
    return http.expectOne((r) => r.method === 'PUT' && r.url === `${API}/productos/7`);
  }

  it('editar: el MISMO PUT /productos/{id} de hoy, campo a campo, sin tocar nada y cambiando cada campo', () => {
    const casos = [
      {},
      { concepto: 'Viaje al nacional' },
      { precioHoy: '999.99', precioNuevo: '999,99' },
      { precioHoy: '1234567.89', precioNuevo: '1.234.567,89' },
      { alternar: true },
      { concepto: 'Viaje', precioHoy: '0', precioNuevo: '0', alternar: true },
    ];
    for (const cambios of casos) {
      idRuta = '7';
      const nueva = editarConLaNueva(cambios);
      // Lo de hoy, tal cual, y además lo que se leyó.
      const { antes, ...deHoy } = nueva.request.body;
      expect({ ...forma(nueva), cuerpo: JSON.stringify(deHoy) }).withContext(JSON.stringify(cambios)).toEqual(valorDeHoy(HOY));
      expect(antes).toEqual({ concepto: 'Viaje al campeonato', precio: 1010.5, vendibleProfesor: true });
      expect(Object.keys(nueva.request.body)).toEqual(['concepto', 'precio', 'vendibleProfesor', 'antes']);
      nueva.flush({});
      fixture.destroy();
    }
  });

  it('editar: tras guardar, aviso y a Productos; el error del servidor (renombrar con cargos) se enseña tal cual', async () => {
    editar();
    escribir('producto-concepto', 'Viaje al nacional');
    guardar().click();
    fixture.detectChanges();
    const mensaje = 'No se puede cambiar el nombre de «Viaje al campeonato»: ya tiene cargos y su nombre identifica los cobros de cada periodo (se duplicarían). Cree un producto nuevo.';
    http.expectOne(`${API}/productos/7`).flush({ mensaje }, { status: 400, statusText: 'Bad' });
    await esperar();
    expect(avisos()).toEqual([{ tipo: 'error', texto: mensaje }]);
    expect(navegar).not.toHaveBeenCalled();
    guardar().click();
    fixture.detectChanges();
    http.expectOne(`${API}/productos/7`).flush({});
    await esperar();
    expect(avisos()[1]).toEqual({ tipo: 'otro', texto: 'Producto actualizado correctamente.' });
    expect(navegar).toHaveBeenCalledOnceWith(['/productosListar']);
  });

  // ------------------------------------------------------------------ lo leído (ediciones simultáneas)

  /** Pulsa «Guardar cambios» y devuelve el `PUT`. */
  function enviar(): TestRequest {
    guardar().click();
    fixture.detectChanges();
    return http.expectOne((r) => r.method === 'PUT' && r.url === `${API}/productos/7`);
  }

  const CONFLICTO = {
    mensaje:
      'Otra persona ha cambiado el precio del producto «Viaje al campeonato» mientras lo tenías abierto. No se ha guardado nada: copia lo que hayas escrito y recarga la página.',
    codigo: 'EDICION_SIMULTANEA',
    campos: ['precio'],
  };

  it('editar: solo el nombre: van también el precio y la marca, y en «antes» lo que se leyó (la API conserva el precio nuevo de otra persona)', () => {
    editar();
    escribir('producto-concepto', 'Viaje al nacional');
    expect(JSON.stringify(enviar().request.body)).toBe(
      '{"concepto":"Viaje al nacional","precio":1010.5,"vendibleProfesor":true,' +
        '"antes":{"concepto":"Viaje al campeonato","precio":1010.5,"vendibleProfesor":true}}'
    );
  });

  it('editar: un producto sin precio ni nombre se leyó vacío: «antes» los lleva nulos, no como 0 ni «»', () => {
    editar({ id: 7, concepto: null, precio: null, vendibleProfesor: false });
    escribir('producto-concepto', 'Seguro');
    escribir('producto-precio', '0');
    expect(JSON.stringify(enviar().request.body)).toBe(
      '{"concepto":"Seguro","precio":0,"vendibleProfesor":false,"antes":{"concepto":null,"precio":null,"vendibleProfesor":false}}'
    );
  });

  it('editar: «antes» es el precio del servidor, con todos sus decimales, y no cambia al escribir ni si cambia el objeto leído', () => {
    const leido = { id: 7, concepto: 'Seguro', precio: 12.345, vendibleProfesor: false };
    editar(leido);
    leido.precio = 99;
    escribir('producto-precio', '20');
    escribir('producto-precio', '12,345');
    vendible().click();
    fixture.detectChanges();
    expect(enviar().request.body).toEqual({
      concepto: 'Seguro',
      precio: 12.345,
      vendibleProfesor: true,
      antes: { concepto: 'Seguro', precio: 12.345, vendibleProfesor: false },
    });
  });

  it('editar: tras guardar, el formulario y lo leído pasan a ser la respuesta: un segundo guardado no repone el precio anterior', async () => {
    editar();
    escribir('producto-concepto', 'Viaje al nacional');
    // Otra persona había subido el precio: la API lo conserva y lo devuelve.
    enviar().flush({ id: 7, concepto: 'Viaje al nacional', precio: 1200, vendibleProfesor: true });
    await esperar();
    expect(precio().value).toBe('1.200,00');
    vendible().click();
    fixture.detectChanges();
    expect(enviar().request.body).toEqual({
      concepto: 'Viaje al nacional',
      precio: 1200,
      vendibleProfesor: false,
      antes: { concepto: 'Viaje al nacional', precio: 1200, vendibleProfesor: true },
    });
  });

  it('editar: un 409 enseña el motivo, conserva lo escrito, no da nada por guardado y no cambia lo leído', async () => {
    editar();
    escribir('producto-concepto', 'Viaje al nacional');
    escribir('producto-precio', '900');
    vendible().click();
    fixture.detectChanges();
    const primero = enviar();
    const cuerpo = {
      concepto: 'Viaje al nacional',
      precio: 900,
      vendibleProfesor: false,
      antes: { concepto: 'Viaje al campeonato', precio: 1010.5, vendibleProfesor: true },
    };
    expect(primero.request.body).toEqual(cuerpo);
    primero.flush(CONFLICTO, { status: 409, statusText: 'Conflict' });
    await esperar();
    expect(avisos()).toEqual([{ tipo: 'error', texto: CONFLICTO.mensaje }]);
    expect(navegar).not.toHaveBeenCalled();
    expect(el().querySelector<HTMLInputElement>('#producto-concepto')!.value).toBe('Viaje al nacional');
    expect(precio().value).toBe('900,00');
    expect(vendible().checked).toBeFalse();
    expect(guardar().getAttribute('aria-busy')).toBeNull();
    expect(texto(guardar())).toBe('Guardar cambios');
    // Repetir no se salta el conflicto: sigue comparando con lo que se leyó.
    expect(enviar().request.body).toEqual(cuerpo);
  });

  it('editar: si mientras se guarda se abre otro producto, la respuesta del primero no cambia lo leído del segundo', async () => {
    const params = (paramsVivos = new Subject<{ id: string }>());
    fixture = TestBed.createComponent(ProductoFormularioComponent);
    fixture.detectChanges();
    params.next({ id: '7' });
    http.expectOne(`${API}/productos/7`).flush(PRODUCTO);
    fixture.detectChanges();
    const primero = enviar();
    params.next({ id: '8' });
    http.expectOne(`${API}/productos/8`).flush({ id: 8, concepto: 'Camiseta', precio: 12, vendibleProfesor: false });
    primero.flush(PRODUCTO);
    await esperar();
    expect(precio().value).toBe('12,00');
    guardar().click();
    expect(http.expectOne((r) => r.method === 'PUT' && r.url === `${API}/productos/8`).request.body).toEqual({
      concepto: 'Camiseta',
      precio: 12,
      vendibleProfesor: false,
      antes: { concepto: 'Camiseta', precio: 12, vendibleProfesor: false },
    });
  });

  it('crear: no lleva «antes»', () => {
    const r = crearConLaNueva('Camiseta', '12', false);
    expect(Object.keys(r.request.body)).toEqual(['concepto', 'precio', 'vendibleProfesor']);
  });

  it('editar: esqueleto y, si la lectura falla, bloque de error con «Reintentar» (no SweetAlert2)', () => {
    crear(7);
    expect(el().querySelector('pn-esqueleto')).not.toBeNull();
    http.expectOne(`${API}/productos/7`).flush({}, { status: 404, statusText: 'No' });
    fixture.detectChanges();
    const error = el().querySelector('pn-bloque-error')!;
    expect(texto(error)).toContain('No se pudo cargar el producto');
    expect(navegar).not.toHaveBeenCalled();
    botonEn(error, 'Reintentar').click();
    fixture.detectChanges();
    http.expectOne(`${API}/productos/7`).flush(PRODUCTO);
    fixture.detectChanges();
    expect(precio().value).toBe('1.010,50');
  });

  it('editar con un id que no es un número (productosEditar/abc): bloque de error sin «Reintentar», enlace al listado, ninguna petición y sin poder guardar', () => {
    idRuta = 'abc';
    fixture = TestBed.createComponent(ProductoFormularioComponent);
    fixture.detectChanges();
    http.expectNone((r) => r.url.startsWith(`${API}/productos`));
    const error = el().querySelector('pn-bloque-error')!;
    expect(error).not.toBeNull();
    expect(texto(error)).toContain('No se encontró el producto');
    expect(Array.from(error.querySelectorAll('button')).length).toBe(0);
    expect(el().querySelector('.producto-form__guardar')).toBeNull();
    expect(el().querySelector('form')).toBeNull();
    expect(el().querySelector('.producto-form__miga a')).not.toBeNull();
    fixture.componentInstance.guardar();
    http.expectNone((r) => r.url.startsWith(`${API}/productos`));
    expect(fixture.componentInstance.modo).toBe('editar');
  });

  it('guardar no se cancela al salir: la petición sigue y no navega tras destruir', async () => {
    editar();
    guardar().click();
    fixture.detectChanges();
    const r = http.expectOne((x) => x.method === 'PUT');
    fixture.destroy();
    expect(r.cancelled).toBeFalse();
    r.flush({});
    await esperar();
    expect(navegar).not.toHaveBeenCalled();
  });
});
