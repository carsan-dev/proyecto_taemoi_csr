-- Comprobacion posterior de V32_19, cuantia personalizada (d597). Lanzar JUSTO DESPUES de desplegar.
-- SOLO LECTURA y solo recuentos: sin nombres de alumnos, DNI ni id sueltos. No cambia nada.
-- Literales en ASCII. Desde /opt/taemoi:
--   docker exec -i taemoi-mysql-prod sh -c 'mysql -t -h 127.0.0.1 --default-character-set=utf8mb4 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE' < docs/multi-escuela/postcheck-cuantia-personalizada.sql
--
-- Consulta 1. Version, columna y relleno:
--   flyway_32_19, ultima_es_32_19, columna_cuantia_personalizada   1
--   inscripciones                                                  todas
--   distintas_de_la_regla   0: la marca de cada inscripcion es la regla del precheck (la del resolutor anterior).
--                           Solo vale justo despues de desplegar: desde entonces la marca la escriben la ficha, el
--                           alta y la preinscripcion, y un cambio de precio de la tarifa (que no la toca) hace que
--                           deje de coincidir con la regla, que es justo lo que busca d597.
-- Consulta 2. Por escuela: personalizadas y no_personalizadas deben ser IGUALES a las del precheck; distintas, 0.
-- Consulta 3. Inscripciones activas cuya tarifa tiene precio propio en la sede principal del alumno (tarifa_sede),
--   por escuela y marca. Las no personalizadas cobraran el precio de la sede; las personalizadas, su cuantia. Solo
--   cuentan los precios de sede ya vigentes (vigente_desde <= hoy); los futuros aun no cobran. Sin filas en
--   tarifa_sede (Moiskimdo) la consulta sale vacia.

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 1
-- ----------------------------------------------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.19' AND success = 1) AS flyway_32_19,
  (SELECT CASE WHEN version = '32.19' THEN 1 ELSE 0 END FROM flyway_schema_history
    WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1) AS ultima_es_32_19,
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alumno_deporte' AND COLUMN_NAME = 'cuantia_personalizada')
    AS columna_cuantia_personalizada,
  (SELECT COUNT(*) FROM alumno_deporte) AS inscripciones,
  (SELECT COUNT(*)
     FROM alumno_deporte ad
     LEFT JOIN tarifa t ON t.id = ad.tarifa_id
    WHERE ad.cuantia_personalizada <> (
            CASE
              WHEN t.id IS NULL OR ad.cuantia_tarifa IS NULL THEN 0
              WHEN (CASE
                      WHEN ad.rol_familiar IN ('PADRE', 'MADRE') AND t.importe_adulto IS NOT NULL THEN t.importe_adulto
                      WHEN ad.rol_familiar IN ('HIJO', 'HIJA') AND t.importe_menor IS NOT NULL THEN t.importe_menor
                      ELSE t.importe
                    END) IS NULL THEN 1
              WHEN ROUND(CAST(ad.cuantia_tarifa AS DECIMAL(65, 30)), 2) <> ROUND(
                     CASE
                       WHEN ad.rol_familiar IN ('PADRE', 'MADRE') AND t.importe_adulto IS NOT NULL THEN t.importe_adulto
                       WHEN ad.rol_familiar IN ('HIJO', 'HIJA') AND t.importe_menor IS NOT NULL THEN t.importe_menor
                       ELSE t.importe
                     END, 2) THEN 1
              ELSE 0
            END)) AS distintas_de_la_regla;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 2
-- ----------------------------------------------------------------------------------------------------------------
SELECT r.organizacion,
       COUNT(*) AS inscripciones,
       SUM(r.marca = 1) AS personalizadas,
       SUM(r.marca = 0) AS no_personalizadas,
       SUM(r.marca <> r.regla) AS distintas_de_la_regla
  FROM (
        SELECT ad.organizacion_id AS organizacion,
               CASE WHEN ad.cuantia_personalizada = TRUE THEN 1 ELSE 0 END AS marca,
               CASE
                 WHEN t.id IS NULL OR ad.cuantia_tarifa IS NULL THEN 0
                 WHEN (CASE
                         WHEN ad.rol_familiar IN ('PADRE', 'MADRE') AND t.importe_adulto IS NOT NULL THEN t.importe_adulto
                         WHEN ad.rol_familiar IN ('HIJO', 'HIJA') AND t.importe_menor IS NOT NULL THEN t.importe_menor
                         ELSE t.importe
                       END) IS NULL THEN 1
                 WHEN ROUND(CAST(ad.cuantia_tarifa AS DECIMAL(65, 30)), 2) <> ROUND(
                        CASE
                          WHEN ad.rol_familiar IN ('PADRE', 'MADRE') AND t.importe_adulto IS NOT NULL THEN t.importe_adulto
                          WHEN ad.rol_familiar IN ('HIJO', 'HIJA') AND t.importe_menor IS NOT NULL THEN t.importe_menor
                          ELSE t.importe
                        END, 2) THEN 1
                 ELSE 0
               END AS regla
          FROM alumno_deporte ad
          LEFT JOIN tarifa t ON t.id = ad.tarifa_id
       ) r
 GROUP BY r.organizacion
 ORDER BY r.organizacion;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 3
-- ----------------------------------------------------------------------------------------------------------------
SELECT ad.organizacion_id AS organizacion,
       SUM(ad.cuantia_personalizada = FALSE) AS cobran_precio_de_sede,
       SUM(ad.cuantia_personalizada = TRUE) AS cobran_su_cuantia
  FROM alumno_deporte ad
  JOIN alumno a ON a.id = ad.alumno_id
 WHERE ad.activo = TRUE
   AND ad.tarifa_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM tarifa_sede ts
                WHERE ts.tarifa_id = ad.tarifa_id AND ts.sede_id = a.sede_principal_id
                  AND ts.vigente_desde <= CURDATE())
 GROUP BY ad.organizacion_id
 ORDER BY ad.organizacion_id;
