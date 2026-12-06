import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { EndpointsService } from '../../../servicios/endpoints/endpoints.service';
import Swal from 'sweetalert2';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { CatalogoService } from '../../../features/catalogo/catalogo.service';
import { disciplinaDeEtiquetaHorario } from '../../../features/catalogo/legado-taemoi';
import { claveDiaSemana, diasConFinDeSemana } from '../../../utils/dias-semana.util';

interface TimeSlot {
  horaInicio: string;
  horaFin: string;
  display: string;
}

interface TurnoEnCelda {
  turno: any;
  sport: string;
  emoji: string;
  displayName: string;
}

const DIAS_LABORABLES = {
  dias: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'],
  cortos: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'],
};

@Component({
  selector: 'app-horarios',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './horarios.component.html',
  styleUrls: ['./horarios.component.scss'],
})
export class HorariosComponent implements OnInit, OnDestroy {
  usuarioLogueado: boolean = false;
  turnos: any[] = [];
  /** Decisión 380: lunes a viernes siempre; Sábado y Domingo solo si la escuela tiene turnos ese día. */
  diasSemana: string[] = [...DIAS_LABORABLES.dias];
  diasCortos: string[] = [...DIAS_LABORABLES.cortos];
  isLoading: boolean = true;
  selectedTurno: any = null;
  showModal: boolean = false;
  limiteTurno: number = 36;

  // Timetable data
  timeSlots: TimeSlot[] = [];
  timetableGrid: Map<string, Map<string, TurnoEnCelda | null>> = new Map();

  // Mobile: selected day for tab view
  selectedDayIndex: number = 0;
  private readonly subscriptions: Subscription = new Subscription();
  private readonly catalogo = inject(CatalogoService);
  /** Primera disciplina del catálogo público (la página es pública: no hay catálogo autenticado). */
  private primeraDisciplinaPublica = '';

  constructor(
    private readonly endpointsService: EndpointsService,
    private readonly router: Router
  ) {}

  ngOnInit(): void {
    this.cargarLimiteTurno();
    this.obtenerTurnos();
    this.cargarPrimeraDisciplinaPublica();
  }

  private cargarPrimeraDisciplinaPublica(): void {
    const sub = this.catalogo.cargarPublico().subscribe({
      next: (publico) => {
        const disciplinas = [...(publico?.disciplinas ?? [])].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
        this.primeraDisciplinaPublica = disciplinas[0]?.codigo ?? '';
      },
      error: () => undefined,
    });
    this.subscriptions.add(sub);
  }

  cargarLimiteTurno(): void {
    const sub = this.endpointsService.obtenerLimiteTurno().subscribe({
      next: (limite) => {
        this.limiteTurno = limite;
      },
      error: (error) => {
        console.error('Error al cargar el límite de turno, usando valor por defecto:', error);
        this.limiteTurno = 36;
      }
    });
    this.subscriptions.add(sub);
  }

  obtenerTurnos() {
    this.isLoading = true;
    const sub = this.endpointsService.obtenerTurnosDTO().subscribe({
      next: (response) => {
        const turnosNormalizados = Array.isArray(response) ? response : [];
        // Filter out competition classes
        this.turnos = turnosNormalizados.filter((turno: any) => {
          const categoria = this.obtenerCategoria(turno).toLowerCase();
          return !categoria.includes('competici');
        });
        this.buildTimetable();
        this.isLoading = false;
      },
      error: (error) => {
        this.isLoading = false;
        Swal.fire({
          title: 'Error',
          text: 'No hemos podido obtener el horario.',
          icon: 'error',
        });
      },
    });
    this.subscriptions.add(sub);
  }

