package com.taemoi.project.servicios;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Date;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.taemoi.project.services.FichaBloqueadaDePrueba;
import com.taemoi.project.acceso.GestionPorSede;
import com.taemoi.project.dtos.AlumnoDTO;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.Imagen;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.ImagenRepository;
import com.taemoi.project.services.ImagenService;
import com.taemoi.project.services.TutorService;
import com.taemoi.project.services.impl.AlumnoServiceImpl;
import com.taemoi.project.utils.DocumentoSecurityUtils;

/**
 * Cambiar la foto al editar un alumno: la foto anterior solo se borra del disco cuando el cambio está confirmado, y
 * la nueva, si se deshizo. Si la nueva no vale (HEIC, no es una imagen), el alumno conserva la suya, en disco y en base de datos.
 * Al eliminarlo o anonimizarlo, igual: si se deshace, el alumno sigue con su foto en el disco.
 */
@ExtendWith(MockitoExtension.class)
class AlumnoServiceImplFotoTest {

	private static final long ALUMNO_ID = 41L;

	@Mock
	private AlumnoRepository alumnoRepository;

	@Mock
	private ImagenRepository imagenRepository;

	@Mock
	private ImagenService imagenService;

	@Mock
	private TutorService tutorService;

	@Mock
	private GestionPorSede gestionPorSede;

	/** Pieza E10-2: sin filas en usuario_alumno (lista vacía), la ficha no tiene cuenta. */
	@Mock
	private com.taemoi.project.services.VinculoFamiliaService vinculoFamiliaService;

	// Lo demás que se toca al eliminar o anonimizar: vacío (sin cargos, inscripciones, pagos ni cuentas).

	@Mock
	private com.taemoi.project.repositories.ProductoAlumnoRepository productoAlumnoRepository;

	@Mock
	private com.taemoi.project.repositories.AlumnoConvocatoriaRepository alumnoConvocatoriaRepository;

	@Mock
	private com.taemoi.project.repositories.AlumnoDeporteRepository alumnoDeporteRepository;

	@Mock
	private com.taemoi.project.repositories.ConsentimientoRepository consentimientoRepository;

	@Mock
	private com.taemoi.project.repositories.TutorRepository tutorRepository;

	@Mock
	private com.taemoi.project.repositories.AlumnoSaludRepository alumnoSaludRepository;

	@Mock
	private com.taemoi.project.repositories.PreinscripcionRepository preinscripcionRepository;

	@Mock
	private com.taemoi.project.repositories.AlumnoRetoDiarioLogRepository alumnoRetoDiarioLogRepository;

	@Mock
	private com.taemoi.project.repositories.RegistroPendienteRepository registroPendienteRepository;

	@Mock
	private com.taemoi.project.repositories.AsistenciaAlumnoRepository asistenciaAlumnoRepository;

	@Mock
	private com.taemoi.project.repositories.AscensoGradoRepository ascensoGradoRepository;

	@Mock
	private com.taemoi.project.repositories.CelebracionVistaRepository celebracionVistaRepository;

	@Mock
	private com.taemoi.project.repositories.UsuarioAlumnoRepository usuarioAlumnoRepository;

	@Mock
	private com.taemoi.project.services.CobroService cobros;

	@Mock
	private com.taemoi.project.services.ResumenCargosAlumnoService resumenCargosAlumnoService;

	@Mock
	private com.taemoi.project.services.ProductoAlumnoService productoAlumnoService;

	@InjectMocks
	private AlumnoServiceImpl alumnoService;

	private final Imagen anterior = new Imagen("vieja.webp", "image/webp", "/imagenes/org-1/alumnos/vieja.webp",
			"org-1/alumnos/vieja.webp");
	private final Imagen nueva = new Imagen("nueva.webp", "image/webp", "/imagenes/org-1/alumnos/nueva.webp",
			"org-1/alumnos/nueva.webp");
	private final MockMultipartFile jpg = new MockMultipartFile("file", "foto.jpg", "image/jpeg", new byte[] { 1, 2 });

	@BeforeEach
	void enTransaccion() {
		TransactionSynchronizationManager.initSynchronization();
	}

	@AfterEach
	void finDeLaTransaccion() {
		TransactionSynchronizationManager.clearSynchronization();
	}

