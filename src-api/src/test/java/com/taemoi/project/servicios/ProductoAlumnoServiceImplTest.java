package com.taemoi.project.servicios;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.lang.reflect.Method;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;

import com.taemoi.project.dtos.ProductoAlumnoDTO;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.legado.Deporte;
import com.taemoi.project.entities.Producto;
import com.taemoi.project.entities.ProductoAlumno;
import com.taemoi.project.repositories.AlumnoConvocatoriaRepository;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.ProductoAlumnoRepository;
import com.taemoi.project.repositories.ProductoRepository;
import com.taemoi.project.services.AlumnoDeporteService;
import com.taemoi.project.services.impl.ProductoAlumnoServiceImpl;

@ExtendWith(MockitoExtension.class)
class ProductoAlumnoServiceImplTest {

	@Mock
	private ProductoAlumnoRepository productoAlumnoRepository;

	@Mock
	private ProductoRepository productoRepository;

	@Mock
	private AlumnoRepository alumnoRepository;

	@Mock
	private AlumnoConvocatoriaRepository alumnoConvocatoriaRepository;

	@Mock
	private AlumnoDeporteRepository alumnoDeporteRepository;

	@Mock
	private AlumnoDeporteService alumnoDeporteService;

	/** Entrega 6-3: sin sesión de responsable ni sedes inactivas (los valores por defecto del simulado). */
	@Mock
	private com.taemoi.project.acceso.GestionPorSede gestionPorSede;

	/** Entrega 6-4: sin tarifas por sede, la cuantía de la inscripción tal cual (identidad). */
	@Mock
	private com.taemoi.project.services.TarifaSedeService tarifaSede;

	/**
	 * Pieza 6b-1: registro de cobros simulado. La transacción ejecuta la acción tal cual y «bloquear» el cargo es leerlo
	 * del repositorio simulado, así que el flujo del cargo es el de antes; los cobros se prueban en
	 * {@code CobrosIntegrationTest}.
	 */
	@Mock
	private com.taemoi.project.services.CobroService cobros;

	@InjectMocks
	private ProductoAlumnoServiceImpl productoAlumnoService;

	/**
	 * Desde V27 los productos se resuelven con el catálogo: el real sobre el repositorio simulado de
	 * este test y el catálogo de disciplinas de Taemoi en memoria. Los productos simulados no están
	 * clasificados (sin codigo ni tipo), así que se encuentran por el concepto de antes (respaldo).
	 */
	@org.junit.jupiter.api.BeforeEach
	void catalogoEnMemoria() {
		org.mockito.Mockito.lenient().when(tarifaSede.preparar())
				.thenReturn(com.taemoi.project.services.ResolutorCuantiaMensualidad.identidad());
		org.mockito.Mockito.lenient().when(cobros.enTransaccion(any()))
				.thenAnswer(invocacion -> ((java.util.function.Supplier<?>) invocacion.getArgument(0)).get());
		org.mockito.Mockito.lenient().when(cobros.bloquearCargo(any()))
				.thenAnswer(invocacion -> productoAlumnoRepository.findById(invocacion.getArgument(0)));
		// Crear un cargo bloquea antes al alumno y toma su sede: aquí, existe, sin anonimizar y sin sede.
		org.mockito.Mockito.lenient().when(alumnoRepository.bloquearEstadoDeSede(any()))
				.thenReturn(Optional.of(org.mockito.Mockito.mock(AlumnoRepository.EstadoSedeAlumno.class)));
		// Y las generaciones masivas, antes, su disciplina: aquí, activa.
		org.mockito.Mockito.lenient().when(alumnoDeporteRepository.bloquearYLeerActivo(any())).thenReturn(Optional.of(true));
		com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria memoria = new com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria();
		org.springframework.test.util.ReflectionTestUtils.setField(productoAlumnoService, "catalogoDisciplinas",
				memoria.catalogo());
		org.springframework.test.util.ReflectionTestUtils.setField(productoAlumnoService, "progresionGrados",
				memoria.progresion());
		org.springframework.test.util.ReflectionTestUtils.setField(productoAlumnoService, "productosCatalogo",
				new com.taemoi.project.services.impl.ProductosCatalogoServiceImpl(productoRepository,
						org.mockito.Mockito.mock(com.taemoi.project.repositories.GradoRepository.class),
						memoria.catalogo(), memoria.progresion(), memoria.comportamientoTaemoi()));
		org.springframework.test.util.ReflectionTestUtils.setField(productoAlumnoService, "comportamientoLegado",
				memoria.comportamientoTaemoi());
	}

	private void prepararAsignacion(String concepto) {
		Alumno alumno = new Alumno();
		alumno.setId(10L);
		Producto producto = new Producto();
		producto.setId(20L);
		producto.setConcepto(concepto);
		producto.setPrecio(25.0);
		when(alumnoRepository.findById(10L)).thenReturn(Optional.of(alumno));
		when(productoRepository.findById(20L)).thenReturn(Optional.of(producto));
	}

	@Test
	void matricula_genericaRechazaAcentosYMayusculasSinGuardar() {
		for (String concepto : List.of("MATRICULA", "Matrícula", "matrícula anual")) {
			prepararAsignacion(concepto);
			ResponseStatusException ex = assertThrows(ResponseStatusException.class,
					() -> productoAlumnoService.asignarProductoAAlumno(10L, 20L, new ProductoAlumnoDTO()));
			assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
		}
		verify(productoAlumnoRepository, never()).save(any());
	}

