package com.taemoi.project.servicios;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
//import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.WeekFields;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

import com.taemoi.project.services.FichaBloqueadaDePrueba;
import com.taemoi.project.dtos.AlumnoDTO;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.dtos.response.AlumnoConGruposDTO;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.legado.Deporte;
import com.taemoi.project.entities.Categoria;
import com.taemoi.project.entities.Grado;
import com.taemoi.project.legado.TipoGrado;
import com.taemoi.project.legado.TipoTarifa;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AlumnoRetoDiarioLogRepository;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.CategoriaRepository;
import com.taemoi.project.repositories.GradoRepository;
import com.taemoi.project.services.impl.AlumnoServiceImpl;
import com.taemoi.project.utils.FechaUtils;

@ExtendWith(MockitoExtension.class)
public class AlumnoServiceImplTest {

	private static final ZoneId RETO_DIARIO_ZONE_ID = ZoneId.of("Europe/Madrid");

	@Mock
	private AlumnoRepository alumnoRepository;

	@Mock
	private CategoriaRepository categoriaRepository;

	@Mock
	private GradoRepository gradoRepository;

	@Mock
	private AlumnoDeporteRepository alumnoDeporteRepository;

	@Mock
	private AlumnoRetoDiarioLogRepository alumnoRetoDiarioLogRepository;

	/** Tarifas de Taemoi (V24) en memoria: desde V27 la cuantía sale de la tabla tarifa. */
	@org.mockito.Spy
	private com.taemoi.project.services.TarifasService tarifasService =
			new com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria().tarifas();

	@Mock
	private com.taemoi.project.services.ProgresionGradosService progresionGrados;

	@Mock
	private com.taemoi.project.services.CatalogoDisciplinasService catalogoDisciplinas;

	@Mock
	private com.taemoi.project.services.ContadorService contadorService;

	@Mock
	private com.taemoi.project.services.CatalogoCategoriasService catalogoCategorias;

	/** Taemoi: comportamiento heredado (V28). */
	@Mock
	private com.taemoi.project.services.ComportamientoLegadoService comportamientoLegado;

	/** Entrega 6-4: sin tarifas por sede, la cuantía de la inscripción tal cual (identidad). */
	@Mock
	private com.taemoi.project.services.TarifaSedeService tarifaSede;

	@InjectMocks
	private AlumnoServiceImpl alumnoService;

	@org.junit.jupiter.api.BeforeEach
	void taemoi() {
		org.mockito.Mockito.lenient().when(comportamientoLegado.activo()).thenReturn(true);
		org.mockito.Mockito.lenient().when(tarifaSede.preparar())
				.thenReturn(com.taemoi.project.services.ResolutorCuantiaMensualidad.identidad());
	}

	@Test
	public void testObtenerTodosLosAlumnos() {
		Pageable pageable = Pageable.unpaged();
		when(alumnoRepository.findAll(pageable)).thenReturn(Page.empty());

		Page<Alumno> result = alumnoService.obtenerTodosLosAlumnos(pageable);

		assertNotNull(result);
		assertEquals(0, result.getTotalElements());
	}

	@Test
	public void testObtenerAlumnoPorId() {
		when(alumnoRepository.findById(1L)).thenReturn(Optional.of(new Alumno()));

		Optional<Alumno> result = alumnoService.obtenerAlumnoPorId(1L);

		assertTrue(result.isPresent());
	}

	@Test
	public void testObtenerAlumnoDTOPorId() {
		when(alumnoRepository.findById(1L)).thenReturn(Optional.empty());

		Optional<AlumnoDTO> result = alumnoService.obtenerAlumnoPorIdDTO(1L);

		assertFalse(result.isPresent());
	}

