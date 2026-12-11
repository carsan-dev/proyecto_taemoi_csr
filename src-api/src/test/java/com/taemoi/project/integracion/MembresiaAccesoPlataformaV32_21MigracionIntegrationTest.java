package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import javax.sql.DataSource;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

/**
 * V32_21 (fase 4, «Darme acceso»): {@code membresia.acceso_plataforma}, BOOLEAN NOT NULL DEFAULT FALSE. El relleno marca
 * solo las membresías PROPIETARIO cuya PRIMERA fila de registro en su escuela es un «Darme acceso» que la creó o la
 * reactivó ({@code PLATAFORMA ACCESO_DADO|ACCESO_REACTIVADO usuario=#id}, sin {@code sinCambios=SI}). Una membresía
 * real (alta, invitación, gestión de miembros o sembrada sin registro) que después recibe un «Darme acceso» sin cambios
 * o reactivado no se marca. Ninguna otra fila ni columna cambia (la organización 1 byte a byte, salvo la columna nueva a
 * FALSE) y repetir el script no hace nada. Datos inventados.
 */
@Tag("migracion")
class MembresiaAccesoPlataformaV32_21MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_21_it";
	private static final String ESQUEMA_FORMATOS = "taemoi_v32_21_formatos_it";
	private static final String V32_21 = "db/migration/V32_21__membresia_acceso_plataforma.sql";

	@Test
	void columnaNueva_rellenoSoloDeLasCreadasOReactivadasPorDarmeAcceso_yRepetirNoCambiaNada() throws Exception {
		DataSource fuente = recrear(ESQUEMA);
		JdbcTemplate f = new JdbcTemplate(fuente);
		flyway(fuente, "32.20").migrate();

		long org = nuevaOrganizacion(f, "sierra-v32-21");
		long otra = nuevaOrganizacion(f, "otra-v32-21");

		// 1. El superadmin sin membresía: «Darme acceso» la crea → marcada.
		long creada = cuenta(f, "creada");
		long mCreada = membresia(f, creada, org, "PROPIETARIO", true);
		evento(f, org, "2026-12-01 10:00:00", "plataforma", "PLATAFORMA ACCESO_DADO usuario=#" + creada);
		// Repetir después (sinCambios) no la desmarca.
		evento(f, org, "2026-12-01 10:05:00", "plataforma", "PLATAFORMA ACCESO_DADO usuario=#" + creada + " sinCambios=SI");

		// 2. Propietario real del alta de la escuela → sin marca.
		long real = cuenta(f, "real");
		long mReal = membresia(f, real, org, "PROPIETARIO", true);
		evento(f, org, "2026-11-01 10:00:00", "miembros", "MIEMBROS ROL_DADO usuario=#" + real + " rol=PROPIETARIO");

		// 3. Propietario real (invitado) que luego pulsa «Darme acceso» (ya lo tenía: sinCambios) → sin marca.
		long realYaTenia = cuenta(f, "ya-tenia");
		long mRealYaTenia = membresia(f, realYaTenia, org, "PROPIETARIO", true);
		evento(f, org, "2026-11-02 10:00:00", "miembros",
				"MIEMBROS MIEMBRO_INVITADO usuario=#" + realYaTenia + " rol=PROPIETARIO");
		evento(f, org, "2026-12-02 10:00:00", "plataforma",
				"PLATAFORMA ACCESO_DADO usuario=#" + realYaTenia + " sinCambios=SI");

		// 3 bis. Real sembrado sin ninguna fila de registro (como V20) que pulsa «Darme acceso» sin cambios → sin marca.
		long sembrado = cuenta(f, "sembrado");
		long mSembrado = membresia(f, sembrado, org, "PROPIETARIO", true);
		evento(f, org, "2026-12-02 11:00:00", "plataforma",
				"PLATAFORMA ACCESO_DADO usuario=#" + sembrado + " sinCambios=SI");

		// 4. Ambiguo: propietario real que se quitó y luego «Darme acceso» lo reactiva → sin marca (la primera fila es
		// la de la gestión de miembros).
		long realReactivado = cuenta(f, "real-reactivado");
		long mRealReactivado = membresia(f, realReactivado, org, "PROPIETARIO", true);
		evento(f, org, "2026-11-03 10:00:00", "miembros",
				"MIEMBROS ROL_DADO usuario=#" + realReactivado + " rol=PROPIETARIO");
		evento(f, org, "2026-11-04 10:00:00", "miembros",
				"MIEMBROS ROL_QUITADO usuario=#" + realReactivado + " rol=PROPIETARIO");
		evento(f, org, "2026-12-03 10:00:00", "plataforma",
				"PLATAFORMA ACCESO_REACTIVADO usuario=#" + realReactivado);

		// 5. «Darme acceso» la creó, otro propietario se la quitó y «Darme acceso» la reactivó → marcada.
		long plataformaReactivada = cuenta(f, "plat-reactivada");
		long mPlataformaReactivada = membresia(f, plataformaReactivada, org, "PROPIETARIO", true);
		evento(f, org, "2026-12-04 10:00:00", "plataforma", "PLATAFORMA ACCESO_DADO usuario=#" + plataformaReactivada);
		evento(f, org, "2026-12-04 11:00:00", "miembros",
				"MIEMBROS ROL_QUITADO usuario=#" + plataformaReactivada + " rol=PROPIETARIO");
		evento(f, org, "2026-12-04 12:00:00", "plataforma",
				"PLATAFORMA ACCESO_REACTIVADO usuario=#" + plataformaReactivada);

		// 6. «Darme acceso» la creó y otro propietario se la quitó (inactiva) → marcada igualmente.
		long quitada = cuenta(f, "quitada");
		long mQuitada = membresia(f, quitada, org, "PROPIETARIO", false);
		evento(f, org, "2026-12-05 10:00:00", "plataforma", "PLATAFORMA ACCESO_DADO usuario=#" + quitada);
		evento(f, org, "2026-12-05 11:00:00", "miembros",
				"MIEMBROS ROL_QUITADO usuario=#" + quitada + " rol=PROPIETARIO");

		// 7. La fila de «Darme acceso» es de OTRA escuela: la membresía de esta no se marca.
		long cruzada = cuenta(f, "cruzada");
		long mCruzadaOtra = membresia(f, cruzada, otra, "PROPIETARIO", true);
		evento(f, otra, "2026-11-05 10:00:00", "miembros", "MIEMBROS ROL_DADO usuario=#" + cruzada + " rol=PROPIETARIO");
		long mCruzadaOrg = membresia(f, cruzada, org, "PROPIETARIO", true);
		evento(f, org, "2026-12-06 10:00:00", "plataforma", "PLATAFORMA ACCESO_DADO usuario=#" + cruzada);

		// 8. Otros roles del superadmin en la escuela no se marcan, aunque haya fila de «Darme acceso».
		long mGestorCreada = membresia(f, creada, org, "ADMINISTRADOR", true);

		// 9. Mismo instante: decide el id (orden de escritura). Primero la gestión de miembros → sin marca.
		long empate = cuenta(f, "empate");
		long mEmpate = membresia(f, empate, org, "PROPIETARIO", true);
		evento(f, org, "2026-12-07 10:00:00", "miembros", "MIEMBROS ROL_DADO usuario=#" + empate + " rol=PROPIETARIO");
		evento(f, org, "2026-12-07 10:00:00", "plataforma", "PLATAFORMA ACCESO_REACTIVADO usuario=#" + empate);

		// 10. Un resumen igual en otro módulo no cuenta.
		long otroModulo = cuenta(f, "otro-modulo");
		long mOtroModulo = membresia(f, otroModulo, org, "PROPIETARIO", true);
		evento(f, org, "2026-12-08 10:00:00", "miembros", "PLATAFORMA ACCESO_DADO usuario=#" + otroModulo);

		List<String> org1Antes = filas(f, "SELECT * FROM membresia WHERE organizacion_id = 1");
		List<String> auditoriaAntes = filas(f, "SELECT * FROM auditoria_evento");
		assertEquals(0, f.queryForObject("""
				SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
				  AND TABLE_NAME = 'membresia' AND COLUMN_NAME = 'acceso_plataforma'""", Integer.class));

		flyway(fuente, "32.21").migrate();

		assertEquals("32.21", ultimaVersion(f));
		Map<String, Object> columna = f.queryForMap("""
				SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'membresia' AND COLUMN_NAME = 'acceso_plataforma'""");
		assertEquals("tinyint(1)", columna.get("COLUMN_TYPE"));
		assertEquals("NO", columna.get("IS_NULLABLE"));
		assertEquals("0", String.valueOf(columna.get("COLUMN_DEFAULT")));

		assertEquals(true, marca(f, mCreada), "creada por «Darme acceso»");
		assertEquals(false, marca(f, mReal), "real del alta");
		assertEquals(false, marca(f, mRealYaTenia), "real que luego recibe sinCambios");
		assertEquals(false, marca(f, mSembrado), "real sembrada sin registro que luego recibe sinCambios");
		assertEquals(false, marca(f, mRealReactivado), "real reactivada por «Darme acceso»: ambigua, sin marca");
		assertEquals(true, marca(f, mPlataformaReactivada), "creada y reactivada por «Darme acceso»");
		assertEquals(true, marca(f, mQuitada), "creada por «Darme acceso» y quitada después");
		assertEquals(false, marca(f, mCruzadaOtra), "real en la otra escuela");
		assertEquals(true, marca(f, mCruzadaOrg), "creada por «Darme acceso» en esta");
		assertEquals(false, marca(f, mGestorCreada), "otro rol");
		assertEquals(false, marca(f, mEmpate), "empate: primero la gestión de miembros");
		assertEquals(false, marca(f, mOtroModulo), "resumen parecido de otro módulo");
		assertEquals(4, f.queryForObject("SELECT COUNT(*) FROM membresia WHERE acceso_plataforma = TRUE",
				Integer.class));

		// La organización 1, byte a byte salvo la columna nueva (a FALSE); el registro, intacto.
		assertEquals(org1Antes, filas(f, "SELECT " + columnasSin(f) + " FROM membresia WHERE organizacion_id = 1"));
		assertEquals(0, f.queryForObject(
				"SELECT COUNT(*) FROM membresia WHERE organizacion_id = 1 AND acceso_plataforma = TRUE", Integer.class));
		assertEquals(auditoriaAntes, filas(f, "SELECT * FROM auditoria_evento"));

		// Una fila nueva sin la columna queda a FALSE (la imagen anterior, o un INSERT de tests).
		long nueva = cuenta(f, "nueva");
		long mNueva = membresia(f, nueva, org, "FAMILIA", true);
		assertEquals(false, marca(f, mNueva));

		// Repetible: otra pasada no cambia nada.
		List<String> todoAntes = filas(f, "SELECT * FROM membresia");
		ejecutar(fuente);
		assertEquals(todoAntes, filas(f, "SELECT * FROM membresia"));
	}

	/**
	 * Formatos reales de las filas que impiden la marca (con texto detrás de {@code rol=PROPIETARIO} y la cancelación de
	 * la invitación), el empate en el que la fila de plataforma va primero y los ids con prefijo común (#1 y #12): el
	 * LIKE de uno no captura las filas del otro.
	 */
	@Test
	void formatosReales_empateAFavorDePlataforma_eIdsConPrefijoComun() throws Exception {
		DataSource fuente = recrear(ESQUEMA_FORMATOS);
		JdbcTemplate f = new JdbcTemplate(fuente);
		flyway(fuente, "32.20").migrate();

		// Las cuentas #1 y #12 del caso 4, antes que ninguna otra (que no les quiten el id).
		long uno = cuentaConId(f, 1L, "id-1");
		long doce = cuentaConId(f, 12L, "id-12");
		long org = nuevaOrganizacion(f, "formatos-v32-21");

		// 1. Con texto detrás: «ROL_DADO … rol=PROPIETARIO sinCambios=SI» (Cambios#sinCambiosSiHaceFalta de
		// GestionMiembrosService) antes del «Darme acceso» → sin marca.
		long conCola = cuenta(f, "con-cola");
		long mConCola = membresia(f, conCola, org, "PROPIETARIO", true);
		evento(f, org, "2026-11-10 10:00:00", "miembros",
				"MIEMBROS ROL_DADO usuario=#" + conCola + " rol=PROPIETARIO sinCambios=SI");
		evento(f, org, "2026-12-10 10:00:00", "plataforma", "PLATAFORMA ACCESO_REACTIVADO usuario=#" + conCola);

		// 2. Invitación cancelada («MIEMBROS INVITACION_CANCELADA usuario=#id cuentaBorrada=NO», RegistroAccionesMiembros)
		// antes del «Darme acceso» → sin marca.
		long cancelada = cuenta(f, "cancelada");
		long mCancelada = membresia(f, cancelada, org, "PROPIETARIO", false);
		evento(f, org, "2026-11-11 10:00:00", "miembros",
				"MIEMBROS INVITACION_CANCELADA usuario=#" + cancelada + " cuentaBorrada=NO");
		evento(f, org, "2026-12-11 10:00:00", "plataforma", "PLATAFORMA ACCESO_DADO usuario=#" + cancelada);

		// 3. Mismo instante y la fila de plataforma tiene el id menor (se escribió antes) → marcada.
		long empate = cuenta(f, "empate-plataforma");
		long mEmpate = membresia(f, empate, org, "PROPIETARIO", true);
		evento(f, org, "2026-12-12 10:00:00", "plataforma", "PLATAFORMA ACCESO_DADO usuario=#" + empate);
		evento(f, org, "2026-12-12 10:00:00", "miembros",
				"MIEMBROS ROL_QUITADO usuario=#" + empate + " rol=PROPIETARIO");

		// 4. Ids con prefijo común, #1 y #12. En una escuela el #12 tiene filas reales previas (los tres formatos) y el #1
		// recibe «Darme acceso»; en la otra, al revés. Cada uno solo ve sus filas.
		long a = nuevaOrganizacion(f, "prefijo-a-v32-21");
		long mUnoA = membresia(f, uno, a, "PROPIETARIO", true);
		long mDoceA = membresia(f, doce, a, "PROPIETARIO", true);
		evento(f, a, "2026-11-20 10:00:00", "miembros", "MIEMBROS ROL_DADO usuario=#12 rol=PROPIETARIO");
		evento(f, a, "2026-11-20 10:01:00", "miembros", "MIEMBROS ROL_DADO usuario=#12 rol=PROPIETARIO sinCambios=SI");
		evento(f, a, "2026-11-20 10:02:00", "miembros", "MIEMBROS INVITACION_CANCELADA usuario=#12 cuentaBorrada=NO");
		evento(f, a, "2026-12-20 10:00:00", "plataforma", "PLATAFORMA ACCESO_DADO usuario=#1");
		evento(f, a, "2026-12-20 11:00:00", "plataforma", "PLATAFORMA ACCESO_REACTIVADO usuario=#12");

		long b = nuevaOrganizacion(f, "prefijo-b-v32-21");
		long mUnoB = membresia(f, uno, b, "PROPIETARIO", true);
		long mDoceB = membresia(f, doce, b, "PROPIETARIO", true);
		evento(f, b, "2026-11-21 10:00:00", "miembros", "MIEMBROS ROL_DADO usuario=#1 rol=PROPIETARIO");
		evento(f, b, "2026-11-21 10:01:00", "miembros", "MIEMBROS ROL_DADO usuario=#1 rol=PROPIETARIO sinCambios=SI");
		evento(f, b, "2026-11-21 10:02:00", "miembros", "MIEMBROS INVITACION_CANCELADA usuario=#1 cuentaBorrada=NO");
		evento(f, b, "2026-12-21 10:00:00", "plataforma", "PLATAFORMA ACCESO_DADO usuario=#12");
		evento(f, b, "2026-12-21 11:00:00", "plataforma", "PLATAFORMA ACCESO_REACTIVADO usuario=#1");

		flyway(fuente, "32.21").migrate();

		assertEquals("32.21", ultimaVersion(f));
		assertEquals(false, marca(f, mConCola), "fila previa con texto detrás de rol=PROPIETARIO");
		assertEquals(false, marca(f, mCancelada), "invitación cancelada previa");
		assertEquals(true, marca(f, mEmpate), "empate: primero la fila de plataforma");
		assertEquals(true, marca(f, mUnoA), "#1: las filas del #12 no son suyas");
		assertEquals(false, marca(f, mDoceA), "#12: real antes de su «Darme acceso»");
		assertEquals(true, marca(f, mDoceB), "#12: las filas del #1 no son suyas");
		assertEquals(false, marca(f, mUnoB), "#1: real antes de su «Darme acceso»");
	}

	// ------------------------------------------------------------------ utilidades

	/** La cuenta con ese id: la que ya haya o una nueva con el id fijado. */
	private static long cuentaConId(JdbcTemplate f, long id, String etiqueta) {
		if (f.queryForObject("SELECT COUNT(*) FROM usuario WHERE id = ?", Integer.class, id) == 0) {
			f.update("""
					INSERT INTO usuario (id, apellidos, contrasena, email, nombre, auth_provider)
					VALUES (?, 'Prueba', 'fake-Password-123', ?, 'Cuenta', 'LOCAL')""", id,
					"v32-21-" + etiqueta + "@example.test");
		}
		return id;
	}

	private static boolean marca(JdbcTemplate f, long membresia) {
		return f.queryForObject("SELECT acceso_plataforma FROM membresia WHERE id = ?", Boolean.class, membresia);
	}

	/** Las columnas de membresía de antes de V32_21, en su orden. */
	private static String columnasSin(JdbcTemplate f) {
		return String.join(", ", f.queryForList("""
				SELECT COLUMN_NAME FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'membresia' AND COLUMN_NAME <> 'acceso_plataforma'
				ORDER BY ORDINAL_POSITION""", String.class));
	}

	private static long nuevaOrganizacion(JdbcTemplate f, String slug) {
		f.update("INSERT INTO organizacion (slug, nombre) VALUES (?, ?)", slug, "Escuela " + slug);
		return f.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
	}

	private static long cuenta(JdbcTemplate f, String etiqueta) {
		String email = "v32-21-" + etiqueta + "@example.test";
		f.update("""
				INSERT INTO usuario (apellidos, contrasena, email, nombre, auth_provider)
				VALUES ('Prueba', 'fake-Password-123', ?, 'Cuenta', 'LOCAL')""", email);
		return f.queryForObject("SELECT id FROM usuario WHERE email = ?", Long.class, email);
	}

	private static long membresia(JdbcTemplate f, long usuario, long organizacion, String rol, boolean activa) {
		f.update("INSERT INTO membresia (usuario_id, organizacion_id, rol, activa) VALUES (?, ?, ?, ?)", usuario,
				organizacion, rol, activa);
		return f.queryForObject("SELECT id FROM membresia WHERE usuario_id = ? AND organizacion_id = ? AND rol = ?",
				Long.class, usuario, organizacion, rol);
	}

	private static void evento(JdbcTemplate f, long organizacion, String fecha, String modulo, String resumen) {
		f.update("""
				INSERT INTO auditoria_evento (fecha_evento, accion, metodo_http, endpoint, modulo, recurso_id, estado_http,
				  usuario_id, payload_truncado, resumen, organizacion_id)
				VALUES (?, 'UPDATE', 'POST', '/api/x', ?, NULL, 200, NULL, 0, ?, ?)""", fecha, modulo, resumen,
				organizacion);
	}

	/** Filas de la consulta como texto ordenado. */
	private static List<String> filas(JdbcTemplate j, String sql) {
		List<String> filas = new ArrayList<>();
		for (Map<String, Object> fila : j.queryForList(sql)) {
			filas.add(fila.entrySet().stream()
					.map(e -> e.getKey() + "=" + (e.getValue() instanceof byte[] b ? HexFormat.of().formatHex(b)
							: String.valueOf(e.getValue())))
					.collect(Collectors.joining("|")));
		}
		filas.sort(null);
		return filas;
	}

	private static String ultimaVersion(JdbcTemplate j) {
		return j.queryForObject(
				"SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1",
				String.class);
	}

	private static void ejecutar(DataSource fuente) throws Exception {
		try (Connection conexion = fuente.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_21), StandardCharsets.UTF_8));
		}
	}

	private static Flyway flyway(DataSource fuente, String objetivo) {
		return Flyway.configure().dataSource(fuente).locations("classpath:db/migration")
				.placeholders(Map.of(ContraccionCatalogoMigracionIntegrationTest.PERMITIR_CON_V27, "true"))
				.target(objetivo).load();
	}

	private static DataSource recrear(String esquema) {
		JdbcTemplate root = new JdbcTemplate(fuente(""));
		root.execute("DROP DATABASE IF EXISTS " + esquema);
		root.execute("CREATE DATABASE " + esquema + " CHARACTER SET utf8mb4");
		return fuente(esquema);
	}

	private static DataSource fuente(String esquema) {
		return new DriverManagerDataSource("jdbc:mysql://" + MYSQL.getHost() + ":" + MYSQL.getMappedPort(3306) + "/"
				+ esquema + "?useSSL=false&allowPublicKeyRetrieval=true", "root", MYSQL.getPassword());
	}
}
