import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import Swal from 'sweetalert2';

import { AuthenticationService } from './authentication.service';
import { errorInterceptor } from '../../core/interceptors/error.interceptor';
import { environment } from '../../../environments/environment';

const API = `${environment.apiUrl}/auth`;

describe('AuthenticationService: comprobación de la sesión al arrancar (auth-status)', () => {
  let auth: AuthenticationService;
  let http: HttpTestingController;
  let swal: jasmine.Spy;
  let estados: boolean[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    swal = spyOn(Swal, 'fire').and.resolveTo({} as never);
    auth = TestBed.inject(AuthenticationService);
    http = TestBed.inject(HttpTestingController);
    estados = [];
    auth.usuarioLogueadoCambio.subscribe((estado) => estados.push(estado));
  });

  afterEach(() => http.verify());

  for (const status of [400, 401, 403, 404, 429, 500, 502, 503, 504]) {
    it(`con ${status}: sin sesión, sin aviso y sin reintentos`, () => {
      http.expectOne(`${API}/auth-status`).flush('<html><h1>Error</h1></html>', { status, statusText: 'Error' });

      expect(swal).not.toHaveBeenCalled();
      expect(estados).toEqual([false, false]);
      expect(auth.comprobarLogueado()).toBeFalse();
      expect(auth.rolesEstanCargados()).toBeFalse();
    });
  }

  it('sin red: sin sesión y sin aviso', () => {
    http.expectOne(`${API}/auth-status`).error(new ProgressEvent('error'));

    expect(swal).not.toHaveBeenCalled();
    expect(estados).toEqual([false, false]);
  });

  it('con sesión: la confirma y pide usuario y roles, como siempre', () => {
    http.expectOne(`${API}/auth-status`).flush(true);
    http.expectOne(`${API}/user`).flush({ email: 'ana@example.com' });
    http.expectOne(`${API}/roles`).flush(['ROLE_USER']);

    expect(estados).toEqual([false, true]);
    expect(auth.getRolesActuales()).toEqual(['ROLE_USER']);
  });
});