	@Test
	void matricula_deporteAusenteInvalidoONoInscritoNoGuarda() {
		prepararAsignacion("Matrícula");
		for (String deporte : new String[] { null, "", "TODOS", "PILATES" }) {
			assertThrows(IllegalArgumentException.class,
					() -> productoAlumnoService.asignarProductoAAlumnoDeporte(10L, 20L, deporte, new ProductoAlumnoDTO()));
		}
		verify(productoAlumnoRepository, never()).save(any());
	}

	@Test
	void matricula_dosDeportesCreanSoloDosCargosConConceptoYAsociacion() {
		prepararAsignacion("Matrícula anual");
		when(productoAlumnoRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
		for (Deporte deporte : List.of(Deporte.TAEKWONDO, Deporte.KICKBOXING)) {
			AlumnoDeporte ad = new AlumnoDeporte();
			ad.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(deporte.name()));
			when(alumnoDeporteRepository.findByAlumnoIdAndDeporte(10L, deporte.name())).thenReturn(Optional.of(ad));
			ProductoAlumnoDTO resultado = productoAlumnoService.asignarProductoAAlumnoDeporte(
					10L, 20L, deporte.name().toLowerCase(), new ProductoAlumnoDTO());
			assertEquals("Matrícula anual - " + deporte.name(), resultado.getConcepto());
		}
		ArgumentCaptor<ProductoAlumno> captor = ArgumentCaptor.forClass(ProductoAlumno.class);
		verify(productoAlumnoRepository, times(2)).save(captor.capture());
		assertEquals(Deporte.TAEKWONDO.name(), captor.getAllValues().get(0).getAlumnoDeporte().getDeporte());
		assertEquals(Deporte.KICKBOXING.name(), captor.getAllValues().get(1).getAlumnoDeporte().getDeporte());
	}

