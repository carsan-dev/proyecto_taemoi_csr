package com.taemoi.project.controladores;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Map;
import java.util.Optional;
import java.util.List;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.taemoi.project.controllers.AlumnoController;
import com.taemoi.project.dtos.AlumnoDTO;
import com.taemoi.project.dtos.response.AlumnoFichaDTO;
import com.taemoi.project.dtos.response.RetoDiarioRankingGeneralMiPosicionResponse;
import com.taemoi.project.dtos.response.RetoDiarioRankingGeneralResponse;
import com.taemoi.project.dtos.response.RetoDiarioRankingMiPosicionResponse;
import com.taemoi.project.dtos.response.RetoDiarioRankingSemanalResponse;
import com.taemoi.project.entities.Documento;
import com.taemoi.project.exceptions.GlobalExceptionHandler;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.GradoRepository;
import com.taemoi.project.services.AlumnoService;
import com.taemoi.project.services.CambioSedeAlumnoService;
import com.taemoi.project.services.PreinscripcionService;
// import com.taemoi.project.utils.FechaUtils;

@ExtendWith({ MockitoExtension.class, OutputCaptureExtension.class })
class AlumnoControllerTest {

	@Mock
	private CambioSedeAlumnoService cambioSedeAlumnoService;

	@Mock
	private AlumnoService alumnoService;

	@Mock
	private PreinscripcionService preinscripcionService;

	@Mock
	private AlumnoRepository alumnoRepository;

	@Mock
	private GradoRepository gradoRepository;

	/** Catálogo de Taemoi en memoria (V28: los deportes de la ruta se validan contra el catálogo). */
	@org.mockito.Spy
	private com.taemoi.project.services.CatalogoDisciplinasService catalogoDisciplinas =
			new com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria().catalogo();

	@InjectMocks
	private AlumnoController alumnoController;

	/*
	 * @SuppressWarnings("null")
	 * 
	 * @Test void obtenerAlumnosDTO_Test() { List<Alumno> alumnosList = new
	 * ArrayList<>(); Page<Alumno> alumnosPage = new PageImpl<>(alumnosList);
	 * 
	 * when(alumnoService.obtenerTodosLosAlumnos(any(Pageable.class))).thenReturn(
	 * alumnosPage);
	 * 
	 * ResponseEntity<?> responseEntity = alumnoController.obtenerAlumnosDTO(null,
	 * null, null, null, null);
	 * 
	 * assertTrue(responseEntity.getBody() instanceof Page); assertTrue(((Page<?>)
	 * responseEntity.getBody()).isEmpty()); }
	 */
	@Test
	void obtenerAlumnoPorIdDTO_Test() {
		Long id = 1L;
		AlumnoDTO alumnoDTO = new AlumnoDTO();
		AlumnoFichaDTO ficha = new AlumnoFichaDTO(alumnoDTO, 5L, "Sede IT");
		when(alumnoService.obtenerAlumnoPorIdDTO(id)).thenReturn(Optional.of(alumnoDTO));
		when(cambioSedeAlumnoService.ficha(alumnoDTO)).thenReturn(ficha);

		ResponseEntity<AlumnoFichaDTO> result = alumnoController.obtenerAlumnoPorIdDTO(id);

		assertEquals(HttpStatus.OK, result.getStatusCode());
		assertEquals(ficha, result.getBody());
	}

