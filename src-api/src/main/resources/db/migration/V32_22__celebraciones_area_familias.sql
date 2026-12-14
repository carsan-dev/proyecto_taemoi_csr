-- Celebraciones del área de familias (docs/multi-escuela/celebraciones-area-familias-plan.md): cumpleaños y subidas de
-- cinturón. SOLO dos tablas nuevas, vacías. No lee ni cambia ninguna tabla, columna ni fila que ya exista.
--
--   ascenso_grado      una fila por subida de grado de una inscripción (alumno_deporte). La escribe
--                      AlumnoDeporteServiceImpl#actualizarGradoPorCodigo en la transacción que cambia el grado.
--     alumno_deporte_id  la inscripción, no el alumno: guardar una subida no bloquea la ficha. Al quitar el deporte, cae.
--     grado_anterior_id  NULL solo en la carga inicial, cuando no consta. Si se borra ese grado del catálogo, NULL.
--     grado_nuevo_id     si se borra ese grado del catálogo, la subida cae con él.
--     carga_inicial      TRUE en las filas de la carga inicial, para contarlas o deshacerla. La aplicación no la usa.
--   celebracion_vista  lo que cada cuenta ya ha visto de cada alumno, para no repetirlo en otro dispositivo.
--     tipo, clave        CUMPLEANOS con el año, o CINTURON con el id de la subida.
--     ascenso_id         columna calculada: la clave cuando es CINTURON. Sirve para que la fila caiga con su subida.
--
-- Al borrar la cuenta o el alumno, sus filas caen en cascada. Al anonimizarlo las borra AlumnoServiceImpl#anonimizarAlumno.
--
-- La carga de las subidas desde el 30/11/2026 NO va aquí: un fallo suyo dejaría la API sin arrancar. Se pasa a mano después
-- de desplegar, con docs/multi-escuela/carga-ascensos-lista.sql y docs/multi-escuela/carga-ascensos.sql.
--
-- Producción (mysql:8.0): crear las tablas es inmediato. Código anterior: ignora las tablas. Vuelta atrás: se pueden quedar,
-- o DROP TABLE celebracion_vista, ascenso_grado. Repetible: las tablas llevan IF NOT EXISTS.
-- Después de desplegar: docs/multi-escuela/postcheck-v32-22.sql.

CREATE TABLE IF NOT EXISTS ascenso_grado (
  id BIGINT NOT NULL AUTO_INCREMENT,
  organizacion_id BIGINT NOT NULL,
  alumno_deporte_id BIGINT NOT NULL,
  grado_anterior_id BIGINT NULL,
  grado_nuevo_id BIGINT NOT NULL,
  momento DATETIME(6) NOT NULL,
  carga_inicial BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (id),
  KEY idx_ascenso_grado_alumno_deporte (alumno_deporte_id),
  KEY idx_ascenso_grado_organizacion (organizacion_id),
  KEY idx_ascenso_grado_anterior (grado_anterior_id),
  KEY idx_ascenso_grado_nuevo (grado_nuevo_id),
  CONSTRAINT fk_ascenso_grado_organizacion FOREIGN KEY (organizacion_id) REFERENCES organizacion(id),
  CONSTRAINT fk_ascenso_grado_alumno_deporte FOREIGN KEY (alumno_deporte_id) REFERENCES alumno_deporte(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_ascenso_grado_anterior FOREIGN KEY (grado_anterior_id) REFERENCES grado(id) ON DELETE SET NULL,
  CONSTRAINT fk_ascenso_grado_nuevo FOREIGN KEY (grado_nuevo_id) REFERENCES grado(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS celebracion_vista (
  id BIGINT NOT NULL AUTO_INCREMENT,
  organizacion_id BIGINT NOT NULL,
  usuario_id BIGINT NOT NULL,
  alumno_id BIGINT NOT NULL,
  -- CUMPLEANOS, CINTURON
  tipo VARCHAR(20) NOT NULL,
  clave BIGINT NOT NULL,
  momento DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  ascenso_id BIGINT GENERATED ALWAYS AS (CASE WHEN tipo = 'CINTURON' THEN clave END) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uk_celebracion_vista (usuario_id, alumno_id, tipo, clave),
  KEY idx_celebracion_vista_alumno (alumno_id),
  KEY idx_celebracion_vista_organizacion (organizacion_id),
  KEY idx_celebracion_vista_ascenso (ascenso_id),
  CONSTRAINT fk_celebracion_vista_organizacion FOREIGN KEY (organizacion_id) REFERENCES organizacion(id),
  CONSTRAINT fk_celebracion_vista_usuario FOREIGN KEY (usuario_id) REFERENCES usuario(id) ON DELETE CASCADE,
  CONSTRAINT fk_celebracion_vista_alumno FOREIGN KEY (alumno_id) REFERENCES alumno(id) ON DELETE CASCADE,
  CONSTRAINT fk_celebracion_vista_ascenso FOREIGN KEY (ascenso_id) REFERENCES ascenso_grado(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
