import { Component, Input, OnChanges, OnDestroy, OnInit, SimpleChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, map, tap } from 'rxjs';
import type { SaludAlumno } from '../../../interfaces/profesor';
import { ORDEN_DISCAPACIDAD, TIPOS_DISCAPACIDAD, TipoDiscapacidad } from '../../../interfaces/tipo-discapacidad';
import { AvisosService } from '../../avisos/avisos.service';
import { BloqueErrorComponent } from '../../carga/bloque-error.component';
import { alLlegar } from '../../conflicto/al-llegar';
import { esConflictoDeEdicion } from '../../conflicto/comparar-edicion';
import { ConflictoEdicionService, DesenlaceConflicto } from '../../conflicto/conflicto-edicion.service';
import { mensajeDelServidor } from '../../mis-grupos/profesor-textos';
import { SelectorDiscapacidadComponent } from '../../salud/selector-discapacidad.component';
import { GuardarSalud, SaludAlumnoService } from '../../salud/salud-alumno.service';
import type { FichaAlumnoComponent } from '../ficha-alumno.component';
import { DATOS_SALUD } from './salud-conflicto';

type FormularioSalud = Omit<GuardarSalud, 'descripcion' | 'impideDetalle' | 'alergias' | 'discapacidadOtra' | 'origen'> & {
  descripcion: string; impideDetalle: string; alergias: string; discapacidadOtra: string;
};

@Component({
  selector: 'pn-ficha-salud',
  standalone: true,
  imports: [FormsModule, BloqueErrorComponent, SelectorDiscapacidadComponent],
  templateUrl: './ficha-salud.component.html',
  styleUrls: ['./ficha-salud.component.scss'],
})
export class FichaSaludComponent implements OnInit, OnChanges, OnDestroy {
  @Input({ required: true }) ficha!: FichaAlumnoComponent;
  @Input({ required: true }) alumnoId = 0;
  @Input() anonimizado = false;
  @Input() soloLectura = false;
  private readonly api = inject(SaludAlumnoService);
  private readonly avisos = inject(AvisosService);
  private readonly conflictos = inject(ConflictoEdicionService);
  private readonly router = inject(Router);
  private peticion: Subscription | null = null;
  /** El 409 a medio resolver. Aparte de `peticion`, que es la del primer envío. */
  private conflicto: Subscription | null = null;
  private revision = 0;
  saludAbierta = false;
  cargando = false;
  guardando = false;
  editando = false;
  error: string | null = null;
  intentado = false;
  salud: SaludAlumno | null = null;
  formulario: FormularioSalud | null = null;
  readonly etiquetas = TIPOS_DISCAPACIDAD;
  readonly preguntas = [
    { campo: 'tieneDiscapacidad', texto: '¿Tiene discapacidad?' },
    { campo: 'lesionEnfermedad', texto: 'Lesión o enfermedad' },
    { campo: 'impideActividad', texto: '¿Le impide alguna actividad?' },
  ] as const;

  ngOnInit(): void { this.ficha.bloqueSalud = this; }
  ngOnChanges(cambios: SimpleChanges): void {
    if (cambios['alumnoId'] || (cambios['anonimizado'] && this.anonimizado)) this.descartarSalud();
  }
  ngOnDestroy(): void {
    this.descartarSalud();
    if (this.ficha.bloqueSalud === this) this.ficha.bloqueSalud = null;
  }
  /** Hay un 409 a medio resolver: releyendo, con la ventana abierta o reenviando. */
  get resolviendoConflicto(): boolean { return !!this.conflicto; }
  get tiposLectura(): TipoDiscapacidad[] {
    return ORDEN_DISCAPACIDAD.filter(t => this.salud?.discapacidadTipos.includes(t));
  }
  get sinDatos(): boolean { return !!this.salud && !this.salud.registrado && !this.salud.tieneDiscapacidad; }
  get otraVacia(): boolean {
    const f = this.formulario;
    return !!f && f.tieneDiscapacidad === true && f.discapacidadTipos.includes('OTRA') && !f.discapacidadOtra?.trim();
  }
  respuesta(valor: boolean | null): string { return valor === null ? 'Sin indicar' : valor ? 'Sí' : 'No'; }

