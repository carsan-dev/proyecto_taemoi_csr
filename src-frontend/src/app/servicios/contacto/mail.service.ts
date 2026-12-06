import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../core/http-context';

@Injectable({
  providedIn: 'root'
})
export class MailService {
  private readonly apiUrl = environment.apiUrl + '/mail/enviar';

  constructor(private readonly http: HttpClient) { }

  /** Con `errorEnPagina`, el fallo lo pinta quien llama (sin el diálogo global del interceptor). */
  enviarMail(emailData: any, errorEnPagina = false) {
    const context = errorEnPagina ? new HttpContext().set(ERROR_HANDLED_LOCALLY, true) : undefined;
    return this.http.post(this.apiUrl, emailData, { context });
  }
}