	/** Pieza 8b-3n (decisión 299): la ficha dice si el alumno se eliminó anonimizando. */
	@Test
	public void obtenerAlumnoPorIdDTO_alumnoEliminado_soloSiEstaAnonimizado() {
		Alumno vigente = new Alumno();
		vigente.setId(1L);
		Alumno anonimizado = new Alumno();
		anonimizado.setId(2L);
		anonimizado.setAnonimizadoEn(java.time.LocalDateTime.of(2026, 10, 24, 10, 0));
		when(alumnoRepository.findById(1L)).thenReturn(Optional.of(vigente));
		when(alumnoRepository.findById(2L)).thenReturn(Optional.of(anonimizado));

		assertEquals(Boolean.FALSE, alumnoService.obtenerAlumnoPorIdDTO(1L).orElseThrow().getAlumnoEliminado());
		assertEquals(Boolean.TRUE, alumnoService.obtenerAlumnoPorIdDTO(2L).orElseThrow().getAlumnoEliminado());
	}

	/*
	 * @Test public void testActualizarAlumno() { Alumno alumnoExistente = new
	 * Alumno();
	 * when(alumnoRepository.findById(1L)).thenReturn(Optional.of(alumnoExistente));
	 * when(alumnoRepository.save(any(Alumno.class))).thenAnswer(invocation ->
	 * invocation.getArgument(0));
	 * 
	 * AlumnoDTO alumnoDTO = new AlumnoDTO(); Date fechaNacimiento = new Date();
	 * Imagen imagen = new Imagen("nombre", "tipo", new byte[0]);
	 * 
	 * Alumno result = alumnoService.actualizarAlumno(1L, alumnoDTO,
	 * fechaNacimiento, imagen);
	 * 
	 * verify(alumnoRepository).findById(1L);
	 * verify(alumnoRepository).save(any(Alumno.class));
	 * 
	 * assertNotNull(result); }
	 */

	/*
	 * @SuppressWarnings("null")
	 * 
	 * @Test public void testEliminarAlumno() {
	 * when(alumnoRepository.findById(1L)).thenReturn(Optional.of(new Alumno()));
	 * doNothing().when(alumnoRepository).delete(any(Alumno.class));
	 * 
	 * boolean result = alumnoService.eliminarAlumno(1L);
	 * 
	 * assertTrue(result); }
	 */
	@Test
	public void testAsignarCuantiaTarifa() {
		double result = alumnoService.asignarCuantiaTarifa(TipoTarifa.ADULTO.name());

		assertEquals(30.0, result, 0.0);
	}

	@Test
	public void testAsignarCategoriaSegunEdad() {
		// V28: la categoría por edad sale del catálogo de categorías de la disciplina (taekwondo por defecto).
		when(catalogoCategorias.categoriaPorEdad("TAEKWONDO", 10)).thenReturn(java.util.Optional.of(new Categoria()));

		Categoria result = alumnoService.asignarCategoriaSegunEdad(10);

		assertNotNull(result);
	}

	@Test
	public void testAsignarGradoSegunEdad() {
		when(progresionGrados.tieneProgresion("TAEKWONDO")).thenReturn(true);
		when(progresionGrados.listarGradosAplicables(eq("TAEKWONDO"), anyBoolean())).thenReturn(List.of(new Grado()));

		AlumnoDTO alumnoDTO = new AlumnoDTO();
		alumnoDTO.setFechaNacimiento(new Date());

		Grado result = alumnoService.asignarGradoSegunEdad(alumnoDTO);

		assertNotNull(result);
	}

	@Test
	public void testCalcularEdad() {
		int result = FechaUtils.calcularEdad(new Date());

		assertTrue(result >= 0);
	}

	@Test
	public void testFechaNacimientoValida() {
		Calendar cal = Calendar.getInstance();
		cal.add(Calendar.YEAR, -20);
		Date fechaNacimientoValida = cal.getTime();

		boolean result = alumnoService.fechaNacimientoValida(fechaNacimientoValida);

		assertTrue(result);
	}

	@Test
	public void testDatosAlumnoValidos() {
		AlumnoDTO alumnoDTO = new AlumnoDTO();
		alumnoDTO.setNombre("Juan");
		alumnoDTO.setApellidos("Perez");
		alumnoDTO.setFechaNacimiento(new Date());
		alumnoDTO.setNumeroExpediente(12345);
		alumnoDTO.setNif("12345678A");
		alumnoDTO.setDireccion("Calle Principal");
		alumnoDTO.setEmail("juan@example.com");
		alumnoDTO.setTelefono("123456789");
		alumnoDTO.setTipoTarifa(TipoTarifa.ADULTO.name());
		alumnoDTO.setFechaAlta(new Date());

		boolean result = alumnoService.datosAlumnoValidos(alumnoDTO);

		assertTrue(result);
	}