  buildTimetable(): void {
    // Los turnos ya son los de la escuela activa (los que no son de competición, que no se pintan).
    const dias = diasConFinDeSemana(
      DIAS_LABORABLES,
      { dia: 'Sábado', corto: 'Sáb' },
      { dia: 'Domingo', corto: 'Dom' },
      this.turnos,
    );
    this.diasSemana = dias.dias;
    this.diasCortos = dias.cortos;
    if (this.selectedDayIndex >= this.diasSemana.length) {
      this.selectedDayIndex = 0;
    }

    // Extract unique time slots and sort them
    const timeSlotSet = new Map<string, TimeSlot>();
    const celdasPorFranjaYDia = new Map<string, TurnoEnCelda>();

    this.turnos.forEach(turno => {
      const key = `${turno.horaInicio}-${turno.horaFin}`;
      if (!timeSlotSet.has(key)) {
        timeSlotSet.set(key, {
          horaInicio: turno.horaInicio,
          horaFin: turno.horaFin,
          display: `${turno.horaInicio} - ${turno.horaFin}`
        });
      }

      const dia = turno.diaSemana;
      if (!dia) {
        return;
      }

      const celdaKey = `${key}__${claveDiaSemana(dia)}`;
      if (!celdasPorFranjaYDia.has(celdaKey)) {
        const sport = this.obtenerEtiquetaColor(turno);
        celdasPorFranjaYDia.set(celdaKey, {
          turno: turno,
          sport,
          emoji: this.obtenerEmoticonoCategoria(sport),
          displayName: this.obtenerNombreMostrado(turno)
        });
      }
    });

    // Sort by start time
    this.timeSlots = Array.from(timeSlotSet.values()).sort((a, b) => {
      return a.horaInicio.localeCompare(b.horaInicio);
    });

    // Build the grid: timeSlot -> day -> turno
    this.timetableGrid = new Map();

    this.timeSlots.forEach(slot => {
      const slotKey = `${slot.horaInicio}-${slot.horaFin}`;
      const dayMap = new Map<string, TurnoEnCelda | null>();

      this.diasSemana.forEach(dia => {
        const celdaKey = `${slotKey}__${claveDiaSemana(dia)}`;
        dayMap.set(dia, celdasPorFranjaYDia.get(celdaKey) ?? null);
      });

      this.timetableGrid.set(slotKey, dayMap);
    });
  }

  getTurnoEnCelda(timeSlot: TimeSlot, dia: string): TurnoEnCelda | null {
    const slotKey = `${timeSlot.horaInicio}-${timeSlot.horaFin}`;
    const dayMap = this.timetableGrid.get(slotKey);
    return dayMap?.get(dia) || null;
  }

  // Mobile: get turnos for selected day
  getTurnosForDay(dia: string): TurnoEnCelda[] {
    const result: TurnoEnCelda[] = [];
    this.timeSlots.forEach(slot => {
      const celda = this.getTurnoEnCelda(slot, dia);
      if (celda) {
        result.push(celda);
      }
    });
    return result;
  }

  selectDay(index: number): void {
    this.selectedDayIndex = index;
  }

  obtenerNombreMostrado(turno: any): string {
    const categoriaOriginal = this.obtenerCategoria(turno);
    const categoria = categoriaOriginal.toLowerCase().trim();
    if (categoria.includes('taekwondo') && !this.esCompeticion(categoria)) return 'Taekwondo';
    if (categoria.includes('kickboxing')) return 'Kickboxing';
    if (categoria.includes('pilates')) return 'Pilates';
    if (categoria.includes('defensa personal')) return 'D.P. Femenina';
    if (categoria.includes('acondicion')) return 'Acondicionamiento físico';
    return categoriaOriginal;
  }

  obtenerCategoria(turno: any): string {
    return turno.tipoGrupo || 'Taekwondo';
  }

  obtenerEtiquetaColor(turno: any): string {
    const categoriaOriginal = this.obtenerCategoria(turno);
    const categoria = categoriaOriginal.toLowerCase().trim();
    if (this.esCompeticion(categoria)) return 'competicion';
    if (categoria.includes('taekwondo')) return 'taekwondo';
    if (categoria.includes('kickboxing')) return 'kickboxing';
    if (categoria.includes('pilates')) return 'pilates';
    if (categoria.includes('defensa personal')) return 'defensa';
    if (categoria.includes('acondicion')) return 'acondicionamiento';
    return 'taekwondo';
  }

