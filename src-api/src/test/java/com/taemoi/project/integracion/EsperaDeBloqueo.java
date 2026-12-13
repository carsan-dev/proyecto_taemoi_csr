package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.fail;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/**
 * Espera a que MySQL tenga transacciones esperando un bloqueo de fila, sin dormir un tiempo fijo. Mira
 * {@code performance_schema.data_lock_waits} con root, en una conexión aparte, como {@code RallasIntegrationTest}:
 * {@code information_schema.innodb_trx} es una caché que no se refresca si se lee cada menos de 0,1 s.
 */
final class EsperaDeBloqueo {

	private EsperaDeBloqueo() {
	}

	/**
	 * Vuelve cuando hay {@code cuantas} transacciones distintas esperando. Falla si alguna de las tareas, que son las que
	 * tienen que esperar, termina antes.
	 */
	static void deTransacciones(int cuantas, Future<?>... tareas) throws Exception {
		long limite = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
		try (Connection root = DriverManager.getConnection(MySqlIntegrationTest.MYSQL.getJdbcUrl(), "root",
				MySqlIntegrationTest.MYSQL.getPassword()); Statement consulta = root.createStatement()) {
			while (System.nanoTime() < limite) {
				try (ResultSet fila = consulta.executeQuery(
						"SELECT COUNT(DISTINCT REQUESTING_ENGINE_TRANSACTION_ID) FROM performance_schema.data_lock_waits")) {
					fila.next();
					if (fila.getInt(1) >= cuantas) {
						return;
					}
				}
				for (Future<?> tarea : tareas) {
					if (tarea.isDone()) {
						fail("Terminó sin esperar el bloqueo de la fila: " + tarea.get());
					}
				}
			}
		}
		fail("No llegaron a esperar " + cuantas + " transacciones.");
	}
}