	/*
	 * @SuppressWarnings("null")
	 * 
	 * @Test void crearAlumno_Test() { AlumnoDTO nuevoAlumnoDTO = new AlumnoDTO();
	 * nuevoAlumnoDTO.setTelefono("123456789"); nuevoAlumnoDTO.setFechaNacimiento(new
	 * Date());
	 * 
	 * MultipartFile file = null;
	 * 
	 * ObjectMapper objectMapper = new ObjectMapper(); String alumnoJson; try {
	 * alumnoJson = objectMapper.writeValueAsString(nuevoAlumnoDTO); } catch
	 * (JsonProcessingException e) { alumnoJson = ""; }
	 * 
	 * when(alumnoService.fechaNacimientoValida(any())).thenReturn(true);
	 * when(alumnoService.datosAlumnoValidos(any())).thenReturn(true);
	 * when(alumnoService.asignarCuantiaTarifa(any())).thenReturn(100.0);
	 * when(FechaUtils.calcularEdad(any())).thenReturn(20);
	 * when(alumnoService.asignarCategoriaSegunEdad(anyInt())).thenReturn(new
	 * Categoria()); when(alumnoService.asignarGradoSegunEdad(any())).thenReturn(new
	 * Grado());
	 * when(alumnoRepository.findByNif(anyString())).thenReturn(Optional.empty());
	 * when(alumnoService.crearAlumno(any())).thenReturn(new Alumno());
	 * 
	 * ResponseEntity<?> result = alumnoController.crearAlumno(alumnoJson, file);
	 * 
	 * assertEquals(HttpStatus.CREATED, result.getStatusCode()); }
	 * 
	 */
	/*
	 * @Test void actualizarAlumno_Test() { Long id = 1L; AlumnoDTO
	 * alumnoActualizado = new AlumnoDTO();
	 * when(alumnoService.fechaNacimientoValida(any())).thenReturn(true);
	 * when(alumnoService.datosAlumnoValidos(any())).thenReturn(true);
	 * when(alumnoService.actualizarAlumno(anyLong(), any(), any(),
	 * any())).thenReturn(new Alumno());
	 * 
	 * ResponseEntity<?> result = alumnoController.actualizarAlumno(id, null,
	 * alumnoActualizado);
	 * 
	 * assertEquals(HttpStatus.OK, result.getStatusCode()); }
	 */

	/** La promoción corre con la disciplina ya eliminada y confirmada: si falla, no se responde que no se eliminó. */
	@ParameterizedTest
	@MethodSource("fallosDeLaPromocion")
	void removerDeporte_siFallaLaPromocion_204_yLoRegistra(RuntimeException fallo, CapturedOutput salida) {
		doThrow(fallo).when(preinscripcionService).promocionarTodas();

		ResponseEntity<?> result = alumnoController.removerDeporteDeAlumno(7L, "TAEKWONDO");

		assertEquals(HttpStatus.NO_CONTENT, result.getStatusCode());
		assertNull(result.getBody());
		verify(alumnoService).removerDeporteDeAlumno(7L, "TAEKWONDO");
		assertTrue(salida.getAll().contains("lista de espera") && salida.getAll().contains(fallo.getMessage()));
	}

	static Stream<RuntimeException> fallosDeLaPromocion() {
		return Stream.of(new CannotAcquireLockException("interbloqueo IT"), new IllegalStateException("estado IT"),
				new IllegalArgumentException("turno IT"));
	}

	@Test
	void removerDeporte_siFallaElBorrado_409_comoTexto_ySinPromocionar() {
		doThrow(new CannotAcquireLockException("interbloqueo IT")).when(alumnoService).removerDeporteDeAlumno(7L,
				"TAEKWONDO");

		ResponseEntity<?> result = alumnoController.removerDeporteDeAlumno(7L, "TAEKWONDO");

		assertEquals(HttpStatus.CONFLICT, result.getStatusCode());
		assertEquals(GlobalExceptionHandler.MENSAJE_CONCURRENCIA, result.getBody());
		verify(preinscripcionService, never()).promocionarTodas();
	}

	@Test
	void inscribirEnConvocatoria_409_enJson_yLos400_comoTexto() {
		when(alumnoService.agregarAlumnoAConvocatoria(7L, 3L, false, false))
				.thenThrow(new IllegalStateException("Ya está IT"), new CannotAcquireLockException("interbloqueo IT"),
						new IllegalArgumentException("No apto IT"));

		ResponseEntity<?> yaInscrito = alumnoController.agregarAlumnoAConvocatoria(7L, 3L, null);
		ResponseEntity<?> concurrencia = alumnoController.agregarAlumnoAConvocatoria(7L, 3L, null);
		ResponseEntity<?> noApto = alumnoController.agregarAlumnoAConvocatoria(7L, 3L, null);

		assertEquals(HttpStatus.CONFLICT, yaInscrito.getStatusCode());
		assertEquals(Map.of("mensaje", "Ya está IT", "message", "Ya está IT"), yaInscrito.getBody());
		assertEquals(HttpStatus.CONFLICT, concurrencia.getStatusCode());
		assertEquals(Map.of("mensaje", GlobalExceptionHandler.MENSAJE_CONCURRENCIA, "message",
				GlobalExceptionHandler.MENSAJE_CONCURRENCIA), concurrencia.getBody());
		assertEquals(HttpStatus.BAD_REQUEST, noApto.getStatusCode());
		assertEquals("No apto IT", noApto.getBody());
	}