	@Test
	public void testCompletarRetoDiario_CreaLogCuandoNoExiste() {
		Alumno alumno = new Alumno();
		alumno.setId(1L);
		alumno.setActivo(true);
		alumno.setRachaRetoDiario(2);
		alumno.setFechaRetoDiarioCompletado(java.sql.Date.valueOf(LocalDate.now(RETO_DIARIO_ZONE_ID).minusDays(1)));

		FichaBloqueadaDePrueba.es(alumnoRepository, 1L, alumno);
		when(alumnoRepository.save(any(Alumno.class))).thenAnswer(invocation -> invocation.getArgument(0));
		when(alumnoRetoDiarioLogRepository.existsByAlumnoIdAndFechaCompletado(any(Long.class), any(LocalDate.class)))
				.thenReturn(false);

		alumnoService.completarRetoDiario(1L);

		verify(alumnoRetoDiarioLogRepository, times(1)).save(any());
	}

	@Test
	public void testCompletarRetoDiario_NoDuplicaLogMismoDia() {
		Alumno alumno = new Alumno();
		alumno.setId(1L);
		alumno.setActivo(true);
		alumno.setRachaRetoDiario(3);
		alumno.setFechaRetoDiarioCompletado(java.sql.Date.valueOf(LocalDate.now(RETO_DIARIO_ZONE_ID)));

		FichaBloqueadaDePrueba.es(alumnoRepository, 1L, alumno);
		when(alumnoRepository.save(any(Alumno.class))).thenAnswer(invocation -> invocation.getArgument(0));
		when(alumnoRetoDiarioLogRepository.existsByAlumnoIdAndFechaCompletado(any(Long.class), any(LocalDate.class)))
				.thenReturn(true);

		alumnoService.completarRetoDiario(1L);

		verify(alumnoRetoDiarioLogRepository, never()).save(any());
	}

