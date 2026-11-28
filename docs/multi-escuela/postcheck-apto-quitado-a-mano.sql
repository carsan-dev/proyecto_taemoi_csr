-- Comprobación posterior de V32_11 (apto quitado a mano). Solo lectura y solo recuentos: sin datos personales.
-- Literales en ASCII: no hace falta --default-character-set=utf8mb4.
--
-- Consulta 1. Deben ser (justo tras desplegar):
--   flyway_32_11                 1   V32_11 aplicada con éxito
--   ultima_es_32_11              1   es la última versión aplicada
--   columna_apto_quitado_a_mano  1   alumno_deporte.apto_quitado_a_mano existe: tinyint(1) NOT NULL DEFAULT 0
--   quitados_a_mano              0   ninguno marcado. Crecerá cuando alguien quite un apto a mano o baje las rallas
--                                    desde las 10 medias; baja con los cambios de grado.
--   quitados_y_aptos             0   debe seguir en 0: quien tiene el indicador no es apto. Si algún día sale > 0,
--                                    una retirada y un apto a mano coincidieron a la vez: avisar.
-- Informativa:
--   inscripciones                    total de alumno_deporte; no cambia con V32_11
--
-- Consulta 2. Por organización: inscripciones, aptos y quitados_a_mano (0 en todas justo tras desplegar).
SELECT
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.11' AND success = 1)
    AS flyway_32_11,
  (SELECT COUNT(*) FROM (SELECT version FROM flyway_schema_history WHERE success = 1
                         ORDER BY installed_rank DESC LIMIT 1) ultima
    WHERE ultima.version = '32.11')
    AS ultima_es_32_11,
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alumno_deporte' AND COLUMN_NAME = 'apto_quitado_a_mano'
      AND COLUMN_TYPE = 'tinyint(1)' AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT = '0')
    AS columna_apto_quitado_a_mano,
  (SELECT COUNT(*) FROM alumno_deporte WHERE apto_quitado_a_mano = TRUE)
    AS quitados_a_mano,
  (SELECT COUNT(*) FROM alumno_deporte WHERE apto_quitado_a_mano = TRUE AND apto_para_examen = TRUE)
    AS quitados_y_aptos,
  (SELECT COUNT(*) FROM alumno_deporte)
    AS inscripciones;

SELECT organizacion_id,
       COUNT(*) AS inscripciones,
       SUM(CASE WHEN apto_para_examen = TRUE THEN 1 ELSE 0 END) AS aptos,
       SUM(CASE WHEN apto_quitado_a_mano = TRUE THEN 1 ELSE 0 END) AS quitados_a_mano
FROM alumno_deporte
GROUP BY organizacion_id
ORDER BY organizacion_id;
