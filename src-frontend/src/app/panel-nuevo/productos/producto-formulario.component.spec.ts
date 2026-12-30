import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ResolveEnd, Router, provideRouter } from '@angular/router';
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
import { ConflictoEdicionService } from '../conflicto/conflicto-edicion.service';
import { DialogoConflictoComponent } from '../conflicto/dialogo-conflicto.component';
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
    // La ventana, ya cargada: el `import()` del navegador tarda más que `esperar()`.
    const conflictos = TestBed.inject(ConflictoEdicionService) as unknown as { cargarComponente: () => Promise<unknown> };
    conflictos.cargarComponente = () => Promise.resolve(DialogoConflictoComponent);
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

  it('editar: un 409 relee y pregunta qué se guarda; volver conserva lo escrito y lo leído, y guardar otra vez vuelve a preguntar', async () => {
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
    for (const intento of [primero, null]) {
      // Repetir no se salta el conflicto: sigue comparando con lo que se leyó.
      const peticion = intento ?? enviar();
      expect(peticion.request.body).toEqual(cuerpo);
      rechazar(peticion);
      expect(texto(guardar())).withContext('mientras relee').toBe('Guardando…');
      await releer({ precio: 1200 });
      expect(etiquetas()).toEqual(['Precio']);
      expect(valores()).toEqual(['900,00 €', '1.200,00 €']);
      expect(intro()).toBe('Elige qué se guarda. Tus otros cambios se guardan también.');
      expect(avisos()).withContext('la ventana sustituye al aviso').toEqual([]);
      botonEn(ventana()!, 'Volver al producto').click();
      await esperar();
      expect(ventana()).toBeNull();
      sinPeticiones();
      expect(avisos()).toEqual([]);
      expect(navegar).not.toHaveBeenCalled();
      expect(concepto().value).toBe('Viaje al nacional');
      expect(precio().value).toBe('900,00');
      expect(vendible().checked).toBeFalse();
      expect(guardar().getAttribute('aria-busy')).toBeNull();
      expect(texto(guardar())).toBe('Guardar cambios');
    }
  });

  // ------------------------------------------------------------------ otra persona cambió lo mismo (pieza 5)

  const concepto = (): HTMLInputElement => el().querySelector<HTMLInputElement>('#producto-concepto')!;
  const ventana = (): HTMLElement | null => document.querySelector<HTMLElement>('pn-dialogo-conflicto');
  const etiquetas = (): string[] => Array.from(ventana()!.querySelectorAll('legend')).map(texto);
  /** De cada dato, lo mío y lo de ahora. */
  const valores = (): string[] => Array.from(ventana()!.querySelectorAll('.conflicto__valor')).map(texto);
  const intro = (): string => texto(ventana()!.querySelector('.conflicto__intro'));
  const guardarVentana = (): HTMLButtonElement => ventana()!.querySelector<HTMLButtonElement>('.conflicto__guardar')!;

  function elegir(etiqueta: string, cual: 'mio' | 'ahora'): void {
    const dato = Array.from(ventana()!.querySelectorAll('fieldset')).find((f) => texto(f.querySelector('legend')) === etiqueta)!;
    dato.querySelector<HTMLInputElement>(`input[value="${cual}"]`)!.click();
  }

  function rechazar(peticion: TestRequest): void {
    peticion.flush(CONFLICTO, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
  }

  const unaLectura = (id = 7): TestRequest => http.expectOne((r) => r.method === 'GET' && r.url === `${API}/productos/${id}`);
  const unReenvio = (): TestRequest => http.expectOne((r) => r.method === 'PUT' && r.url === `${API}/productos/7`);
  const sinPeticiones = (): void => http.expectNone((r) => r.url.startsWith(`${API}/productos`));

  /** Responde a la relectura con el producto leído y lo que cambió la otra persona. */
  async function releer(cambios: object): Promise<void> {
    const lectura = unaLectura();
    expect(lectura.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    lectura.flush({ ...PRODUCTO, ...cambios });
    await esperar();
  }

  /** Cambia el precio a 900 a la vez que otra persona lo pone a 1200, y deja la ventana abierta. */
  async function conVentana(): Promise<void> {
    editar();
    escribir('producto-precio', '900');
    rechazar(enviar());
    await releer({ precio: 1200 });
    expect(ventana()).not.toBeNull();
  }

  async function reenviarLoMio(): Promise<TestRequest> {
    elegir('Precio', 'mio');
    guardarVentana().click();
    await esperar();
    return unReenvio();
  }

  it('sin sesión o sin permiso al releer: cierra la ventana, avisa y conserva lo escrito', async () => {
    for (const status of [401, 403]) {
      editar();
      escribir('producto-precio', '900,00');
      rechazar(enviar());
      unaLectura().error(new ProgressEvent('error'));
      await esperar();
      ventana()!.querySelector<HTMLButtonElement>('.conflicto__fallo button')!.click();
      unaLectura().flush({ mensaje: 'No se puede' }, { status, statusText: 'Error' });
      await esperar();
      expect(ventana()).withContext(String(status)).toBeNull();
      expect([precio().value, precio().readOnly]).toEqual(['900,00', false]);
      expect(avisos()).toEqual([{ tipo: 'error', texto: 'No se puede' }]);
      sinPeticiones();
      TestBed.inject(AvisosService).cerrarTodos();
      pintarCapas();
      fixture.destroy();
    }
  });

  it('los campos no se cambian desde que se pulsa hasta el desenlace; al fallar o volver, se sigue escribiendo', async () => {
    const vendible = (): HTMLInputElement => el().querySelector<HTMLInputElement>('#producto-vendible')!;
    const bloqueados = (): boolean[] => [concepto().readOnly, precio().readOnly, vendible().getAttribute('aria-disabled') === 'true'];
    const escrito = (): unknown[] => [concepto().value, precio().value, vendible().checked];
    const [SI, NO] = [[true, true, true], [false, false, false]];
    editar();
    escribir('producto-concepto', 'Viaje al nacional');
    escribir('producto-precio', '900,00');
    vendible().click();
    fixture.detectChanges();
    const mio = ['Viaje al nacional', '900,00', false];
    expect(bloqueados()).toEqual(NO);

    concepto().focus();
    const primero = enviar();
    expect(bloqueados()).withContext('guardando').toEqual(SI);
    expect(document.activeElement).withContext('al guardar con Intro no se pierde el foco').toBe(concepto());
    vendible().click();
    primero.flush({}, { status: 500, statusText: 'Error' });
    await esperar();
    expect(bloqueados()).withContext('tras fallar').toEqual(NO);
    expect(escrito()).toEqual(mio);

    rechazar(enviar());
    expect(bloqueados()).withContext('releyendo').toEqual(SI);
    await releer({ precio: 1200 });
    expect(ventana()).not.toBeNull();
    expect(bloqueados()).withContext('con la ventana').toEqual(SI);
    ventana()!.querySelector<HTMLButtonElement>('.conflicto__volver')!.click();
    await esperar();
    expect(ventana()).toBeNull();
    expect(bloqueados()).withContext('tras volver').toEqual(NO);
    expect(escrito()).toEqual(mio);
    escribir('producto-concepto', 'Viaje al europeo');
    expect(enviar().request.body.concepto).toBe('Viaje al europeo');
  });

  it('el interruptor con el foco lo conserva al guardar y no cambia hasta el desenlace', async () => {
    // El navegador quita el foco de un control desactivado al pintar, no al poner el atributo.
    const pintar = (): Promise<void> => new Promise((listo) => requestAnimationFrame(() => setTimeout(listo)));
    const estado = (): unknown[] => [vendible().checked, fixture.componentInstance.form.getRawValue().vendibleProfesor];
    editar();
    vendible().click();
    fixture.detectChanges();
    expect(estado()).toEqual([false, false]);

    vendible().focus();
    const r = enviar();
    await pintar();
    expect(document.activeElement).withContext('guardando').toBe(vendible());
    expect(vendible().getAttribute('aria-disabled')).toBe('true');
    vendible().click();
    el().querySelector<HTMLLabelElement>('label[for="producto-vendible"]')!.click();
    fixture.detectChanges();
    expect(estado()).withContext('clic bloqueado').toEqual([false, false]);

    r.flush({}, { status: 500, statusText: 'Error' });
    await esperar();
    expect(vendible().getAttribute('aria-disabled')).toBeNull();
    vendible().click();
    expect(estado()).withContext('tras fallar').toEqual([true, true]);
  });

  it('conflicto: reenvía lo de ahora con lo elegido y mis otros cambios; lo que no toqué lleva lo de la otra persona', async () => {
    const ahora = { concepto: 'Viaje al campeonato', precio: 1200, vendibleProfesor: false };
    for (const [cual, precioEnviado] of [['mio', 900], ['ahora', 1200]] as const) {
      editar();
      escribir('producto-concepto', 'Viaje al nacional');
      escribir('producto-precio', '900');
      rechazar(enviar());
      await releer(ahora);
      expect(guardarVentana().getAttribute('aria-disabled')).withContext('nada viene elegido').toBe('true');
      elegir('Precio', cual);
      guardarVentana().click();
      await esperar();
      const r = unReenvio();
      expect(JSON.stringify(r.request.body))
        .withContext(cual)
        .toBe(JSON.stringify({ concepto: 'Viaje al nacional', precio: precioEnviado, vendibleProfesor: false, antes: ahora }));
      r.flush({ id: 7, ...ahora, concepto: 'Viaje al nacional', precio: precioEnviado });
      await esperar();
      expect(ventana()).toBeNull();
      expect(avisos()).toEqual([{ tipo: 'otro', texto: 'Producto actualizado correctamente.' }]);
      expect(navegar).toHaveBeenCalledOnceWith(['/productosListar']);
      expect(precio().value).toBe(precioEnviado === 900 ? '900,00' : '1.200,00');
      navegar.calls.reset();
      TestBed.inject(AvisosService).cerrarTodos();
      pintarCapas();
      fixture.destroy();
    }
  });

  it('conflicto en el nombre: el precio que cambió la otra persona se conserva', async () => {
    editar();
    escribir('producto-concepto', 'Viaje al nacional');
    rechazar(enviar());
    await releer({ concepto: 'Viaje al europeo', precio: 1200 });
    expect(etiquetas()).toEqual(['Concepto']);
    expect(valores()).toEqual(['Viaje al nacional', 'Viaje al europeo']);
    expect(intro()).toBe('Elige qué se guarda.');
    elegir('Concepto', 'mio');
    guardarVentana().click();
    await esperar();
    expect(unReenvio().request.body).toEqual({
      concepto: 'Viaje al nacional',
      precio: 1200,
      vendibleProfesor: true,
      antes: { concepto: 'Viaje al europeo', precio: 1200, vendibleProfesor: true },
    });
  });

  it('conflicto que ya no lo es al releer: reenvía una vez sin preguntar, también con lo de ahora en lo que no toqué', async () => {
    editar();
    escribir('producto-concepto', 'Viaje al nacional');
    rechazar(enviar());
    await releer({ precio: 1200 });
    expect(ventana()).toBeNull();
    const r = unReenvio();
    expect(r.request.body).toEqual({
      concepto: 'Viaje al nacional',
      precio: 1200,
      vendibleProfesor: true,
      antes: { concepto: 'Viaje al campeonato', precio: 1200, vendibleProfesor: true },
    });
    r.flush({ id: 7, concepto: 'Viaje al nacional', precio: 1200, vendibleProfesor: true });
    await esperar();
    expect(avisos()).toEqual([{ tipo: 'otro', texto: 'Producto actualizado correctamente.' }]);
  });

  it('la otra persona escribió lo mismo que yo: guardado, sin otra petición', async () => {
    editar();
    escribir('producto-precio', '900');
    rechazar(enviar());
    await releer({ precio: 900 });
    sinPeticiones();
    expect(ventana()).toBeNull();
    expect(avisos()).toEqual([{ tipo: 'otro', texto: 'Producto actualizado correctamente.' }]);
    expect(navegar).toHaveBeenCalledOnceWith(['/productosListar']);
  });

  it('la marca leída nula es «no»: no cuenta como cambio mío ni pisa la que puso la otra persona', async () => {
    for (const [ahora, enviada] of [[null, null], [true, true]]) {
      editar({ ...PRODUCTO, vendibleProfesor: null });
      escribir('producto-precio', '900');
      const primero = enviar();
      expect(primero.request.body.vendibleProfesor).toBeFalse();
      rechazar(primero);
      await releer({ precio: 1200, vendibleProfesor: ahora });
      expect(etiquetas()).withContext(String(ahora)).toEqual(['Precio']);
      expect(intro()).toBe('Elige qué se guarda.');
      const r = await reenviarLoMio();
      expect(r.request.body).toEqual({
        concepto: 'Viaje al campeonato',
        precio: 900,
        vendibleProfesor: enviada,
        antes: { concepto: 'Viaje al campeonato', precio: 1200, vendibleProfesor: ahora },
      });
      fixture.destroy();
    }
  });

  it('precio nulo y precio con más de 2 decimales: se ven enteros y se envían sin redondear', async () => {
    const casos = [
      { leido: null, ahora: 12.345, textos: ['12,34 €', '12,345 €'] },
      { leido: 1010.5, ahora: null, textos: ['12,34 €', 'Sin precio'] },
    ];
    for (const { leido, ahora, textos } of casos) {
      editar({ ...PRODUCTO, precio: leido });
      escribir('producto-concepto', 'Seguro');
      escribir('producto-precio', '12,34');
      rechazar(enviar());
      await releer({ precio: ahora });
      expect(valores()).toEqual(textos);
      elegir('Precio', 'ahora');
      guardarVentana().click();
      await esperar();
      expect(unReenvio().request.body).toEqual({
        concepto: 'Seguro',
        precio: ahora,
        vendibleProfesor: true,
        antes: { concepto: 'Viaje al campeonato', precio: ahora, vendibleProfesor: true },
      });
      fixture.destroy();
    }
  });

  it('elegir lo de ahora sin nada más que guardar: no envía, la pantalla queda con lo de ahora y sin aviso de éxito', async () => {
    await conVentana();
    elegir('Precio', 'ahora');
    guardarVentana().click();
    await esperar();
    sinPeticiones();
    expect(ventana()).toBeNull();
    expect(avisos()).toEqual([]);
    expect(navegar).not.toHaveBeenCalled();
    expect(precio().value).toBe('1.200,00');
    expect(guardar().getAttribute('aria-busy')).toBeNull();
    // Lo leído también es ya lo de ahora.
    escribir('producto-concepto', 'Viaje al nacional');
    expect(enviar().request.body).toEqual({
      concepto: 'Viaje al nacional',
      precio: 1200,
      vendibleProfesor: true,
      antes: { concepto: 'Viaje al campeonato', precio: 1200, vendibleProfesor: true },
    });
  });

  it('segundo 409 tras elegir: pregunta otra vez con lo nuevo y dice por qué', async () => {
    await conVentana();
    rechazar(await reenviarLoMio());
    await releer({ concepto: 'Viaje al europeo', precio: 1300 });
    expect(intro()).toBe('Ha vuelto a cambiar mientras elegías. Elige qué se guarda.');
    expect(valores()).toEqual(['900,00 €', '1.300,00 €']);
    expect(ventana()!.querySelector('input:checked')).toBeNull();
    expect((await reenviarLoMio()).request.body).toEqual({
      concepto: 'Viaje al europeo',
      precio: 900,
      vendibleProfesor: true,
      antes: { concepto: 'Viaje al europeo', precio: 1300, vendibleProfesor: true },
    });
  });

  it('si no se puede releer (red, 500 o una respuesta sin el producto), «Reintentar» sigue y no dice que ha vuelto a cambiar', async () => {
    editar();
    escribir('producto-precio', '900');
    rechazar(enviar());
    const fallos: ((r: TestRequest) => void)[] = [
      (r) => r.error(new ProgressEvent('error')),
      (r) => r.flush({}, { status: 500, statusText: 'Error' }),
      (r) => r.flush({}),
      (r) => r.flush(null),
    ];
    for (const fallar of fallos) {
      fallar(unaLectura());
      await esperar();
      expect(texto(ventana()!.querySelector('.conflicto__fallo p'))).toContain('No se ha podido ver');
      sinPeticiones();
      botonEn(ventana()!, 'Reintentar').click();
    }
    await releer({ precio: 1200 });
    expect(intro()).toBe('Elige qué se guarda.');
    expect(valores()).toEqual(['900,00 €', '1.200,00 €']);
  });

  it('el reenvío falla (400, 404 sin cuerpo, 500 o red): cierra la ventana, enseña el motivo y conserva lo escrito', async () => {
    const generico = 'No se pudo actualizar el producto.';
    const casos: [string, (r: TestRequest) => void][] = [
      ['El precio no vale.', (r) => r.flush({ mensaje: 'El precio no vale.' }, { status: 400, statusText: 'Bad' })],
      [generico, (r) => r.flush(null, { status: 404, statusText: 'No' })],
      [generico, (r) => r.flush({}, { status: 500, statusText: 'Error' })],
      [generico, (r) => r.error(new ProgressEvent('error'))],
    ];
    for (const [motivo, fallar] of casos) {
      await conVentana();
      fallar(await reenviarLoMio());
      await esperar();
      expect(ventana()).toBeNull();
      expect(avisos()).toEqual([{ tipo: 'error', texto: motivo }]);
      expect(navegar).not.toHaveBeenCalled();
      expect(precio().value).toBe('900,00');
      expect(guardar().getAttribute('aria-busy')).toBeNull();
      // Lo leído sigue siendo lo del principio.
      expect(enviar().request.body.antes.precio).toBe(1010.5);
      TestBed.inject(AvisosService).cerrarTodos();
      pintarCapas();
      fixture.destroy();
    }
  });

  it('el producto ya no existe al releer (404): avisa, sin ventana ni reenvío', async () => {
    editar();
    escribir('producto-precio', '900');
    rechazar(enviar());
    unaLectura().flush(null, { status: 404, statusText: 'No' });
    await esperar();
    sinPeticiones();
    expect(ventana()).toBeNull();
    expect(avisos()).toEqual([{ tipo: 'error', texto: 'No se pudo actualizar el producto.' }]);
    expect(precio().value).toBe('900,00');
  });

  it('doble clic en «Guardar» de la ventana, un solo reenvío; con ella abierta, la pantalla no guarda por su cuenta', async () => {
    await conVentana();
    guardar().click();
    fixture.componentInstance.guardar();
    sinPeticiones();
    elegir('Precio', 'mio');
    guardarVentana().click();
    guardarVentana().click();
    fixture.componentInstance.guardar();
    await esperar();
    unReenvio();
    expect(texto(guardarVentana())).toBe('Guardando…');
  });

  it('el PUT y su reenvío dejan el error a la pantalla (ERROR_HANDLED_LOCALLY): ningún SweetAlert2', async () => {
    editar();
    escribir('producto-precio', '900');
    const primero = enviar();
    expect(primero.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    rechazar(primero);
    await releer({ precio: 1200 });
    expect((await reenviarLoMio()).request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
  });

  /** Edita el 7 en una pantalla que puede pasar al 8 sin destruirse. */
  function editarConParametros(): () => void {
    const params = (paramsVivos = new Subject<{ id: string }>());
    fixture = TestBed.createComponent(ProductoFormularioComponent);
    fixture.detectChanges();
    params.next({ id: '7' });
    unaLectura().flush(PRODUCTO);
    fixture.detectChanges();
    escribir('producto-precio', '900');
    return () => {
      params.next({ id: '8' });
      unaLectura(8).flush({ id: 8, concepto: 'Camiseta', precio: 12, vendibleProfesor: false });
      fixture.detectChanges();
    };
  }

  /** El 8 abierto, sin tocar: ni la ventana ni los datos del 7 lo cambian, y se puede guardar. */
  function comprobarElOcho(): void {
    expect(ventana()).toBeNull();
    expect(navegar).not.toHaveBeenCalled();
    expect([concepto().value, precio().value]).toEqual(['Camiseta', '12,00']);
    guardar().click();
    fixture.detectChanges();
    expect(http.expectOne((r) => r.method === 'PUT').request.body).toEqual({
      concepto: 'Camiseta',
      precio: 12,
      vendibleProfesor: false,
      antes: { concepto: 'Camiseta', precio: 12, vendibleProfesor: false },
    });
  }

  it('otro producto abierto cuando llega el guardado del primero: avisa y no navega', async () => {
    const abrirElOcho = editarConParametros();
    const primero = enviar();
    abrirElOcho();
    primero.flush({ ...PRODUCTO, precio: 900 });
    await esperar();
    expect(avisos()).toEqual([{ tipo: 'otro', texto: 'Producto actualizado correctamente.' }]);
    comprobarElOcho();
  });

  it('otro producto abierto cuando llega el 409: sin relectura ni ventana, pero con el aviso', async () => {
    const abrirElOcho = editarConParametros();
    const primero = enviar();
    abrirElOcho();
    rechazar(primero);
    await esperar();
    sinPeticiones();
    expect(avisos()).toEqual([{ tipo: 'error', texto: CONFLICTO.mensaje }]);
    comprobarElOcho();
  });

  it('otro producto abierto durante la relectura o con la ventana abierta: se cierra y avisa de que no se guardó', async () => {
    for (const conLaVentana of [false, true]) {
      const abrirElOcho = editarConParametros();
      rechazar(enviar());
      if (conLaVentana) {
        await releer({ precio: 1200 });
        expect(ventana()).not.toBeNull();
        abrirElOcho();
      } else {
        const lectura = unaLectura();
        abrirElOcho();
        expect(lectura.cancelled).toBeTrue();
      }
      await esperar();
      expect(avisos()).withContext(String(conLaVentana)).toEqual([{ tipo: 'error', texto: CONFLICTO.mensaje }]);
      comprobarElOcho();
      TestBed.inject(AvisosService).cerrarTodos();
      pintarCapas();
      fixture.destroy();
    }
  });

  it('otro producto abierto durante el reenvío: la respuesta solo avisa, bien o mal', async () => {
    const casos: [string, string, (r: TestRequest) => void][] = [
      ['otro', 'Producto actualizado correctamente.', (r) => r.flush({ ...PRODUCTO, precio: 900 })],
      ['error', CONFLICTO.mensaje, (r) => rechazar(r)],
      ['error', 'No se pudo actualizar el producto.', (r) => r.flush({}, { status: 500, statusText: 'Error' })],
    ];
    for (const [tipo, aviso, responder] of casos) {
      const abrirElOcho = editarConParametros();
      rechazar(enviar());
      await releer({ precio: 1200 });
      const reenvio = await reenviarLoMio();
      abrirElOcho();
      expect(reenvio.cancelled).toBeFalse();
      expect(avisos()).withContext('aún no se sabe').toEqual([]);
      responder(reenvio);
      await esperar();
      expect(avisos()).toEqual([{ tipo, texto: aviso }]);
      comprobarElOcho();
      TestBed.inject(AvisosService).cerrarTodos();
      pintarCapas();
      fixture.destroy();
    }
  });

  it('salir de la pantalla con la ventana abierta la cierra; el aviso sale al llegar, no se borra por el camino', async () => {
    await conVentana();
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: 'otra', children: [] }]);
    let alLlegar: unknown;
    const salida = router.events.subscribe((e) => {
      if (e instanceof ResolveEnd) {
        fixture.destroy();
        pintarCapas();
        alLlegar = avisos();
      }
    });
    await router.navigateByUrl('/otra');
    salida.unsubscribe();
    pintarCapas();
    expect(alLlegar).withContext('durante la navegación').toEqual([]);
    expect(ventana()).toBeNull();
    sinPeticiones();
    expect(avisos()).toEqual([{ tipo: 'error', texto: CONFLICTO.mensaje }]);
  });

  it('salir durante el reenvío no lo cancela: solo avisa del resultado y no navega', async () => {
    await conVentana();
    const r = await reenviarLoMio();
    fixture.destroy();
    expect(r.cancelled).toBeFalse();
    expect(ventana()).toBeNull();
    r.flush({ ...PRODUCTO, precio: 900 });
    await esperar();
    expect(avisos()).toEqual([{ tipo: 'otro', texto: 'Producto actualizado correctamente.' }]);
    expect(navegar).not.toHaveBeenCalled();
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
