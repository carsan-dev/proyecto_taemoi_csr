-- Comprobación posterior de V32_22 (celebraciones del área de familias).
-- SOLO LECTURA y solo recuentos: sin nombres ni datos personales. No cambia nada.
-- Los literales que se comparan son ASCII: no hace falta --default-character-set=utf8mb4.
--
-- Consulta 1. Deben ser:
--   flyway_32_22              1   V32_22 aplicada con éxito
--   tablas                    2   ascenso_grado y celebracion_vista
--   claves_en_cascada         6   las que hacen caer las filas con la inscripción, el grado nuevo, la cuenta, el alumno y
--                                 la subida, y la del grado anterior (SET NULL)
--   carga_otra_escuela        0   subidas cargadas cuya escuela no es la de su inscripción o la de su grado
--   carga_repetida            0   inscripciones con más de una subida cargada
--   carga_no_sube             0   subidas cargadas cuyo grado anterior no está por debajo del nuevo
--   carga_fuera_de_ventana    0   subidas cargadas con fecha anterior al 30/11/2026
--   vistas_sin_subida         0   cinturones vistos que no apuntan a una subida
-- Consulta 2. La carga por escuela, justo tras desplegar: carga_inicial debe ser el CARGAR del precheck (consulta 3),
-- salvo las subidas hechas entre el precheck y el despliegue. Las demás columnas son informativas:
--   sin_grado_anterior   como sin_grado_anterior del precheck
--   grado_ya_distinto    cargadas cuyo alumno ha cambiado de grado después: ya no se celebran
--   subidas_nuevas       las que ha ido guardando la aplicación desde el despliegue
SELECT
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.22' AND success = 1) AS flyway_32_22,
  (SELECT COUNT(*) FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('ascenso_grado', 'celebracion_vista')) AS tablas,
  (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME IN ('ascenso_grado', 'celebracion_vista')
      AND DELETE_RULE IN ('CASCADE', 'SET NULL')) AS claves_en_cascada,
  (SELECT COUNT(*) FROM ascenso_grado s
    JOIN alumno_deporte ad ON ad.id = s.alumno_deporte_id
    JOIN grado g ON g.id = s.grado_nuevo_id
    WHERE s.carga_inicial = TRUE
      AND (ad.organizacion_id <> s.organizacion_id OR g.organizacion_id <> s.organizacion_id)) AS carga_otra_escuela,
  (SELECT COUNT(*) FROM (SELECT s.alumno_deporte_id FROM ascenso_grado s WHERE s.carga_inicial = TRUE
                         GROUP BY s.alumno_deporte_id HAVING COUNT(*) > 1) repetidas) AS carga_repetida,
  (SELECT COUNT(*) FROM ascenso_grado s
    JOIN grado n ON n.id = s.grado_nuevo_id
    JOIN grado a ON a.id = s.grado_anterior_id
    WHERE s.carga_inicial = TRUE AND a.orden >= n.orden) AS carga_no_sube,
  (SELECT COUNT(*) FROM ascenso_grado s WHERE s.carga_inicial = TRUE AND s.momento < '2026-11-30')
    AS carga_fuera_de_ventana,
  (SELECT COUNT(*) FROM celebracion_vista v WHERE v.tipo = 'CINTURON' AND v.ascenso_id IS NULL) AS vistas_sin_subida;

SELECT s.organizacion_id,
       COALESCE(SUM(s.carga_inicial), 0) AS carga_inicial,
       COALESCE(SUM(s.carga_inicial AND s.grado_anterior_id IS NULL), 0) AS sin_grado_anterior,
       COALESCE(SUM(s.carga_inicial AND NOT (ad.grado_id <=> s.grado_nuevo_id)), 0) AS grado_ya_distinto,
       COALESCE(SUM(NOT s.carga_inicial), 0) AS subidas_nuevas
FROM ascenso_grado s
JOIN alumno_deporte ad ON ad.id = s.alumno_deporte_id
GROUP BY s.organizacion_id
ORDER BY s.organizacion_id;