	@Test
	void eliminarAlumno_Test() {
		Long id = 1L;
		when(alumnoService.eliminarAlumno(id)).thenReturn(true);

		ResponseEntity<?> result = alumnoController.eliminarAlumno(id);

		assertEquals(HttpStatus.OK, result.getStatusCode());
	}

	@Test
	void obtenerDocumentosDelAlumno_DebeDevolverOkCuandoTieneAcceso() {
		Long alumnoId = 1L;
		Documento documento = new Documento();
		documento.setId(99L);
		documento.setNombre("autorizacion.pdf");

		when(alumnoService.obtenerDocumentosAlumno(alumnoId)).thenReturn(List.of(documento));

		ResponseEntity<List<Documento>> result = alumnoController.obtenerDocumentosDelAlumno(alumnoId);

		assertEquals(HttpStatus.OK, result.getStatusCode());
		assertEquals(1, result.getBody().size());
		assertEquals("autorizacion.pdf", result.getBody().get(0).getNombre());
	}

	@Test
	void obtenerRankingSemanalRetoDiario_DebeDevolverBadRequestSiDeporteEsInvalido() {
		Long alumnoId = 1L;

		ResponseEntity<?> result = alumnoController.obtenerRankingSemanalRetoDiario(alumnoId, "OTRO_DEPORTE", 10);

		assertEquals(HttpStatus.BAD_REQUEST, result.getStatusCode());
	}

	@Test
	void obtenerRankingSemanalRetoDiario_DebeDevolverOkCuandoDatosValidos() {
		Long alumnoId = 1L;
		RetoDiarioRankingSemanalResponse ranking = new RetoDiarioRankingSemanalResponse();
		ranking.setDeporte("TAEKWONDO");
		ranking.setAnioIso(2026);
		ranking.setSemanaIso(8);
		ranking.setTotalParticipantes(1);
		ranking.setMiPosicion(new RetoDiarioRankingMiPosicionResponse(1, "Alumno U.", 3, null));

		when(alumnoService.obtenerRankingSemanalRetoDiario(eq(alumnoId), eq(com.taemoi.project.legado.Deporte.TAEKWONDO.name()),
				eq(10))).thenReturn(ranking);

		ResponseEntity<?> result = alumnoController.obtenerRankingSemanalRetoDiario(alumnoId, "TAEKWONDO", 10);

		assertEquals(HttpStatus.OK, result.getStatusCode());
		assertEquals(ranking, result.getBody());
	}

	@Test
	void obtenerRankingGeneralRetoDiario_DebeDevolverBadRequestSiDeporteEsInvalido() {
		Long alumnoId = 1L;

		ResponseEntity<?> result = alumnoController.obtenerRankingGeneralRetoDiario(alumnoId, "OTRO_DEPORTE", 10);

		assertEquals(HttpStatus.BAD_REQUEST, result.getStatusCode());
	}

	@Test
	void obtenerRankingGeneralRetoDiario_DebeDevolverOkCuandoDatosValidos() {
		Long alumnoId = 1L;
		RetoDiarioRankingGeneralResponse ranking = new RetoDiarioRankingGeneralResponse();
		ranking.setDeporte("TAEKWONDO");
		ranking.setTotalParticipantes(2);
		ranking.setMiPosicion(new RetoDiarioRankingGeneralMiPosicionResponse(2, "Alumno U.", 4, 12, 2));

		when(alumnoService.obtenerRankingGeneralRetoDiario(eq(alumnoId), eq(com.taemoi.project.legado.Deporte.TAEKWONDO.name()),
				eq(10))).thenReturn(ranking);

		ResponseEntity<?> result = alumnoController.obtenerRankingGeneralRetoDiario(alumnoId, "TAEKWONDO", 10);

		assertEquals(HttpStatus.OK, result.getStatusCode());
		assertEquals(ranking, result.getBody());
	}
}
