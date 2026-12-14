-- Comprobación posterior de V32_22 (celebraciones del área de familias): solo la estructura. La migración no carga nada.
-- SOLO LECTURA y solo recuentos: sin nombres ni datos personales. No cambia nada.
-- Los literales que se comparan son ASCII: no hace falta --default-character-set=utf8mb4.
--
-- Deben ser:
--   flyway_32_22              1   V32_22 aplicada con éxito
--   tablas                    2   ascenso_grado y celebracion_vista
--   claves_ajenas             8   cuatro en cada tabla
--   claves_en_cascada         6   las que hacen caer las filas con la inscripción, el grado nuevo, la cuenta, el alumno y
--                                 la subida, y la del grado anterior (SET NULL)
--   clave_unica_vistas        4   columnas de la clave única: cuenta, alumno, tipo y clave
--   cargadas                  0   filas de la carga inicial. Se pasa después: entonces, lo que haya dicho la carga
--   vistas_sin_subida         0   cinturones vistos que no apuntan a una subida
-- Informativas, lo que ya ha escrito la aplicación desde el despliegue (pueden ser 0):
--   subidas_de_la_aplicacion, vistas
SELECT
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.22' AND success = 1) AS flyway_32_22,
  (SELECT COUNT(*) FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('ascenso_grado', 'celebracion_vista')) AS tablas,
  (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME IN ('ascenso_grado', 'celebracion_vista')) AS claves_ajenas,
  (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME IN ('ascenso_grado', 'celebracion_vista')
      AND DELETE_RULE IN ('CASCADE', 'SET NULL')) AS claves_en_cascada,
  (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'celebracion_vista' AND INDEX_NAME = 'uk_celebracion_vista'
      AND NON_UNIQUE = 0) AS clave_unica_vistas,
  (SELECT COUNT(*) FROM ascenso_grado s WHERE s.carga_inicial = TRUE) AS cargadas,
  (SELECT COUNT(*) FROM celebracion_vista v WHERE v.tipo = 'CINTURON' AND v.ascenso_id IS NULL) AS vistas_sin_subida,
  (SELECT COUNT(*) FROM ascenso_grado s WHERE s.carga_inicial = FALSE) AS subidas_de_la_aplicacion,
  (SELECT COUNT(*) FROM celebracion_vista) AS vistas;