  conmutarSalud(): void {
    if (this.anonimizado || this.guardando || this.editando) return;
    if (this.saludAbierta) { this.descartarSalud(); return; }
    this.saludAbierta = true;
    this.pedirSalud();
  }
  pedirSalud(): void {
    if (!this.saludAbierta || this.anonimizado || !this.alumnoId) return;
    this.peticion?.unsubscribe();
    const revision = ++this.revision;
    const id = this.alumnoId;
    this.cargando = true;
    this.error = null;
    this.salud = null;
    this.peticion = this.api.obtener(id).subscribe({
      next: salud => {
        if (!this.vigente(id, revision) || salud.alumnoId !== id) return;
        this.salud = salud;
        this.cargando = false;
      },
      error: e => {
        if (!this.vigente(id, revision)) return;
        this.cargando = false;
        this.error = mensajeDelServidor(e, 'No se han podido leer los datos de salud.');
      },
    });
  }
  descartarSalud(): void {
    ++this.revision;
    this.peticion?.unsubscribe();
    this.peticion = null;
    this.conflicto?.unsubscribe();
    this.conflicto = null;
    this.saludAbierta = false;
    this.cargando = this.guardando = this.editando = this.intentado = false;
    this.salud = null;
    this.formulario = null;
    this.error = null;
  }
  editar(): void {
    if (!this.salud || this.soloLectura || this.anonimizado) return;
    this.formulario = this.formularioDe(this.salud);
    this.editando = true;
    this.intentado = false;
    this.error = null;
  }
  private formularioDe(s: SaludAlumno): FormularioSalud {
    return {
      tieneDiscapacidad: s.tieneDiscapacidad, discapacidadTipos: [...s.discapacidadTipos], discapacidadOtra: s.discapacidadOtra ?? '',
      lesionEnfermedad: s.lesionEnfermedad, descripcion: s.descripcion ?? '',
      impideActividad: s.impideActividad, impideDetalle: s.impideDetalle ?? '', alergias: s.alergias ?? '',
    };
  }
  descartarEdicion(): void {
    if (this.guardando) return;
    this.formulario = null;
    this.editando = this.intentado = false;
    this.error = null;
  }
  private texto(v: string | null | undefined): string | null { return v?.trim() || null; }
  /**
   * Texto ligado a una respuesta. Las fichas importadas de papel pueden traer texto sin un «Sí»: el bloque no lo enseña,
   * así que guardar otra cosa no debe borrarlo. Solo se borra al pasar de «Sí» a otra respuesta.
   */
  private textoLigado(respuesta: boolean | null, leida: boolean | null, escrito: string, leido: string | null): string | null {
    if (respuesta === true) return this.texto(escrito);
    return leida === true ? null : leido;
  }
  get cambios(): number {
    const f = this.formulario, s = this.salud;
    if (!this.editando || !f || !s) return 0;
    const iguales = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const tipos = (t: TipoDiscapacidad[]) => ORDEN_DISCAPACIDAD.filter(v => t.includes(v));
    return Number(f.tieneDiscapacidad !== s.tieneDiscapacidad)
      + Number(!iguales([tipos(f.discapacidadTipos), this.texto(f.discapacidadOtra)], [tipos(s.discapacidadTipos), this.texto(s.discapacidadOtra)]))
      + Number(!iguales([f.lesionEnfermedad, this.texto(f.descripcion)], [s.lesionEnfermedad, this.texto(s.descripcion)]))
      + Number(!iguales([f.impideActividad, this.texto(f.impideDetalle)], [s.impideActividad, this.texto(s.impideDetalle)]))
      + Number(this.texto(f.alergias) !== this.texto(s.alergias));
  }
  /** Lo nuevo y lo leído (`antes`) salen de aquí: así recortar textos u ordenar tipos no parece un cambio. */
  private cuerpoSalud(f: FormularioSalud, s: SaludAlumno): GuardarSalud {
    return {
      tieneDiscapacidad: f.tieneDiscapacidad,
      discapacidadTipos: f.tieneDiscapacidad === true ? ORDEN_DISCAPACIDAD.filter(t => f.discapacidadTipos.includes(t)) : [],
      discapacidadOtra: f.tieneDiscapacidad === true && f.discapacidadTipos.length > 0 ? this.texto(f.discapacidadOtra) : null,
      lesionEnfermedad: f.lesionEnfermedad,
      descripcion: this.textoLigado(f.lesionEnfermedad, s.lesionEnfermedad, f.descripcion, s.descripcion),
      impideActividad: f.impideActividad,
      impideDetalle: this.textoLigado(f.impideActividad, s.impideActividad, f.impideDetalle, s.impideDetalle),
      alergias: this.texto(f.alergias),
    };
  }
  guardar(): void {
    const f = this.formulario, s = this.salud;
    if (!f || !s || this.guardando || this.conflicto || this.soloLectura || this.anonimizado || !this.cambios) return;
    this.intentado = true;
    if (this.otraVacia) return;
    const mio = this.cuerpoSalud(f, s), leido = this.cuerpoSalud(this.formularioDe(s), s);
    const id = this.alumnoId, revision = ++this.revision;
    this.guardando = true;
    this.error = null;
    this.peticion = this.api.guardar(id, { ...mio, antes: leido }).subscribe({
      next: salud => {
        if (!this.vigente(id, revision) || salud.alumnoId !== id) return;
        this.quedar(salud);
        this.avisarGuardado();
      },
      error: e => {
        if (!this.vigente(id, revision)) return;
        // Una sola ventana en toda la ficha: con otra en marcha (sus datos, observaciones), solo se avisa.
        if (esConflictoDeEdicion(e) && !this.ficha.resolviendoConflicto) this.resolverConflicto(id, revision, leido, mio, e);
        else this.alFallar(e);
      },
    });
  }
  /**
   * Otra persona cambió lo mismo: relee, pregunta solo por lo que chocó y reenvía. Cada lectura deja un registro de acceso
   * a los datos de salud: hay una por relectura y ninguna más. Al ocultar, anonimizar o cambiar de alumno se cierra la
   * ventana y no se pinta nada: solo se avisa del resultado, sin valores.
   */
  private resolverConflicto(id: number, revision: number, leido: GuardarSalud, mio: GuardarSalud, error: unknown): void {
    // La última relectura entera: lo que lleva la ventana no trae `registrado` ni `alumnoId`.
    let ultima: SaludAlumno | null = null;
    // El rechazo del que aún hay que avisar si se sale sin acabar; nulo mientras hay un reenvío en camino.
    let sinGuardar: unknown = error;
    let acabado = false;
    const seguimiento = this.conflictos.resolver<GuardarSalud, SaludAlumno>({
      error, leido, mio, datos: DATOS_SALUD, volver: 'Volver a la ficha',
      leer: () => this.api.obtener(id).pipe(map(salud => {
        ultima = this.deAlumno(salud, id);
        return this.cuerpoSalud(this.formularioDe(ultima), ultima);
      })),
      enviar: (valores, antes) => {
        sinGuardar = null;
        // Los `valores` ya son el cuerpo: otra vez por `cuerpoSalud` se borrarían textos de las fichas de papel.
        return this.api.guardar(id, { ...valores, antes }).pipe(
          map(salud => this.deAlumno(salud, id)),
          tap({
            next: () => { if (!this.vigente(id, revision)) this.alSalir(() => this.avisarGuardado()); },
            error: e => {
              sinGuardar = e;
              if (!this.vigente(id, revision)) this.alSalir(() => this.avisos.error(this.motivo(e)));
            },
          })
        );
      },
      alOcupar: ocupado => { if (this.vigente(id, revision)) this.guardando = ocupado; },
    }).subscribe(desenlace => {
      acabado = true;
      this.conflicto = null;
      if (this.vigente(id, revision)) this.acabarConflicto(desenlace, ultima);
    });
    if (acabado) return;
    this.conflicto = seguimiento;
    seguimiento.add(() => {
      ultima = null;
      if (!acabado && sinGuardar !== null) this.alSalir(() => this.avisos.error(this.motivo(sinGuardar)));
    });
  }
  private acabarConflicto(desenlace: DesenlaceConflicto<GuardarSalud, SaludAlumno>, ultima: SaludAlumno | null): void {
    switch (desenlace.tipo) {
      case 'guardado':
        this.quedar(desenlace.envio?.respuesta ?? ultima!);
        this.avisarGuardado();
        break;
      case 'sinCambios':
        this.quedar(ultima!);
        break;
      case 'cerrado':
        // Lo escrito y lo leído siguen igual, así que guardar otra vez vuelve a preguntar.
        this.guardando = false;
        break;
      case 'error':
        this.alFallar(desenlace.error);
    }
  }
  /** Nunca los datos de otro alumno, ni una respuesta vacía, que parecería que alguien lo ha borrado todo. */
  private deAlumno(salud: SaludAlumno, id: number): SaludAlumno {
    if (salud?.alumnoId !== id) throw new Error('La respuesta no trae los datos de este alumno.');
    return salud;
  }
  /** Lo que hay en la API pasa a la pantalla y se cierra la edición. */
  private quedar(salud: SaludAlumno): void {
    this.salud = salud;
    this.guardando = false;
    this.descartarEdicion();
  }
  private avisarGuardado(): void { this.avisos.exito('Datos de salud guardados.'); }
  private motivo(e: unknown): string { return mensajeDelServidor(e, 'No se han podido guardar los datos de salud.'); }
  private alFallar(e: unknown): void {
    this.guardando = false;
    this.error = this.motivo(e);
    this.avisos.error(this.error);
  }
  /**
   * Los avisos de error se quitan al cambiar de pantalla. «Salir sin guardar» descarta antes de empezar a navegar, así que
   * primero se deja que empiece y después se espera a que llegue.
   */
  private alSalir(accion: () => void): void { setTimeout(() => alLlegar(this.router, accion)); }
  private vigente(id: number, revision: number): boolean {
    return this.revision === revision && this.alumnoId === id && this.saludAbierta && !this.anonimizado;
  }
}