	@Test
	void matricula_conceptoConDeporteNoLoDuplica() {
		prepararAsignacion("Matrícula - taekwondo");
		AlumnoDeporte ad = new AlumnoDeporte();
		ad.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		when(alumnoDeporteRepository.findByAlumnoIdAndDeporte(10L, Deporte.TAEKWONDO.name())).thenReturn(Optional.of(ad));
		when(productoAlumnoRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
		assertEquals("Matrícula - taekwondo", productoAlumnoService.asignarProductoAAlumnoDeporte(
				10L, 20L, "TAEKWONDO", new ProductoAlumnoDTO()).getConcepto());
	}

	@Test
	void productoNoMatricula_conservaAsignacionGenerica() {
		prepararAsignacion("DOBOK");
		when(productoAlumnoRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
		assertEquals("DOBOK", productoAlumnoService.asignarProductoAAlumno(10L, 20L, new ProductoAlumnoDTO()).getConcepto());
		ArgumentCaptor<ProductoAlumno> captor = ArgumentCaptor.forClass(ProductoAlumno.class);
		verify(productoAlumnoRepository).save(captor.capture());
		assertNull(captor.getValue().getAlumnoDeporte());
	}

	// ----- Exámenes y recompensas: siempre con deporte; en kickboxing el grado ROJO es «MARRÓN» (03/11/2026)

	/** Producto 20 del alumno 10 (sin clasificar: el grado que concede sale de su concepto) e inscripción en el deporte. */
	private Producto prepararAsignacionEnDeporte(String concepto, String deporte) {
		Alumno alumno = new Alumno();
		alumno.setId(10L);
		Producto producto = new Producto();
		producto.setId(20L);
		producto.setConcepto(concepto);
		producto.setPrecio(25.0);
		when(alumnoRepository.findById(10L)).thenReturn(Optional.of(alumno));
		when(productoRepository.findById(20L)).thenReturn(Optional.of(producto));
		AlumnoDeporte ad = new AlumnoDeporte();
		ad.setAlumno(alumno);
		ad.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(deporte));
		org.mockito.Mockito.lenient().when(alumnoDeporteRepository.findByAlumnoIdAndDeporte(10L, deporte))
				.thenReturn(Optional.of(ad));
		org.mockito.Mockito.lenient().when(productoAlumnoRepository.save(any()))
				.thenAnswer(invocation -> invocation.getArgument(0));
		return producto;
	}

	private ProductoAlumno cargoGuardado() {
		ArgumentCaptor<ProductoAlumno> captor = ArgumentCaptor.forClass(ProductoAlumno.class);
		verify(productoAlumnoRepository).save(captor.capture());
		return captor.getValue();
	}

	/**
	 * El deporte da el concepto, pero el cargo de examen o recompensa NO queda ligado a la inscripción (decisión del
	 * 03/11/2026): sin inscripción, cobrarlo nunca sube el grado, como la vía genérica de antes.
	 */
	@Test
	void examenRojo_enKickboxing_diceMarronYSinInscripcion() {
		prepararAsignacionEnDeporte("DERECHO A EXAMEN ROJO", "KICKBOXING");
		assertEquals("DERECHO A EXAMEN MARRÓN", productoAlumnoService
				.asignarProductoAAlumnoDeporte(10L, 20L, "KICKBOXING", new ProductoAlumnoDTO()).getConcepto());
		ProductoAlumno cargo = cargoGuardado();
		assertEquals("DERECHO A EXAMEN MARRÓN", cargo.getConcepto());
		assertNull(cargo.getAlumnoDeporte());
	}

	/** Pagado al asignarlo: derecho a examen, sin inscripción y sin promoción del grado. */
	@Test
	void examenYRecompensaPagados_porDeporte_sinInscripcionNiPromocion() {
		for (String concepto : List.of("DERECHO A EXAMEN ROJO", "DERECHO DE CAMBIO A ROJO POR RECOMPENSA")) {
			org.mockito.Mockito.reset(productoAlumnoRepository, alumnoDeporteService);
			prepararAsignacionEnDeporte(concepto, "KICKBOXING");
			ProductoAlumnoDTO detalles = new ProductoAlumnoDTO();
			detalles.setPagado(true);
			productoAlumnoService.asignarProductoAAlumnoDeporte(10L, 20L, "KICKBOXING", detalles);
			assertNull(cargoGuardado().getAlumnoDeporte(), concepto);
			verify(alumnoDeporteService, never()).actualizarGradoPorCodigo(any(), any(), any());
		}
	}

	/**
	 * Misma regla que los cargos automáticos (conceptoNombraGradoRojo): sin el comportamiento heredado de Taemoi, el
	 * concepto del catálogo tal cual también en kickboxing.
	 */
	@Test
	void examenRojo_enKickboxing_sinComportamientoHeredado_sinCambios() {
		org.springframework.test.util.ReflectionTestUtils.setField(productoAlumnoService, "comportamientoLegado",
				(com.taemoi.project.services.ComportamientoLegadoService) () -> false);
		prepararAsignacionEnDeporte("DERECHO A EXAMEN ROJO", "KICKBOXING");
		assertEquals("DERECHO A EXAMEN ROJO", productoAlumnoService
				.asignarProductoAAlumnoDeporte(10L, 20L, "KICKBOXING", new ProductoAlumnoDTO()).getConcepto());
	}

	@Test
	void examenRojoBordado_enKickboxing_diceMarronBordado() {
		prepararAsignacionEnDeporte("DERECHO A EXAMEN ROJO BORDADO", "KICKBOXING");
		assertEquals("DERECHO A EXAMEN MARRÓN BORDADO", productoAlumnoService
				.asignarProductoAAlumnoDeporte(10L, 20L, "KICKBOXING", new ProductoAlumnoDTO()).getConcepto());
	}

	@Test
	void recompensaRojo_enKickboxing_diceMarron() {
		prepararAsignacionEnDeporte("DERECHO DE CAMBIO A ROJO POR RECOMPENSA", "KICKBOXING");
		assertEquals("DERECHO DE CAMBIO A MARRÓN POR RECOMPENSA", productoAlumnoService
				.asignarProductoAAlumnoDeporte(10L, 20L, "KICKBOXING", new ProductoAlumnoDTO()).getConcepto());
	}

	@Test
	void examenRojo_enTaekwondo_siguenSiendoRojo() {
		prepararAsignacionEnDeporte("DERECHO A EXAMEN ROJO", "TAEKWONDO");
		assertEquals("DERECHO A EXAMEN ROJO", productoAlumnoService
				.asignarProductoAAlumnoDeporte(10L, 20L, "TAEKWONDO", new ProductoAlumnoDTO()).getConcepto());
		assertNull(cargoGuardado().getAlumnoDeporte());
	}

	/** Solo el grado ROJO: AZUL/ROJO y ROJO/NEGRO conceden otro grado y no se tocan. */
	@Test
	void examenDeOtroGradoConRojoEnElNombre_enKickboxing_sinCambios() {
		for (String concepto : List.of("DERECHO A EXAMEN AZUL/ROJO", "DERECHO A EXAMEN ROJO/NEGRO 1º PUM")) {
			org.mockito.Mockito.reset(productoAlumnoRepository);
			prepararAsignacionEnDeporte(concepto, "KICKBOXING");
			assertEquals(concepto, productoAlumnoService
					.asignarProductoAAlumnoDeporte(10L, 20L, "KICKBOXING", new ProductoAlumnoDTO()).getConcepto());
		}
	}

	@Test
	void examenPagado_porDeporte_daDerechoAExamenYCobroDeTesoreria() {
		prepararAsignacionEnDeporte("DERECHO A EXAMEN ROJO", "KICKBOXING");
		ProductoAlumnoDTO detalles = new ProductoAlumnoDTO();
		detalles.setPagado(true);
		productoAlumnoService.asignarProductoAAlumnoDeporte(10L, 20L, "KICKBOXING", detalles);
		ProductoAlumno cargo = cargoGuardado();
		verify(alumnoRepository).fijarDerechoExamen(10L, true);
		assertNotNull(cargo.getFechaPago());
		verify(cobros).registrar(any(), any(), any(),
				org.mockito.ArgumentMatchers.eq(com.taemoi.project.entities.OrigenCobro.TESORERIA));
	}

	@Test
	void examenORecompensa_porLaViaGenerica_400SinGuardar() {
		for (String concepto : List.of("DERECHO A EXAMEN ROJO", "DERECHO DE CAMBIO A ROJO POR RECOMPENSA",
				"DERECHO A EXAMEN VERDE MARZO 2026")) {
			prepararAsignacion(concepto);
			IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
					() -> productoAlumnoService.asignarProductoAAlumno(10L, 20L, new ProductoAlumnoDTO()));
			assertEquals("Seleccione un deporte del alumno para asignar este producto.", ex.getMessage());
		}
		verify(productoAlumnoRepository, never()).save(any());
	}