	@Test
	public void testObtenerRankingSemanalRetoDiario_RetornaRankingYMiPosicion() {
		Alumno alumnoActual = new Alumno();
		alumnoActual.setId(1L);
		alumnoActual.setNombre("aLUmNo");
		alumnoActual.setApellidos("aCTUAL gArcia");
		alumnoActual.setActivo(true);

		Alumno alumnoRival = new Alumno();
		alumnoRival.setId(2L);
		alumnoRival.setNombre("riVAL");
		alumnoRival.setApellidos("uNO perez");
		alumnoRival.setActivo(true);

		AlumnoDeporte deporteActual = new AlumnoDeporte();
		deporteActual.setAlumno(alumnoActual);
		deporteActual.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		deporteActual.setActivo(true);

		AlumnoDeporte deporteRival = new AlumnoDeporte();
		deporteRival.setAlumno(alumnoRival);
		deporteRival.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		deporteRival.setActivo(true);

		when(alumnoRepository.findById(1L)).thenReturn(Optional.of(alumnoActual));
		when(alumnoDeporteRepository.existsByAlumnoIdAndDeporteAndActivoTrue(1L, Deporte.TAEKWONDO.name())).thenReturn(true);
		when(alumnoRetoDiarioLogRepository.existsByAnioIsoAndSemanaIso(any(Integer.class), any(Integer.class)))
				.thenReturn(true);
		when(alumnoDeporteRepository.findActivosConAlumnoActivoByDeporte(Deporte.TAEKWONDO.name()))
				.thenReturn(List.of(deporteActual, deporteRival));

		LocalDate hoy = LocalDate.now(RETO_DIARIO_ZONE_ID);
		WeekFields weekFields = WeekFields.ISO;
		int anioIso = hoy.get(weekFields.weekBasedYear());
		int semanaIso = hoy.get(weekFields.weekOfWeekBasedYear());

		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection scoreActual =
				new AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection() {
					@Override
					public Long getAlumnoId() {
						return 1L;
					}

					@Override
					public Long getDiasCompletados() {
						return 3L;
					}

					@Override
					public LocalDate getUltimaFechaCompletado() {
						return hoy.minusDays(1);
					}

					@Override
					public Long getUltimaMarcaCompletadoId() {
						return 11L;
					}
				};

		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection scoreRival =
				new AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection() {
					@Override
					public Long getAlumnoId() {
						return 2L;
					}

					@Override
					public Long getDiasCompletados() {
						return 5L;
					}

					@Override
					public LocalDate getUltimaFechaCompletado() {
						return hoy;
					}

					@Override
					public Long getUltimaMarcaCompletadoId() {
						return 22L;
					}
				};

		when(alumnoRetoDiarioLogRepository.obtenerPuntuacionesSemana(any(Integer.class), any(Integer.class), any(List.class)))
				.thenReturn(List.of(scoreActual, scoreRival));

		var ranking = alumnoService.obtenerRankingSemanalRetoDiario(1L, Deporte.TAEKWONDO.name(), 10);

		assertNotNull(ranking);
		assertEquals("TAEKWONDO", ranking.getDeporte());
		assertEquals(Integer.valueOf(anioIso), ranking.getAnioIso());
		assertEquals(Integer.valueOf(semanaIso), ranking.getSemanaIso());
		assertEquals(Integer.valueOf(2), ranking.getTotalParticipantes());
		assertNotNull(ranking.getMiPosicion());
		assertEquals(Integer.valueOf(2), ranking.getMiPosicion().getPosicion());
		assertEquals(Integer.valueOf(3), ranking.getMiPosicion().getDiasCompletados());
		assertEquals(Integer.valueOf(3), ranking.getMiPosicion().getDiasParaSuperarSiguiente());
		assertEquals("Alumno Actual", ranking.getMiPosicion().getAlias());
		assertEquals("Rival Uno", ranking.getTop().get(0).getAlias());
	}