	@Test
	void fotoNuevaNoValidaNoBorraLaAnterior() throws Exception {
		MockMultipartFile heic = new MockMultipartFile("file", "IMG_0001.HEIC", "image/heic", new byte[] { 1, 2 });
		when(imagenService.guardarImagen(heic))
				.thenThrow(new IllegalArgumentException(DocumentoSecurityUtils.MENSAJE_HEIC));

		IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
				() -> alumnoService.actualizarAlumno(ALUMNO_ID, new AlumnoDTO(), new Date(), heic));

		assertEquals(DocumentoSecurityUtils.MENSAJE_HEIC, error.getMessage());
		verify(imagenService, never()).eliminarImagenDeSistema(any());
		verify(imagenRepository, never()).delete(any());
		// La foto se procesa antes de bloquear la ficha: si no vale, la ficha ni se lee.
		verifyNoInteractions(alumnoRepository);
	}

	@Test
	void laFotoAnteriorSeBorraDelDiscoSoloConElCambioConfirmado() throws Exception {
		Alumno alumno = alumnoConFoto(anterior);
		when(imagenService.guardarImagen(jpg)).thenReturn(nueva);
		when(alumnoRepository.save(alumno)).thenReturn(alumno);

		alumnoService.actualizarAlumno(ALUMNO_ID, new AlumnoDTO(), new Date(), jpg);

		InOrder orden = inOrder(imagenService, alumnoRepository, imagenRepository);
		orden.verify(imagenService).guardarImagen(jpg);
		orden.verify(alumnoRepository).bloquearEstadoDeSede(ALUMNO_ID);
		orden.verify(imagenRepository).delete(anterior);
		orden.verify(alumnoRepository).save(alumno);
		orden.verify(alumnoRepository).flush();
		verify(imagenService, never()).eliminarImagenDeSistema(any());
		assertSame(nueva, alumno.getFotoAlumno());

		acabar(TransactionSynchronization.STATUS_COMMITTED);
		verify(imagenService).eliminarImagenDeSistema(anterior);
		verify(imagenService, never()).eliminarImagenDeSistema(nueva);
	}

	@Test
	void siNoSePuedeBorrarElFicheroAnterior_elCambioYaEstaHecho() throws Exception {
		Alumno alumno = alumnoConFoto(anterior);
		when(imagenService.guardarImagen(jpg)).thenReturn(nueva);
		doThrow(new RuntimeException("Error al eliminar el archivo de imagen")).when(imagenService)
				.eliminarImagenDeSistema(anterior);

		alumnoService.actualizarAlumno(ALUMNO_ID, new AlumnoDTO(), new Date(), jpg);

		assertDoesNotThrow(() -> acabar(TransactionSynchronization.STATUS_COMMITTED));
		verify(imagenService, never()).eliminarImagenDeSistema(nueva);
		assertSame(nueva, alumno.getFotoAlumno());
	}

	@Test
	void siFallaElGuardado_seBorraLaNueva_sigueLaAnterior_ySeConservaElError() throws Exception {
		alumnoConFoto(anterior);
		when(imagenService.guardarImagen(jpg)).thenReturn(nueva);
		RuntimeException fallo = new RuntimeException("no se pudo guardar");
		doThrow(fallo).when(alumnoRepository).flush();
		doThrow(new RuntimeException("tampoco")).when(imagenService).eliminarImagenDeSistema(nueva);

		RuntimeException error = assertThrows(RuntimeException.class,
				() -> alumnoService.actualizarAlumno(ALUMNO_ID, new AlumnoDTO(), new Date(), jpg));

		assertSame(fallo, error);
		assertDoesNotThrow(() -> acabar(TransactionSynchronization.STATUS_ROLLED_BACK));
		verify(imagenService).eliminarImagenDeSistema(nueva);
		verify(imagenService, never()).eliminarImagenDeSistema(anterior);
	}

	/** Se cortó la conexión al confirmar: la ficha puede apuntar a cualquiera de las dos. */
	@Test
	void siNoSeSabeSiSeConfirmo_noSeBorraNinguna() throws Exception {
		alumnoConFoto(anterior);
		when(imagenService.guardarImagen(jpg)).thenReturn(nueva);

		alumnoService.actualizarAlumno(ALUMNO_ID, new AlumnoDTO(), new Date(), jpg);

		acabar(TransactionSynchronization.STATUS_UNKNOWN);
		verify(imagenService, never()).eliminarImagenDeSistema(any());
	}

	@Test
	void quitarLaFoto_borraElFicheroSoloConElCambioConfirmado() {
		Alumno alumno = alumnoConFoto(anterior);

		alumnoService.eliminarImagenAlumno(ALUMNO_ID);

		assertNull(alumno.getFotoAlumno());
		verify(imagenRepository).delete(anterior);
		verify(imagenService, never()).eliminarImagenDeSistema(any());
		acabar(TransactionSynchronization.STATUS_COMMITTED);
		verify(imagenService).eliminarImagenDeSistema(anterior);
	}

	@Test
	void eliminarAlAlumno_borraElFicheroSoloConElCambioConfirmado() {
		Alumno alumno = alumnoParaEliminar(anterior);

		assertTrue(alumnoService.eliminarAlumno(ALUMNO_ID));

		verify(imagenRepository).delete(anterior);
		verify(alumnoRepository).delete(alumno);
		verify(imagenService, never()).eliminarImagenDeSistema(any());
		acabar(TransactionSynchronization.STATUS_COMMITTED);
		verify(imagenService).eliminarImagenDeSistema(anterior);
	}

	@Test
	void siSeDeshaceEliminarAlAlumno_suFotoSigueEnElDisco() {
		Alumno alumno = alumnoParaEliminar(anterior);
		RuntimeException fallo = new RuntimeException("no se pudo eliminar");
		doThrow(fallo).when(alumnoRepository).delete(alumno);

		assertSame(fallo, assertThrows(RuntimeException.class, () -> alumnoService.eliminarAlumno(ALUMNO_ID)));

		acabar(TransactionSynchronization.STATUS_ROLLED_BACK);
		verify(imagenService, never()).eliminarImagenDeSistema(any());
	}

	@Test
	void anonimizarAlAlumno_borraElFicheroSoloConElCambioConfirmado() {
		Alumno alumno = alumnoConFoto(anterior);

		assertTrue(alumnoService.anonimizarAlumno(ALUMNO_ID));

		assertNull(alumno.getFotoAlumno());
		verify(imagenRepository).delete(anterior);
		verify(alumnoRepository).save(alumno);
		verify(imagenService, never()).eliminarImagenDeSistema(any());
		acabar(TransactionSynchronization.STATUS_COMMITTED);
		verify(imagenService).eliminarImagenDeSistema(anterior);
	}

	@Test
	void siSeDeshaceAnonimizarAlAlumno_suFotoSigueEnElDisco() {
		Alumno alumno = alumnoConFoto(anterior);
		RuntimeException fallo = new RuntimeException("no se pudo anonimizar");
		when(alumnoRepository.save(alumno)).thenThrow(fallo);

		assertSame(fallo, assertThrows(RuntimeException.class, () -> alumnoService.anonimizarAlumno(ALUMNO_ID)));

		acabar(TransactionSynchronization.STATUS_ROLLED_BACK);
		verify(imagenService, never()).eliminarImagenDeSistema(any());
	}

	/** Lo que hace la transacción al terminar. */
	private static void acabar(int estado) {
		TransactionSynchronizationManager.getSynchronizations().forEach(s -> s.afterCompletion(estado));
	}

	/** Al eliminar, la ficha se lee después de bloquearla y de borrar sus cargos. */
	private Alumno alumnoParaEliminar(Imagen foto) {
		Alumno alumno = new Alumno();
		alumno.setId(ALUMNO_ID);
		alumno.setFotoAlumno(foto);
		when(alumnoRepository.bloquearEstadoDeSede(ALUMNO_ID))
				.thenReturn(Optional.of(mock(AlumnoRepository.EstadoSedeAlumno.class)));
		when(alumnoRepository.findById(ALUMNO_ID)).thenReturn(Optional.of(alumno));
		return alumno;
	}

	private Alumno alumnoConFoto(Imagen foto) {
		Alumno alumno = new Alumno();
		alumno.setId(ALUMNO_ID);
		alumno.setNombre("Prueba");
		alumno.setFotoAlumno(foto);
		FichaBloqueadaDePrueba.es(alumnoRepository, ALUMNO_ID, alumno);
		return alumno;
	}
}