	/** Clasificados por tipo o por grado enlazado, aunque el nombre no diga examen ni recompensa. */
	@Test
	void examenORecompensaClasificados_porLaViaGenerica_400SinGuardar() {
		Producto porTipo = prepararAsignacionEnDeporte("PRUEBA DE NIVEL", "TAEKWONDO");
		porTipo.setCodigo("PRUEBA_NIVEL_PROPIA");
		porTipo.setTipo(com.taemoi.project.entities.TipoProducto.RECOMPENSA);
		assertThrows(IllegalArgumentException.class,
				() -> productoAlumnoService.asignarProductoAAlumno(10L, 20L, new ProductoAlumnoDTO()));

		Producto porGrado = prepararAsignacionEnDeporte("PASO DE CINTURÓN", "TAEKWONDO");
		com.taemoi.project.entities.Grado verde = new com.taemoi.project.entities.Grado();
		verde.setCodigo("VERDE");
		porGrado.setGrado(verde);
		assertThrows(IllegalArgumentException.class,
				() -> productoAlumnoService.asignarProductoAAlumno(10L, 20L, new ProductoAlumnoDTO()));
		verify(productoAlumnoRepository, never()).save(any());
	}

	@Test
	void examenDeOtraDisciplina_porDeporte_400SinGuardar() {
		Producto producto = prepararAsignacionEnDeporte("DERECHO A EXAMEN ROJO", "TAEKWONDO");
		producto.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi("KICKBOXING"));
		IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
				() -> productoAlumnoService.asignarProductoAAlumnoDeporte(10L, 20L, "TAEKWONDO",
						new ProductoAlumnoDTO()));
		assertEquals("Este producto es de otra disciplina: no se puede asignar en TAEKWONDO.", ex.getMessage());
		verify(productoAlumnoRepository, never()).save(any());
	}

	@Test
	void examenDeSuDisciplina_porDeporte_seAsigna() {
		Producto producto = prepararAsignacionEnDeporte("DERECHO A EXAMEN ROJO", "KICKBOXING");
		producto.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi("KICKBOXING"));
		assertEquals("DERECHO A EXAMEN MARRÓN", productoAlumnoService
				.asignarProductoAAlumnoDeporte(10L, 20L, "KICKBOXING", new ProductoAlumnoDTO()).getConcepto());
	}

	/**
	 * «requiereDeporte» del catálogo de la gestión: la regla de la vía genérica, con el catálogo leído UNA vez para toda
	 * la lista (ni una consulta por producto).
	 */
	@Test
	void requiereDeporte_todaLaListaConElCatalogoLeidoUnaVez() {
		java.util.function.Predicate<Producto> requiere = productoAlumnoService.requiereDeporteParaAsignar();
		List<Producto> lista = new ArrayList<>();
		for (int i = 0; i < 30; i++) {
			lista.add(producto(100L + i, "CAMISETA " + i));
		}
		for (Producto p : lista) {
			assertFalse(requiere.test(p), p.getConcepto());
		}
		for (String concepto : List.of("Matrícula anual", "DERECHO A EXAMEN AZUL",
				"DERECHO DE CAMBIO A ROJO POR RECOMPENSA", "derecho de cambio a verde-azul por recompensa")) {
			assertEquals(true, requiere.test(producto(200L, concepto)), concepto);
		}
		Producto tipado = producto(300L, "PRUEBA DE NIVEL");
		tipado.setCodigo("PRUEBA_NIVEL_PROPIA");
		tipado.setTipo(com.taemoi.project.entities.TipoProducto.EXAMEN);
		assertEquals(true, requiere.test(tipado));

		verify(productoRepository, times(1)).findByGradoIsNotNullOrderByIdAsc();
		verify(productoRepository, times(1))
				.findByTipoAndGradoIsNotNullOrderByIdAsc(com.taemoi.project.entities.TipoProducto.RECOMPENSA);
		verify(productoRepository, times(1))
				.findByTipoAndGradoIsNotNullOrderByIdAsc(com.taemoi.project.entities.TipoProducto.EXAMEN);
		verify(productoRepository, never()).findFirstByConceptoAndGradoIsNotNullOrderByIdAsc(any());
		verify(productoRepository, never()).findById(any());
	}

	private static Producto producto(Long id, String concepto) {
		Producto producto = new Producto();
		producto.setId(id);
		producto.setConcepto(concepto);
		producto.setPrecio(10.0);
		return producto;
	}

	/** Un producto sin efectos por la vía del deporte: concepto del catálogo tal cual, sin derecho a examen. */
	@Test
	void productoSinEfectos_porDeporte_igualQueAntes() {
		prepararAsignacionEnDeporte("DOBOK ROJO", "KICKBOXING");
		ProductoAlumnoDTO detalles = new ProductoAlumnoDTO();
		detalles.setPagado(true);
		assertEquals("DOBOK ROJO", productoAlumnoService
				.asignarProductoAAlumnoDeporte(10L, 20L, "KICKBOXING", detalles).getConcepto());
		ProductoAlumno cargo = cargoGuardado();
		assertEquals("KICKBOXING", cargo.getAlumnoDeporte().getDeporte());
		verify(alumnoRepository, never()).fijarDerechoExamen(any(), org.mockito.ArgumentMatchers.anyBoolean());
	}

	/** D6-17 y D6-23 (entrega 6-3): la masiva salta a los alumnos de sedes inactivas y dice cuántos. */
	@Test
	void mensualidadesGenerales_saltaAlumnosDeSedesInactivasYLosCuenta() {
		Producto mensualidad = new Producto();
		mensualidad.setId(30L);
		mensualidad.setConcepto("MENSUALIDAD");
		when(productoRepository.findFirstByConcepto("MENSUALIDAD")).thenReturn(Optional.of(mensualidad));
		AlumnoDeporte activa = inscripcionEnSede(1L, 1L);
		AlumnoDeporte inactiva = inscripcionEnSede(2L, 9L);
		when(alumnoDeporteRepository.activasConAlumno()).thenReturn(List.of(activa, inactiva));

		// Todas las sedes activas (Moiskimdo): se generan las dos y no se omite nadie.
		when(gestionPorSede.sedesInactivas()).thenReturn(java.util.Set.of());
		assertEquals(0, productoAlumnoService.cargarMensualidadesGenerales("2026-05", null).alumnosOmitidosSedeInactiva());
		verify(productoAlumnoRepository, times(2)).save(any());

		// Sede 9 inactiva: solo la de la sede activa; un alumno omitido.
		org.mockito.Mockito.clearInvocations(productoAlumnoRepository);
		when(gestionPorSede.sedesInactivas()).thenReturn(java.util.Set.of(9L));
		assertEquals(1, productoAlumnoService.cargarMensualidadesGenerales("2026-06", null).alumnosOmitidosSedeInactiva());
		ArgumentCaptor<ProductoAlumno> captor = ArgumentCaptor.forClass(ProductoAlumno.class);
		verify(productoAlumnoRepository).save(captor.capture());
		assertEquals(1L, captor.getValue().getAlumno().getId());
	}

	private static AlumnoDeporte inscripcionEnSede(long alumnoId, long sede) {
		Alumno alumno = new Alumno();
		alumno.setId(alumnoId);
		alumno.setSedePrincipalId(sede);
		AlumnoDeporte ad = new AlumnoDeporte();
		ad.setAlumno(alumno);
		ad.setActivo(true);
		ad.setCuantiaTarifa(30.0);
		ad.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		return ad;
	}

	@AfterEach
	void limpiarContexto() {
		SecurityContextHolder.clearContext();
	}

	@Test
	void actualizarProductoAlumno_managerNoPuedeRevertirPagado() {
		ProductoAlumno productoAlumno = crearProductoPagado();
		ProductoAlumnoDTO cambios = new ProductoAlumnoDTO();
		cambios.setPagado(false);
		cambios.setMotivoCambio("error");

		when(productoAlumnoRepository.findById(1L)).thenReturn(Optional.of(productoAlumno));
		SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
				"manager@test.com",
				null,
				java.util.List.of(new SimpleGrantedAuthority("ROLE_MANAGER"))));

		ResponseStatusException ex = assertThrows(
				ResponseStatusException.class,
				() -> productoAlumnoService.actualizarProductoAlumno(1L, cambios));

		assertEquals(HttpStatus.FORBIDDEN, ex.getStatusCode());
		verify(productoAlumnoRepository, never()).save(any(ProductoAlumno.class));
	}

	@Test
	void actualizarProductoAlumno_adminRevertirLimpiaFechaPago() {
		ProductoAlumno productoAlumno = crearProductoPagado();
		ProductoAlumnoDTO cambios = new ProductoAlumnoDTO();
		cambios.setPagado(false);
		cambios.setMotivoCambio("reversion");

		when(productoAlumnoRepository.findById(1L)).thenReturn(Optional.of(productoAlumno));
		when(productoAlumnoRepository.save(any(ProductoAlumno.class))).thenAnswer(invocation -> invocation.getArgument(0));
		when(alumnoConvocatoriaRepository.findByProductoAlumnoId(1L)).thenReturn(Optional.empty());
		SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
				"admin@test.com",
				null,
				java.util.List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));

		ProductoAlumnoDTO resultado = productoAlumnoService.actualizarProductoAlumno(1L, cambios);

		assertFalse(resultado.getPagado());
		assertNull(resultado.getFechaPago());
		verify(productoAlumnoRepository).save(any(ProductoAlumno.class));
		// Pieza 6b-2 (decisión del propietario): un cargo que no es de examen no toca el derecho a examen del alumno.
		verify(alumnoRepository, never()).save(any(Alumno.class));
		verify(alumnoRepository, never()).fijarDerechoExamen(any(), org.mockito.ArgumentMatchers.anyBoolean());
	}

	@Test
	void actualizarProductoAlumno_fechaAsignacionModificadaSeGuarda() {
		Date nuevaFecha = Date.from(java.time.Instant.parse("2026-02-15T23:30:12.123Z"));
		comprobarActualizacionFecha(nuevaFecha, nuevaFecha);
	}

	@Test
	void actualizarProductoAlumno_fechaAsignacionNullUOmitidaConservaOriginal() {
		comprobarActualizacionFecha(null, Date.from(java.time.Instant.parse("2026-01-20T23:30:12.123Z")));
	}

	private void comprobarActualizacionFecha(Date solicitada, Date esperada) {
		ProductoAlumno producto = crearProductoPagado();
		producto.setFechaAsignacion(Date.from(java.time.Instant.parse("2026-01-20T23:30:12.123Z")));
		Date fechaPagoOriginal = producto.getFechaPago();
		ProductoAlumnoDTO cambios = new ProductoAlumnoDTO();
		cambios.setFechaAsignacion(solicitada);
		when(productoAlumnoRepository.findById(1L)).thenReturn(Optional.of(producto));
		when(productoAlumnoRepository.save(any(ProductoAlumno.class))).thenAnswer(invocation -> invocation.getArgument(0));
		when(alumnoConvocatoriaRepository.findByProductoAlumnoId(1L)).thenReturn(Optional.empty());

		ProductoAlumnoDTO resultado = productoAlumnoService.actualizarProductoAlumno(1L, cambios);

		ArgumentCaptor<ProductoAlumno> captor = ArgumentCaptor.forClass(ProductoAlumno.class);
		verify(productoAlumnoRepository).save(captor.capture());
		assertEquals(esperada, captor.getValue().getFechaAsignacion());
		assertEquals(esperada, resultado.getFechaAsignacion());
		assertEquals(fechaPagoOriginal, resultado.getFechaPago());
		assertEquals(35.0, resultado.getPrecio());
		assertEquals(1, resultado.getCantidad());
	}

	private ProductoAlumno crearProductoPagado() {
		Alumno alumno = new Alumno();
		alumno.setId(10L);
		alumno.setNombre("Alumno");
		alumno.setApellidos("Test");
		alumno.setTieneDerechoExamen(true);

		ProductoAlumno productoAlumno = new ProductoAlumno();
		productoAlumno.setId(1L);
		productoAlumno.setAlumno(alumno);
		productoAlumno.setConcepto("MENSUALIDAD ENERO 2026");
		productoAlumno.setPagado(true);
		productoAlumno.setFechaPago(new Date());
		productoAlumno.setPrecio(35.0);
		productoAlumno.setCantidad(1);
		return productoAlumno;
	}

	@Test
	void cargarMensualidadIndividualPorDeporte_aplicaMismaFechaManualAMensualidadYTarifa() {
		Long alumnoId = 1L;
		LocalDate fechaManual = LocalDate.of(2026, 1, 15);
		Date fechaEsperada = Date.from(fechaManual.atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant());

		Alumno alumno = new Alumno();
		alumno.setId(alumnoId);
		alumno.setNombre("Alumno");
		alumno.setApellidos("Test");
		alumno.setProductosAlumno(new ArrayList<>());

		AlumnoDeporte alumnoDeporte = new AlumnoDeporte();
		alumnoDeporte.setAlumno(alumno);
		alumnoDeporte.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		alumnoDeporte.setActivo(true);
		alumnoDeporte.setCompetidor(true);
		alumnoDeporte.setCuantiaTarifa(35.0);

		Producto productoMensualidad = new Producto();
		productoMensualidad.setId(100L);
		productoMensualidad.setConcepto("MENSUALIDAD");
		productoMensualidad.setPrecio(30.0);

		Producto productoTarifa = new Producto();
		productoTarifa.setId(200L);
		productoTarifa.setConcepto("TARIFA COMPETIDOR TAEKWONDO");
		productoTarifa.setPrecio(20.0);

		when(alumnoRepository.findById(alumnoId)).thenReturn(Optional.of(alumno));
		when(alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, Deporte.TAEKWONDO.name()))
				.thenReturn(Optional.of(alumnoDeporte));
		when(productoRepository.findFirstByConcepto("MENSUALIDAD")).thenReturn(Optional.of(productoMensualidad));
		when(productoRepository.findFirstByConcepto("TARIFA COMPETIDOR TAEKWONDO"))
				.thenReturn(Optional.of(productoTarifa));
		when(productoAlumnoRepository.save(any(ProductoAlumno.class))).thenAnswer(invocation -> invocation.getArgument(0));

		productoAlumnoService.cargarMensualidadIndividualPorDeporte(
				alumnoId,
				"TAEKWONDO",
				"2026-02",
				false,
				fechaManual);

		ArgumentCaptor<ProductoAlumno> captor = ArgumentCaptor.forClass(ProductoAlumno.class);
		verify(productoAlumnoRepository, times(2)).save(captor.capture());
		List<ProductoAlumno> guardados = captor.getAllValues();
		assertEquals(2, guardados.size());
		assertEquals(fechaEsperada, guardados.get(0).getFechaAsignacion());
		assertEquals(fechaEsperada, guardados.get(1).getFechaAsignacion());
	}

	@Test
	void cargarMensualidadIndividualPorDeporte_usaSoloLaTarifaDelDeporte() {
		Long alumnoId = 2L;
		Alumno alumno = new Alumno();
		alumno.setId(alumnoId);
		alumno.setNombre("Alumno");
		alumno.setApellidos("Tarifa");
		alumno.setProductosAlumno(new ArrayList<>());

		AlumnoDeporte kickboxing = new AlumnoDeporte();
		kickboxing.setAlumno(alumno);
		kickboxing.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.KICKBOXING.name()));
		kickboxing.setActivo(true);
		kickboxing.setCompetidor(false);
		kickboxing.setCuantiaTarifa(42.0);

		Producto productoMensualidad = new Producto();
		productoMensualidad.setId(100L);
		productoMensualidad.setConcepto("MENSUALIDAD");
		productoMensualidad.setPrecio(30.0);

		when(alumnoRepository.findById(alumnoId)).thenReturn(Optional.of(alumno));
		when(alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, Deporte.KICKBOXING.name()))
				.thenReturn(Optional.of(kickboxing));
		when(productoRepository.findFirstByConcepto("MENSUALIDAD")).thenReturn(Optional.of(productoMensualidad));
		when(productoAlumnoRepository.save(any(ProductoAlumno.class))).thenAnswer(invocation -> invocation.getArgument(0));

		productoAlumnoService.cargarMensualidadIndividualPorDeporte(alumnoId, "KICKBOXING", "2026-02", false,
				LocalDate.of(2026, 2, 1));

		ArgumentCaptor<ProductoAlumno> captor = ArgumentCaptor.forClass(ProductoAlumno.class);
		verify(productoAlumnoRepository).save(captor.capture());
		assertEquals(42.0, captor.getValue().getPrecio());
		assertEquals(kickboxing, captor.getValue().getAlumnoDeporte());
	}

	// ----- Licencias: la parte proporcional es solo del año en curso y desde el 1 de septiembre (26/12/2026)

	/** Hoy (instante, con el cambio de día en Madrid), año que se carga y si toca la parte proporcional. */
	private static final String CASOS_DE_LICENCIA = """
			2026-12-26T10:00:00Z | 2026 | true
			2026-12-26T10:00:00Z | 2027 | false
			2026-12-26T10:00:00Z | 2025 | false
			2026-03-10T10:00:00Z | 2026 | false
			2026-08-31T21:59:59Z | 2026 | false
			2026-08-31T22:00:00Z | 2026 | true
			2026-08-31T22:00:00Z | 2027 | false
			2026-12-31T22:59:59Z | 2027 | false
			2026-12-31T23:00:00Z | 2027 | false
			""";

	@ParameterizedTest
	@CsvSource(delimiter = '|', textBlock = CASOS_DE_LICENCIA)
	void licenciasGenerales_proporcionalSoloEnElAnoEnCursoDesdeSeptiembre(String hoy, int ano, boolean proporcional) {
		List<AlumnoDeporte> inscripciones = prepararLicencias(hoy);
		when(alumnoDeporteRepository.findActivosByDeporteIn(any())).thenReturn(inscripciones);

		productoAlumnoService.cargarLicenciasGenerales(ano, "TODOS", LocalDate.of(2027, 1, 1));

		comprobarLicencias(ano, proporcional);
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', textBlock = CASOS_DE_LICENCIA)
	void licenciaIndividual_proporcionalSoloEnElAnoEnCursoDesdeSeptiembre(String hoy, int ano, boolean proporcional) {
		List<AlumnoDeporte> inscripciones = prepararLicencias(hoy);
		when(alumnoRepository.findById(10L)).thenReturn(Optional.of(inscripciones.get(0).getAlumno()));
		when(alumnoDeporteRepository.findByAlumnoId(10L)).thenReturn(inscripciones);

		productoAlumnoService.cargarLicenciaIndividual(10L, ano, "TODOS", false, LocalDate.of(2027, 1, 1));

		comprobarLicencias(ano, proporcional);
	}

	/** Fija «hoy» y deja un alumno infantil con taekwondo y kickboxing, y los productos de licencia del catálogo. */
	private List<AlumnoDeporte> prepararLicencias(String hoy) {
		org.springframework.test.util.ReflectionTestUtils.setField(productoAlumnoService, "reloj",
				Clock.fixed(Instant.parse(hoy), ZoneId.of("UTC")));
		productoDeLicencia("LICENCIA FEDERATIVA TAEKWONDO INFANTIL", 40.0);
		productoDeLicencia("PARTE PROPORCIONAL LICENCIA FEDERATIVA TAEKWONDO INFANTIL", 25.0);
		productoDeLicencia("LICENCIA FEDERATIVA KICKBOXING INFANTIL", 31.0);
		Alumno alumno = new Alumno();
		alumno.setId(10L);
		alumno.setActivo(true);
		alumno.setFechaNacimiento(Date.from(LocalDate.of(2019, 5, 5).atTime(12, 0).atZone(ZoneId.of("UTC")).toInstant()));
		when(productoAlumnoRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
		return List.of(inscripcionActiva(alumno, Deporte.TAEKWONDO), inscripcionActiva(alumno, Deporte.KICKBOXING));
	}

	private void productoDeLicencia(String concepto, double precio) {
		Producto producto = new Producto();
		producto.setConcepto(concepto);
		producto.setPrecio(precio);
		org.mockito.Mockito.lenient().when(productoRepository.findFirstByConcepto(concepto))
				.thenReturn(Optional.of(producto));
	}

	private static AlumnoDeporte inscripcionActiva(Alumno alumno, Deporte deporte) {
		AlumnoDeporte inscripcion = new AlumnoDeporte();
		inscripcion.setAlumno(alumno);
		inscripcion.setActivo(true);
		inscripcion.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(deporte.name()));
		return inscripcion;
	}

	/** Concepto, producto y precio de las dos licencias. Kickboxing no tiene producto proporcional: solo cambia el periodo. */
	private void comprobarLicencias(int ano, boolean proporcional) {
		ArgumentCaptor<ProductoAlumno> captor = ArgumentCaptor.forClass(ProductoAlumno.class);
		verify(productoAlumnoRepository, times(2)).save(captor.capture());
		String periodo = " DEL " + (proporcional ? "01/09/" : "01/01/") + ano + " AL 31/12/" + ano;
		String taekwondo = (proporcional ? "PARTE PROPORCIONAL " : "") + "LICENCIA FEDERATIVA TAEKWONDO INFANTIL";
		ProductoAlumno cargoTaekwondo = captor.getAllValues().get(0);
		assertEquals(taekwondo + periodo, cargoTaekwondo.getConcepto());
		assertEquals(taekwondo, cargoTaekwondo.getProducto().getConcepto());
		assertEquals(proporcional ? 25.0 : 40.0, cargoTaekwondo.getPrecio());
		assertFalse(cargoTaekwondo.getPagado());
		ProductoAlumno cargoKickboxing = captor.getAllValues().get(1);
		assertEquals("LICENCIA FEDERATIVA KICKBOXING INFANTIL" + periodo, cargoKickboxing.getConcepto());
		assertEquals(31.0, cargoKickboxing.getPrecio());
	}

	// ----- Renovar licencia: una por alumno y año natural (30/12/2026)

	private static final Date LICENCIA_ANTERIOR = new Date(1_000_000_000_000L);

	/** La segunda del mismo mes: la primera guarda un cargo, su cobro y la fecha; la segunda, nada. */
	@Test
	void renovarLicencia_dosVecesElMismoMes_rechazaLaSegunda() {
		List<String> conceptos = new ArrayList<>();
		AlumnoDeporte inscripcion = prepararRenovacion(conceptos);

		ProductoAlumnoDTO primera = productoAlumnoService.renovarLicencia(10L);

		assertEquals(77L, primera.getId());
		assertEquals(1, conceptos.size());
		assertEquals(primera.getConcepto(), conceptos.get(0));
		assertNotEquals(LICENCIA_ANTERIOR, inscripcion.getFechaLicencia());
		verify(cobros).registrar(any(), any(), any(), any());
		verify(alumnoDeporteRepository).save(inscripcion);

		inscripcion.setFechaLicencia(LICENCIA_ANTERIOR);
		comprobarRenovacionRechazada();
		assertEquals(LICENCIA_ANTERIOR, inscripcion.getFechaLicencia());
		verify(productoAlumnoRepository).save(any());
		verify(cobros).registrar(any(), any(), any(), any());
		verify(alumnoDeporteRepository).save(any());
	}

	/** Otro mes, otra variante, otra disciplina, minúsculas o espacios: sigue siendo la renovación del año. */
	@ParameterizedTest
	@ValueSource(strings = { "RENOVACION LICENCIA FEDERATIVA TAEKWONDO INFANTIL ENERO ",
			"RENOVACION PARTE PROPORCIONAL LICENCIA FEDERATIVA TAEKWONDO INFANTIL DICIEMBRE ",
			"RENOVACION LICENCIA FEDERATIVA KICKBOXING ADULTO MARZO ", "  Renovacion licencia abril " })
	void renovarLicencia_yaRenovadaEsteAno_noGuardaNada(String concepto) {
		AlumnoDeporte inscripcion = prepararRenovacion(
				new ArrayList<>(List.of(concepto + LocalDate.now().getYear() + (concepto.startsWith(" ") ? " " : ""))));

		comprobarRenovacionRechazada();

		assertEquals(LICENCIA_ANTERIOR, inscripcion.getFechaLicencia());
		verify(productoAlumnoRepository, never()).save(any());
		verify(cobros, never()).registrar(any(), any(), any(), any());
		verify(alumnoDeporteRepository, never()).save(any());
	}

	/** Ni la renovación del año anterior ni las licencias de este año que no son una renovación la impiden. */
	@Test
	void renovarLicencia_conLaDelAnoAnteriorYOtrasLicenciasDeEste_renueva() {
		int ano = LocalDate.now().getYear();
		List<String> conceptos = new ArrayList<>(List.of(
				"RENOVACION LICENCIA FEDERATIVA TAEKWONDO INFANTIL DICIEMBRE " + (ano - 1),
				"ALTA LICENCIA FEDERATIVA ENERO " + ano,
				"LICENCIA FEDERATIVA TAEKWONDO INFANTIL DEL 01/01/" + ano + " AL 31/12/" + ano));
		AlumnoDeporte inscripcion = prepararRenovacion(conceptos);

		productoAlumnoService.renovarLicencia(10L);

		assertEquals(4, conceptos.size());
		assertNotEquals(LICENCIA_ANTERIOR, inscripcion.getFechaLicencia());
		verify(cobros).registrar(any(), any(), any(), any());
	}

	private void comprobarRenovacionRechazada() {
		IllegalStateException error = assertThrows(IllegalStateException.class,
				() -> productoAlumnoService.renovarLicencia(10L));
		assertEquals("El alumno ya tiene renovada la licencia de " + LocalDate.now().getYear() + ".", error.getMessage());
	}

	/** Un alumno infantil con licencia de taekwondo; {@code conceptos}, los de sus cargos, crece con cada cargo guardado. */
	private AlumnoDeporte prepararRenovacion(List<String> conceptos) {
		productoDeLicencia("LICENCIA FEDERATIVA TAEKWONDO INFANTIL", 40.0);
		productoDeLicencia("PARTE PROPORCIONAL LICENCIA FEDERATIVA TAEKWONDO INFANTIL", 25.0);
		Alumno alumno = new Alumno();
		alumno.setId(10L);
		alumno.setActivo(true);
		alumno.setFechaNacimiento(
				Date.from(LocalDate.now().minusYears(8).atTime(12, 0).atZone(ZoneId.of("UTC")).toInstant()));
		AlumnoDeporte inscripcion = inscripcionActiva(alumno, Deporte.TAEKWONDO);
		inscripcion.setTieneLicencia(true);
		inscripcion.setFechaLicencia(LICENCIA_ANTERIOR);
		alumno.setDeportes(new ArrayList<>(List.of(inscripcion)));
		when(alumnoRepository.findById(10L)).thenReturn(Optional.of(alumno));
		org.mockito.Mockito.lenient().when(productoAlumnoRepository.conceptosDelAlumno(10L)).thenReturn(conceptos);
		org.mockito.Mockito.lenient().when(productoAlumnoRepository.save(any())).thenAnswer(invocation -> {
			ProductoAlumno cargo = invocation.getArgument(0);
			cargo.setId(77L);
			conceptos.add(cargo.getConcepto());
			return cargo;
		});
		return inscripcion;
	}

	@Test
	void resolverFechaAsignacion_conNullDevuelveFechaActual() throws Exception {
		Method method = ProductoAlumnoServiceImpl.class.getDeclaredMethod("resolverFechaAsignacion", LocalDate.class);
		method.setAccessible(true);
		Date resultado = (Date) method.invoke(productoAlumnoService, new Object[] { null });
		assertNotNull(resultado);
	}
}