  private esCompeticion(categoria: string): boolean {
    const normalizado = categoria.toLowerCase().trim();
    return normalizado.includes('competici');
  }

  obtenerEmoticonoCategoria(sport: string): string {
    const sportNormalizado = sport.toLowerCase().trim();
    if (sportNormalizado.includes('pilates')) return '🧘';
    if (sportNormalizado.includes('kickboxing')) return '🥊';
    if (sportNormalizado.includes('competicion')) return '🏆';
    if (sportNormalizado.includes('defensa')) return '🛡️';
    if (sportNormalizado.includes('acondicion')) return '💪';
    return '🥋'; // Taekwondo default
  }

  onTurnoClick(turno: any): void {
    this.selectedTurno = turno;
    this.showModal = true;
  }

  onCeldaClick(celda: TurnoEnCelda | null): void {
    if (celda) {
      this.onTurnoClick(celda.turno);
    }
  }

  closeModal(): void {
    this.showModal = false;
    this.selectedTurno = null;
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  obtenerRangoEdades(turno: any): string {
    const rangoMin = turno?.rangoEdadMin;
    const rangoMax = turno?.rangoEdadMax;
    if (rangoMin != null || rangoMax != null) {
      if (rangoMin != null && rangoMax != null) {
        return `${rangoMin} - ${rangoMax} años`;
      }
      if (rangoMin != null) {
        return `Desde ${rangoMin} años`;
      }
      return `Hasta ${rangoMax} años`;
    }

    // La página es pública: /api/turnos/dto no envía los alumnos, solo su rango de edad ya calculado en el
    // servidor (alumnos activos del deporte del grupo, años cumplidos con la fecha de Madrid; null si no hay).
    const minEdad = turno?.edadMinAlumnos;
    const maxEdad = turno?.edadMaxAlumnos;
    if (minEdad == null || maxEdad == null) {
      return 'Sin alumnos';
    }

    if (minEdad === maxEdad) {
      return `${minEdad} años`;
    }

    return `${minEdad} - ${maxEdad} años`;
  }

  obtenerNumeroAlumnos(turno: any): number {
    return turno.ocupacionEfectiva ?? 0;
  }

  /** El aforo del turno (el de su sede o el límite común); si no llega, el límite común. */
  aforoDe(turno: any): number {
    return turno.aforoEfectivo ?? this.limiteTurno;
  }

  quedanPocasPlazas(turno: any): boolean {
    const numAlumnos = this.obtenerNumeroAlumnos(turno);
    const aforo = this.aforoDe(turno);
    const UMBRAL_POCAS_PLAZAS = Math.ceil(aforo * 0.8);
    return numAlumnos >= UMBRAL_POCAS_PLAZAS && numAlumnos < aforo;
  }

  estaLleno(turno: any): boolean {
    return turno.completo === true;
  }

  navegarAPreinscripcion(turno: any): void {
    const deporte = this.obtenerDeporteQuery(turno);
    this.closeModal();
    this.router.navigate(['/preinscripcion'], { queryParams: { deporte, turnoId: turno.id } });
  }

  obtenerTextoBoton(turno: any): string {
    if (this.estaLleno(turno)) {
      return 'Apúntate a la lista de espera';
    }
    return 'Inscríbete ahora';
  }

  private obtenerDeporteQuery(turno: any): string {
    return (
      disciplinaDeEtiquetaHorario(this.obtenerEtiquetaColor(turno)) ??
      (this.catalogo.primeraDisciplinaActiva() || this.primeraDisciplinaPublica)
    );
  }

  getAvailabilityClass(turno: any): string {
    if (this.estaLleno(turno)) return 'full';
    if (this.quedanPocasPlazas(turno)) return 'warning';
    return 'available';
  }
}
