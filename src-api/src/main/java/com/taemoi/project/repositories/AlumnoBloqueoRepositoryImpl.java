package com.taemoi.project.repositories;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.hibernate.Hibernate;
import org.hibernate.engine.spi.SessionImplementor;

import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.Documento;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;

/**
 * La consulta filtra por la escuela activa ({@code @TenantId}) y solo se refresca lo que devuelve. El refresco va SIN modo de
 * bloqueo: la fila ya es de esta transacción, y con él Hibernate añade {@code FOR UPDATE} a una consulta que une también
 * documentos, disciplinas, categorías y grados, y los dejaría bloqueados después del alumno (interbloqueo con la baja).
 *
 * <p>Refrescar va en cascada a lo que cuelga de la ficha (foto, documentos, disciplinas y las inscripciones de estas) y lo
 * relee fila a fila ANTES que la propia ficha: si otra persona borró una, {@code UnresolvableObjectException}. Por eso antes
 * se saca todo de la sesión: la cascada no encuentra nada que releer y la ficha carga de cero lo que haya. La instancia de
 * {@code Alumno} es la misma, así que quien ya la tuviera en la petición ve la releída.
 */
public class AlumnoBloqueoRepositoryImpl implements AlumnoBloqueoRepository {

	@PersistenceContext
	private EntityManager entityManager;

	@Override
	public Optional<Alumno> releerBloqueado(Long id) {
		// Lo que la propia operación hubiera cambiado ya se guarda; al sacarlo de la sesión se perdería.
		entityManager.flush();
		Optional<Alumno> alumno = entityManager.createQuery("SELECT a FROM Alumno a WHERE a.id = :id", Alumno.class)
				.setParameter("id", id).getResultList().stream().findFirst();
		alumno.ifPresent(this::refrescarDeCero);
		return alumno;
	}

	/**
	 * Solo en memoria hasta el refresco, que descarta los cambios de la ficha y de sus listas: una consulta entre medias los
	 * guardaría, y vaciar una lista con {@code orphanRemoval} borraría sus filas.
	 */
	private void refrescarDeCero(Alumno ficha) {
		loQueCuelgaDe(ficha).forEach(entityManager::detach);
		if (ficha.getFotoAlumno() != null) {
			entityManager.detach(ficha.getFotoAlumno());
			ficha.setFotoAlumno(null);
		}
		vaciar(ficha.getDocumentos());
		vaciar(ficha.getDeportes());
		entityManager.refresh(ficha);
	}

	/**
	 * Sus documentos y disciplinas que la sesión tenga cargados, estén o no en las listas de la ficha. Las inscripciones salen
	 * con su disciplina ({@code CascadeType.DETACH}).
	 */
	private List<Object> loQueCuelgaDe(Alumno ficha) {
		List<Object> cargados = new ArrayList<>();
		entityManager.unwrap(SessionImplementor.class).getPersistenceContext().managedEntitiesIterator()
				.forEachRemaining(entidad -> {
					if (entidad instanceof Documento documento && esDe(ficha, documento.getAlumno())
							|| entidad instanceof AlumnoDeporte disciplina && esDe(ficha, disciplina.getAlumno())) {
						cargados.add(entidad);
					}
				});
		return cargados;
	}

	/** Por id: el alumno puede ser un proxy sin cargar, y preguntarle el id no lo carga. */
	private static boolean esDe(Alumno ficha, Alumno otro) {
		return otro != null && ficha.getId().equals(otro.getId());
	}

	private static void vaciar(List<?> lista) {
		if (Hibernate.isInitialized(lista)) {
			lista.clear();
		}
	}

	@Override
	public void bloquearDisciplinas(Long alumnoId) {
		List<Long> ids = entityManager
				.createQuery("SELECT d.id FROM AlumnoDeporte d WHERE d.alumno.id = :id ORDER BY d.id", Long.class)
				.setParameter("id", alumnoId).getResultList();
		for (Long id : ids) {
			// Solo el id, sin cargar la entidad: si ya no existe, no bloquea nada.
			entityManager.createQuery("SELECT d.id FROM AlumnoDeporte d WHERE d.id = :id", Long.class).setParameter("id", id)
					.setLockMode(LockModeType.PESSIMISTIC_WRITE).getResultList();
		}
	}
}
