package com.taemoi.project.repositories;

import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;

import org.hibernate.Hibernate;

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
 */
public class AlumnoBloqueoRepositoryImpl implements AlumnoBloqueoRepository {

	@PersistenceContext
	private EntityManager entityManager;

	@Override
	public Optional<Alumno> releerBloqueado(Long id) {
		Optional<Alumno> alumno = entityManager.createQuery("SELECT a FROM Alumno a WHERE a.id = :id", Alumno.class)
				.setParameter("id", id).getResultList().stream().findFirst();
		alumno.ifPresent(ficha -> {
			Set<Long> documentos = idsDe(ficha.getDocumentos(), "SELECT d.id FROM Documento d WHERE d.alumno.id = :id", id);
			Set<Long> disciplinas = idsDe(ficha.getDeportes(), "SELECT d.id FROM AlumnoDeporte d WHERE d.alumno.id = :id",
					id);
			// Solo en memoria y sin más consultas hasta el refresco, que vuelve a leer la foto y las listas: una consulta
			// entre medias guardaría esto en la base.
			ficha.setFotoAlumno(null);
			soltarLosBorrados(ficha.getDocumentos(), Documento::getId, documentos);
			soltarLosBorrados(ficha.getDeportes(), AlumnoDeporte::getId, disciplinas);
			entityManager.refresh(ficha);
		});
		return alumno;
	}

	/** Los ids que siguen en la base, si la sesión ya tiene cargada la lista; si no, no hace falta consultarlos. */
	private Set<Long> idsDe(List<?> cargados, String consulta, Long alumnoId) {
		return Hibernate.isInitialized(cargados)
				? new HashSet<>(entityManager.createQuery(consulta, Long.class).setParameter("id", alumnoId).getResultList())
				: Set.of();
	}

	private static <T> void soltarLosBorrados(List<T> cargados, Function<T, Long> idDe, Set<Long> siguen) {
		if (Hibernate.isInitialized(cargados)) {
			cargados.removeIf(cargado -> !siguen.contains(idDe.apply(cargado)));
		}
	}

	@Override
	public void bloquearYReleerDisciplinas(Long alumnoId) {
		List<Long> ids = entityManager
				.createQuery("SELECT d.id FROM AlumnoDeporte d WHERE d.alumno.id = :id ORDER BY d.id", Long.class)
				.setParameter("id", alumnoId).getResultList();
		for (Long id : ids) {
			// La consulta con bloqueo no refresca la que la sesión ya tuviera; si ya no existe, no devuelve nada.
			entityManager.createQuery("SELECT d FROM AlumnoDeporte d WHERE d.id = :id", AlumnoDeporte.class)
					.setParameter("id", id).setLockMode(LockModeType.PESSIMISTIC_WRITE).getResultList()
					.forEach(entityManager::refresh);
		}
	}
}
