package com.taemoi.project.pdf;

import static com.taemoi.project.pdf.ContenidoPdf.conHoy;
import static com.taemoi.project.pdf.ContenidoPdf.lineas;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import com.taemoi.project.acceso.GestionPorSede;
import com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.Grupo;
import com.taemoi.project.entities.Turno;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AsistenciaAlumnoRepository;
import com.taemoi.project.repositories.ClaseAsistenciaRepository;
import com.taemoi.project.repositories.TurnoRepository;
import com.taemoi.project.services.FestivoService;
import com.taemoi.project.services.MarcaEscuelaPruebas;
import com.taemoi.project.services.impl.AlumnoDeporteServiceImpl;
import com.taemoi.project.services.impl.PDFServiceImpl;

/**
 * «Cumple el tiempo» en el listado de asistencia (celda «Apto») y en el informe de alumnos por grado: sale solo en
 * quien lleva en su grado los meses mínimos, sea apto o no. Con «hoy» = {@link ContenidoPdf#HOY} (15/10/2026) y los
 * meses de Taekwondo de Taemoi: NARANJA, menor 4 y adulto 6; ROJO_NEGRO_3_PUM, sin meses.
 */
class PdfCumpleTiempoTest {

	private static final String TEXTO = "Cumple el tiempo";
	private static final LocalDate ADULTO = LocalDate.of(1990, 1, 1);
	private static final LocalDate MENOR = LocalDate.of(2015, 1, 1);

	private final CatalogoTaemoiEnMemoria catalogo = new CatalogoTaemoiEnMemoria();
	private final AlumnoDeporteRepository inscripciones = mock(AlumnoDeporteRepository.class);
	private final TurnoRepository turnos = mock(TurnoRepository.class);
	private final PDFServiceImpl servicio = new PDFServiceImpl();
	private long siguienteId = 1;

	@BeforeEach
	void montar() {
		AlumnoDeporteServiceImpl reglas = new AlumnoDeporteServiceImpl();
		ReflectionTestUtils.setField(reglas, "catalogo", catalogo.catalogo());
		ReflectionTestUtils.setField(reglas, "progresion", catalogo.progresion());
		ReflectionTestUtils.setField(servicio, "alumnoDeporteService", reglas);
		ReflectionTestUtils.setField(servicio, "alumnoDeporteRepository", inscripciones);
		ReflectionTestUtils.setField(servicio, "turnoRepository", turnos);
		ReflectionTestUtils.setField(servicio, "gestionPorSede", mock(GestionPorSede.class));
		ReflectionTestUtils.setField(servicio, "claseAsistenciaRepository", mock(ClaseAsistenciaRepository.class));
		ReflectionTestUtils.setField(servicio, "asistenciaAlumnoRepository", mock(AsistenciaAlumnoRepository.class));
		ReflectionTestUtils.setField(servicio, "festivoService", mock(FestivoService.class));
		ReflectionTestUtils.setField(servicio, "catalogoDisciplinas", catalogo.catalogo());
		ReflectionTestUtils.setField(servicio, "progresionGrados", catalogo.progresion());
		ReflectionTestUtils.setField(servicio, "marcaEscuela", MarcaEscuelaPruebas.soloMoiskimdo());
	}

	// ------------------------------------------------------------------ casos sueltos (un alumno por PDF)

	@Test
	void cumpleSinAptoSale() throws Exception {
		AlumnoDeporte ad = inscripcion(ADULTO, "NARANJA", fecha(2026, 3, 1), false);
		assertEquals(1, enAsistencia(ad));
		assertEquals(1, enInforme(ad));
	}

	@Test
	void aptoQueCumpleElTiempoTambienLoLleva() throws Exception {
		AlumnoDeporte ad = inscripcion(ADULTO, "NARANJA", fecha(2026, 3, 1), true);
		assertEquals(1, enAsistencia(ad));
		assertEquals(1, enInforme(ad));
	}

	@Test
	void aptoSinElTiempoCumplidoNoLlevaNada() throws Exception {
		// Apto puesto antes de tiempo (a mano o por rallas): verde y sin texto.
		AlumnoDeporte ad = inscripcion(ADULTO, "NARANJA", fecha(2026, 8, 1), true);
		assertEquals(0, enAsistencia(ad));
		assertEquals(0, enInforme(ad));
	}

	@Test
	void sinAptoPeroSinElTiempoNoLlevaNada() throws Exception {
		AlumnoDeporte ad = inscripcion(ADULTO, "NARANJA", fecha(2026, 8, 1), false);
		assertEquals(0, enAsistencia(ad));
		assertEquals(0, enInforme(ad));
	}

	@Test
	void gradoSinMesesNoLlevaNada() throws Exception {
		AlumnoDeporte ad = inscripcion(MENOR, "ROJO_NEGRO_3_PUM", fecha(2018, 1, 1), false);
		assertEquals(0, enAsistencia(ad));
		assertEquals(0, enInforme(ad));
	}

	@Test
	void menorYAdultoConMesesDistintosEnNaranja() throws Exception {
		// Desde el 01/06/2026 hay 4 meses y 14 días: al menor (4) le basta; al adulto (6) aún no.
		AlumnoDeporte menor = inscripcion(MENOR, "NARANJA", fecha(2026, 6, 1), false);
		AlumnoDeporte adulto = inscripcion(ADULTO, "NARANJA", fecha(2026, 6, 1), false);
		assertEquals(1, enAsistencia(menor));
		assertEquals(0, enAsistencia(adulto));
		assertEquals(1, enInforme(menor));
		assertEquals(0, enInforme(adulto));
	}