	@Test
	public void testObtenerRankingSemanalRetoDiario_DesambiguarAliasConInicialSegundoApellido() {
		Alumno alumnoActual = new Alumno();
		alumnoActual.setId(1L);
		alumnoActual.setNombre("CARLOS");
		alumnoActual.setApellidos("sAnchez rUIz");
		alumnoActual.setActivo(true);

		Alumno alumnoRival = new Alumno();
		alumnoRival.setId(2L);
		alumnoRival.setNombre("carlos");
		alumnoRival.setApellidos("sanchez moreno");
		alumnoRival.setActivo(true);

		AlumnoDeporte deporteActual = new AlumnoDeporte();
		deporteActual.setAlumno(alumnoActual);
		deporteActual.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.KICKBOXING.name()));
		deporteActual.setActivo(true);

		AlumnoDeporte deporteRival = new AlumnoDeporte();
		deporteRival.setAlumno(alumnoRival);
		deporteRival.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.KICKBOXING.name()));
		deporteRival.setActivo(true);

		when(alumnoRepository.findById(1L)).thenReturn(Optional.of(alumnoActual));
		when(alumnoDeporteRepository.existsByAlumnoIdAndDeporteAndActivoTrue(1L, Deporte.KICKBOXING.name())).thenReturn(true);
		when(alumnoRetoDiarioLogRepository.existsByAnioIsoAndSemanaIso(any(Integer.class), any(Integer.class)))
				.thenReturn(true);
		when(alumnoDeporteRepository.findActivosConAlumnoActivoByDeporte(Deporte.KICKBOXING.name()))
				.thenReturn(List.of(deporteActual, deporteRival));

		LocalDate hoy = LocalDate.now(RETO_DIARIO_ZONE_ID);

		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection scoreActual =
				new AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection() {
					@Override
					public Long getAlumnoId() {
						return 1L;
					}

					@Override
					public Long getDiasCompletados() {
						return 3L;
					}

					@Override
					public LocalDate getUltimaFechaCompletado() {
						return hoy.minusDays(1);
					}

					@Override
					public Long getUltimaMarcaCompletadoId() {
						return 11L;
					}
				};

		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection scoreRival =
				new AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection() {
					@Override
					public Long getAlumnoId() {
						return 2L;
					}

					@Override
					public Long getDiasCompletados() {
						return 5L;
					}

					@Override
					public LocalDate getUltimaFechaCompletado() {
						return hoy;
					}

					@Override
					public Long getUltimaMarcaCompletadoId() {
						return 22L;
					}
				};

		when(alumnoRetoDiarioLogRepository.obtenerPuntuacionesSemana(any(Integer.class), any(Integer.class), any(List.class)))
				.thenReturn(List.of(scoreActual, scoreRival));

		var ranking = alumnoService.obtenerRankingSemanalRetoDiario(1L, Deporte.KICKBOXING.name(), 10);

		assertNotNull(ranking);
		assertNotNull(ranking.getMiPosicion());
		assertEquals("Carlos Sanchez R.", ranking.getMiPosicion().getAlias());
		assertEquals("Carlos Sanchez M.", ranking.getTop().get(0).getAlias());
		assertEquals("Carlos Sanchez R.", ranking.getTop().get(1).getAlias());
	}

	@Test
	public void testObtenerRankingSemanalRetoDiario_DesempataPorPrimeraInsercionCuandoEmpateEnDiasYFecha() {
		Alumno alumnoActual = new Alumno();
		alumnoActual.setId(1L);
		alumnoActual.setNombre("alumno");
		alumnoActual.setApellidos("actual perez");
		alumnoActual.setActivo(true);

		Alumno alumnoRival = new Alumno();
		alumnoRival.setId(2L);
		alumnoRival.setNombre("rival");
		alumnoRival.setApellidos("uno lopez");
		alumnoRival.setActivo(true);

		AlumnoDeporte deporteActual = new AlumnoDeporte();
		deporteActual.setAlumno(alumnoActual);
		deporteActual.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		deporteActual.setActivo(true);

		AlumnoDeporte deporteRival = new AlumnoDeporte();
		deporteRival.setAlumno(alumnoRival);
		deporteRival.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		deporteRival.setActivo(true);

		when(alumnoRepository.findById(1L)).thenReturn(Optional.of(alumnoActual));
		when(alumnoDeporteRepository.existsByAlumnoIdAndDeporteAndActivoTrue(1L, Deporte.TAEKWONDO.name())).thenReturn(true);
		when(alumnoRetoDiarioLogRepository.existsByAnioIsoAndSemanaIso(any(Integer.class), any(Integer.class)))
				.thenReturn(true);
		when(alumnoDeporteRepository.findActivosConAlumnoActivoByDeporte(Deporte.TAEKWONDO.name()))
				.thenReturn(List.of(deporteActual, deporteRival));

		LocalDate hoy = LocalDate.now(RETO_DIARIO_ZONE_ID);
		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection scoreActual =
				new AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection() {
					@Override
					public Long getAlumnoId() {
						return 1L;
					}

					@Override
					public Long getDiasCompletados() {
						return 3L;
					}

					@Override
					public LocalDate getUltimaFechaCompletado() {
						return hoy;
					}

					@Override
					public Long getUltimaMarcaCompletadoId() {
						return 101L;
					}
				};

		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection scoreRival =
				new AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioScoreProjection() {
					@Override
					public Long getAlumnoId() {
						return 2L;
					}

					@Override
					public Long getDiasCompletados() {
						return 3L;
					}

					@Override
					public LocalDate getUltimaFechaCompletado() {
						return hoy;
					}

					@Override
					public Long getUltimaMarcaCompletadoId() {
						return 202L;
					}
				};

		when(alumnoRetoDiarioLogRepository.obtenerPuntuacionesSemana(any(Integer.class), any(Integer.class), any(List.class)))
				.thenReturn(List.of(scoreActual, scoreRival));

		var ranking = alumnoService.obtenerRankingSemanalRetoDiario(1L, Deporte.TAEKWONDO.name(), 10);

		assertNotNull(ranking);
		assertEquals("Alumno Actual", ranking.getTop().get(0).getAlias());
		assertEquals("Rival Uno", ranking.getTop().get(1).getAlias());
		assertEquals(Integer.valueOf(1), ranking.getTop().get(0).getPosicion());
		assertEquals(Integer.valueOf(1), ranking.getTop().get(1).getPosicion());
	}

	@Test
	public void testObtenerRankingGeneralRetoDiario_CalculaMejorRachaHistorica() {
		Alumno alumnoActual = new Alumno();
		alumnoActual.setId(1L);
		alumnoActual.setNombre("alumno");
		alumnoActual.setApellidos("actual perez");
		alumnoActual.setActivo(true);
		alumnoActual.setRachaRetoDiario(2);

		Alumno alumnoRival = new Alumno();
		alumnoRival.setId(2L);
		alumnoRival.setNombre("rival");
		alumnoRival.setApellidos("uno lopez");
		alumnoRival.setActivo(true);
		alumnoRival.setRachaRetoDiario(1);

		AlumnoDeporte deporteActual = new AlumnoDeporte();
		deporteActual.setAlumno(alumnoActual);
		deporteActual.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		deporteActual.setActivo(true);

		AlumnoDeporte deporteRival = new AlumnoDeporte();
		deporteRival.setAlumno(alumnoRival);
		deporteRival.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		deporteRival.setActivo(true);

		when(alumnoRepository.findById(1L)).thenReturn(Optional.of(alumnoActual));
		when(alumnoDeporteRepository.existsByAlumnoIdAndDeporteAndActivoTrue(1L, Deporte.TAEKWONDO.name())).thenReturn(true);
		when(alumnoDeporteRepository.findActivosConAlumnoActivoByDeporte(Deporte.TAEKWONDO.name()))
				.thenReturn(List.of(deporteActual, deporteRival));

		LocalDate base = LocalDate.of(2026, 2, 1);
		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection a1d1 = crearFechaProjection(1L, base);
		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection a1d2 = crearFechaProjection(1L, base.plusDays(1));
		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection a1d3 = crearFechaProjection(1L, base.plusDays(2));
		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection a1d4 = crearFechaProjection(1L, base.plusDays(4));

		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection a2d1 = crearFechaProjection(2L, base.minusDays(8));
		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection a2d2 = crearFechaProjection(2L, base.minusDays(7));
		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection a2d3 = crearFechaProjection(2L, base.minusDays(6));
		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection a2d4 = crearFechaProjection(2L, base.minusDays(5));
		AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection a2d5 = crearFechaProjection(2L, base.plusDays(10));

		when(alumnoRetoDiarioLogRepository.obtenerFechasCompletadoHistorico(any(List.class)))
				.thenReturn(List.of(a1d1, a1d2, a1d3, a1d4, a2d1, a2d2, a2d3, a2d4, a2d5));

		var ranking = alumnoService.obtenerRankingGeneralRetoDiario(1L, Deporte.TAEKWONDO.name(), 10);

		assertNotNull(ranking);
		assertEquals("TAEKWONDO", ranking.getDeporte());
		assertEquals(Integer.valueOf(2), ranking.getTotalParticipantes());
		assertEquals("Rival Uno", ranking.getTop().get(0).getAlias());
		assertEquals(Integer.valueOf(4), ranking.getTop().get(0).getMejorRacha());
		assertNotNull(ranking.getMiPosicion());
		assertEquals(Integer.valueOf(2), ranking.getMiPosicion().getPosicion());
		assertEquals("Alumno Actual", ranking.getMiPosicion().getAlias());
		assertEquals(Integer.valueOf(3), ranking.getMiPosicion().getMejorRacha());
		assertEquals(Integer.valueOf(4), ranking.getMiPosicion().getDiasCompletadosTotales());
		assertEquals(Integer.valueOf(2), ranking.getMiPosicion().getDiasParaSuperarSiguiente());
	}

	@Test
	public void testObtenerRankingGeneralRetoDiario_DesempataPorHoraCuandoEmpateTotal() {
		Alumno alumnoActual = new Alumno();
		alumnoActual.setId(1L);
		alumnoActual.setNombre("alumno");
		alumnoActual.setApellidos("actual perez");
		alumnoActual.setActivo(true);

		Alumno alumnoRival = new Alumno();
		alumnoRival.setId(2L);
		alumnoRival.setNombre("rival");
		alumnoRival.setApellidos("uno lopez");
		alumnoRival.setActivo(true);

		AlumnoDeporte deporteActual = new AlumnoDeporte();
		deporteActual.setAlumno(alumnoActual);
		deporteActual.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		deporteActual.setActivo(true);

		AlumnoDeporte deporteRival = new AlumnoDeporte();
		deporteRival.setAlumno(alumnoRival);
		deporteRival.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		deporteRival.setActivo(true);

		when(alumnoRepository.findById(1L)).thenReturn(Optional.of(alumnoActual));
		when(alumnoDeporteRepository.existsByAlumnoIdAndDeporteAndActivoTrue(1L, Deporte.TAEKWONDO.name())).thenReturn(true);
		when(alumnoDeporteRepository.findActivosConAlumnoActivoByDeporte(Deporte.TAEKWONDO.name()))
				.thenReturn(List.of(deporteActual, deporteRival));

		LocalDate base = LocalDate.of(2026, 2, 1);
		var a1d1 = crearFechaProjection(1L, base, 1L);
		var a1d2 = crearFechaProjection(1L, base.plusDays(1), 2L);
		var a1d3 = crearFechaProjection(1L, base.plusDays(2), 3L);
		var a2d1 = crearFechaProjection(2L, base, 4L);
		var a2d2 = crearFechaProjection(2L, base.plusDays(1), 5L);
		var a2d3 = crearFechaProjection(2L, base.plusDays(2), 6L);

		when(alumnoRetoDiarioLogRepository.obtenerFechasCompletadoHistorico(any(List.class)))
				.thenReturn(List.of(a1d1, a1d2, a1d3, a2d1, a2d2, a2d3));

		var ranking = alumnoService.obtenerRankingGeneralRetoDiario(1L, Deporte.TAEKWONDO.name(), 10);

		assertNotNull(ranking);
		assertEquals("Alumno Actual", ranking.getTop().get(0).getAlias());
		assertEquals("Rival Uno", ranking.getTop().get(1).getAlias());
		assertEquals(Integer.valueOf(1), ranking.getTop().get(0).getPosicion());
		assertEquals(Integer.valueOf(1), ranking.getTop().get(1).getPosicion());
	}

	private AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection crearFechaProjection(Long alumnoId,
			LocalDate fechaCompletado) {
		return crearFechaProjection(alumnoId, fechaCompletado, 1L);
	}

	private AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection crearFechaProjection(Long alumnoId,
			LocalDate fechaCompletado, Long logId) {
		return new AlumnoRetoDiarioLogRepository.AlumnoRetoDiarioFechaProjection() {
			@Override
			public Long getAlumnoId() {
				return alumnoId;
			}

			@Override
			public LocalDate getFechaCompletado() {
				return fechaCompletado;
			}

			@Override
			public Long getLogId() {
				return logId;
			}
		};
	}

	@Test
	void esAptoParaExamen_usaSoloLaAptitudDeLosDeportesActivos() {
		Alumno sinDeportes = new Alumno();
		assertFalse(alumnoService.esAptoParaExamen(sinDeportes));

		Alumno conApto = new Alumno();
		conApto.addDeporte(deporteApto(Deporte.PILATES, true, false));
		conApto.addDeporte(deporteApto(Deporte.TAEKWONDO, true, true));
		assertTrue(alumnoService.esAptoParaExamen(conApto));

		Alumno aptoSoloEnInactivo = new Alumno();
		aptoSoloEnInactivo.addDeporte(deporteApto(Deporte.TAEKWONDO, false, true));
		aptoSoloEnInactivo.addDeporte(deporteApto(Deporte.KICKBOXING, true, false));
		assertFalse(alumnoService.esAptoParaExamen(aptoSoloEnInactivo));
	}

	@Test
	void obtenerAlumnoAptoPorId_devuelveElDeporteAptoONada() {
		Alumno apto = new Alumno();
		apto.setId(7L);
		apto.setNombre("Ana");
		AlumnoDeporte taekwondo = deporteApto(Deporte.TAEKWONDO, true, true);
		Grado verde = new Grado();
		verde.setCodigo(TipoGrado.VERDE.name());
		taekwondo.setGrado(verde);
		apto.addDeporte(deporteApto(Deporte.KICKBOXING, true, false));
		apto.addDeporte(taekwondo);
		when(alumnoRepository.findById(7L)).thenReturn(Optional.of(apto));

		Optional<AlumnoConGruposDTO> resultado = alumnoService.obtenerAlumnoAptoPorId(7L);

		assertTrue(resultado.isPresent());
		assertEquals(TipoGrado.VERDE.name(), resultado.get().getGrado());

		Alumno noApto = new Alumno();
		noApto.setId(8L);
		noApto.addDeporte(deporteApto(Deporte.TAEKWONDO, true, false));
		when(alumnoRepository.findById(8L)).thenReturn(Optional.of(noApto));
		assertTrue(alumnoService.obtenerAlumnoAptoPorId(8L).isEmpty());
	}

	@Test
	void calcularSiguienteGrado_principalSinGradoUsaElPrimerDeporteActivoConGrado() {
		Alumno alumno = new Alumno();
		alumno.setFechaNacimiento(java.sql.Date.valueOf("1990-01-01"));
		AlumnoDeporte pilates = deporteApto(Deporte.PILATES, true, false);
		pilates.setPrincipal(true);
		AlumnoDeporte kickboxingInactivo = deporteConGrado(Deporte.KICKBOXING, false, TipoGrado.AZUL);
		AlumnoDeporte taekwondo = deporteConGrado(Deporte.TAEKWONDO, true, TipoGrado.AMARILLO);
		alumno.addDeporte(pilates);
		alumno.addDeporte(kickboxingInactivo);
		alumno.addDeporte(taekwondo);
		when(progresionGrados.obtenerSiguienteGrado("TAEKWONDO", false, "AMARILLO"))
				.thenReturn(Optional.of(gradoConCodigo("NARANJA")));

		assertEquals(TipoGrado.NARANJA.name(), alumnoService.calcularSiguienteGrado(alumno));
	}

	@Test
	void calcularSiguienteGrado_usaElPrincipalSiTieneGradoYNullSiNingunoTiene() {
		Alumno alumno = new Alumno();
		alumno.setFechaNacimiento(java.sql.Date.valueOf("1990-01-01"));
		AlumnoDeporte kickboxing = deporteConGrado(Deporte.KICKBOXING, true, TipoGrado.VERDE);
		kickboxing.setPrincipal(true);
		alumno.addDeporte(deporteConGrado(Deporte.TAEKWONDO, true, TipoGrado.AMARILLO));
		alumno.addDeporte(kickboxing);
		when(progresionGrados.obtenerSiguienteGrado("KICKBOXING", false, "VERDE"))
				.thenReturn(Optional.of(gradoConCodigo("AZUL")));
		assertEquals(TipoGrado.AZUL.name(), alumnoService.calcularSiguienteGrado(alumno));

		Alumno soloPilates = new Alumno();
		soloPilates.addDeporte(deporteApto(Deporte.PILATES, true, false));
		assertNull(alumnoService.calcularSiguienteGrado(soloPilates));
	}

	private static AlumnoDeporte deporteConGrado(Deporte deporte, boolean activo, TipoGrado tipoGrado) {
		AlumnoDeporte ad = deporteApto(deporte, activo, false);
		Grado grado = new Grado();
		grado.setCodigo(tipoGrado.name());
		ad.setGrado(grado);
		return ad;
	}

	private static Grado gradoConCodigo(String codigo) {
		Grado grado = new Grado();
		grado.setCodigo(codigo);
		return grado;
	}

	private static AlumnoDeporte deporteApto(Deporte deporte, boolean activo, boolean apto) {
		AlumnoDeporte ad = new AlumnoDeporte();
		ad.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(deporte.name()));
		ad.setActivo(activo);
		ad.setAptoParaExamen(apto);
		return ad;
	}
}