	@Test
	void elDiaQueSeCumpleYaCuenta() throws Exception {
		// 15/04/2026 + 6 meses = 15/10/2026 (hoy): cumple. Un día después de esa fecha, no.
		assertEquals(1, enAsistencia(inscripcion(ADULTO, "NARANJA", fecha(2026, 4, 15), false)));
		assertEquals(0, enAsistencia(inscripcion(ADULTO, "NARANJA", fecha(2026, 4, 16), false)));
	}

	// ------------------------------------------------------------------ varios en el mismo PDF

	@Test
	void unaMezclaMarcaATodosLosQueCumplen() throws Exception {
		AlumnoDeporte apto = inscripcion(ADULTO, "NARANJA", fecha(2026, 3, 1), true);
		AlumnoDeporte cumple = inscripcion(ADULTO, "NARANJA", fecha(2026, 3, 1), false);
		AlumnoDeporte noCumple = inscripcion(ADULTO, "NARANJA", fecha(2026, 8, 1), false);
		AlumnoDeporte cumpleMenor = inscripcion(MENOR, "NARANJA", fecha(2026, 6, 1), false);
		AlumnoDeporte sinMeses = inscripcion(MENOR, "ROJO_NEGRO_3_PUM", fecha(2018, 1, 1), false);
		AlumnoDeporte aptoSinTiempo = inscripcion(ADULTO, "NARANJA", fecha(2026, 8, 1), true);
		List<AlumnoDeporte> todos = List.of(apto, cumple, noCumple, cumpleMenor, sinMeses, aptoSinTiempo);
		// Cumplen: el apto con tiempo, el que cumple sin apto y el menor (4 meses); no: los otros tres.
		assertEquals(3, enAsistencia(todos));
		assertEquals(3, enInforme(todos));
	}

	// ------------------------------------------------------------------ montaje

	private AlumnoDeporte inscripcion(LocalDate nacimiento, String grado, Date fechaGrado, boolean apto) {
		long id = siguienteId++;
		Alumno alumno = new Alumno();
		alumno.setId(id);
		alumno.setNombre("Alumno" + id);
		alumno.setApellidos("Prueba");
		alumno.setNumeroExpediente((int) (100 + id));
		alumno.setActivo(true);
		alumno.setFechaNacimiento(java.sql.Date.valueOf(nacimiento));
		AlumnoDeporte ad = new AlumnoDeporte();
		ad.setAlumno(alumno);
		ad.setDisciplina(catalogo.disciplina("TAEKWONDO"));
		ad.setGrado(catalogo.grado("TAEKWONDO", grado));
		ad.setFechaGrado(fechaGrado);
		ad.setAptoParaExamen(apto);
		ad.setActivo(true);
		return ad;
	}

	private int enAsistencia(AlumnoDeporte ad) throws Exception {
		return enAsistencia(List.of(ad));
	}

	private int enAsistencia(List<AlumnoDeporte> lista) throws Exception {
		return contar(asistencia(lista));
	}

	/** El PDF del listado de asistencia por turnos con esos alumnos en un turno de los lunes. */
	byte[] asistencia(List<AlumnoDeporte> lista) throws Exception {
		Grupo grupo = new Grupo();
		ReflectionTestUtils.setField(grupo, "id", 3L);
		grupo.setNombre("Grupo prueba");
		grupo.setDisciplina(catalogo.disciplina("TAEKWONDO"));
		List<Alumno> alumnos = lista.stream().map(AlumnoDeporte::getAlumno).toList();
		Turno turno = new Turno();
		ReflectionTestUtils.setField(turno, "id", 9L);
		turno.setDiaSemana("Lunes");
		turno.setHoraInicio("17:00");
		turno.setHoraFin("18:00");
		turno.setGrupo(grupo);
		turno.setAlumnos(new ArrayList<>(alumnos));
		grupo.setAlumnos(alumnos);
		when(turnos.findAllById(anyList())).thenReturn(List.of(turno));
		when(inscripciones.findActivosByDeporteIn(anyList())).thenAnswer(inv -> new ArrayList<>(lista));
		return conHoy(() -> servicio.generarListadoAsistenciaPorTurnos(2026, 10, List.of(9L)));
	}

	private int enInforme(AlumnoDeporte ad) throws Exception {
		return enInforme(List.of(ad));
	}

	private int enInforme(List<AlumnoDeporte> lista) throws Exception {
		return contar(informe(lista));
	}

	byte[] informe(List<AlumnoDeporte> lista) throws Exception {
		when(inscripciones.findByGradoNotNullAndDeporteIn(anyList())).thenAnswer(inv -> new ArrayList<>(lista));
		return conHoy(() -> servicio.generarInformeTaekwondoPorGrado(false));
	}

	private static int contar(byte[] pdf) throws Exception {
		return (int) lineas(pdf).stream().filter(l -> l.contains(TEXTO)).count();
	}

	private static Date fecha(int anio, int mes, int dia) {
		return Date.from(LocalDate.of(anio, mes, dia).atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant());
	}
}
