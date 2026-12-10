-- Comprobacion previa de V32_19, cuantia personalizada (d597). Lanzar ANTES de desplegar, en la version 32.18.
-- SOLO LECTURA y solo recuentos: sin nombres de alumnos, DNI ni id sueltos. No cambia nada.
-- Literales en ASCII. Desde /opt/taemoi:
--   docker exec -i taemoi-mysql-prod sh -c 'mysql -t -h 127.0.0.1 --default-character-set=utf8mb4 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE' < docs/multi-escuela/precheck-cuantia-personalizada.sql
--
-- La regla del relleno es la que aplicaba el resolutor de la mensualidad (TarifasService.esCuantiaPersonalizada):
-- personalizada si hay tarifa y cuantia y la tarifa no tiene importe para el rol, o la cuantia redondeada a 2
-- decimales no es ese importe. Importe con el rol: PADRE/MADRE importe_adulto, HIJO/HIJA importe_menor (si no son
-- NULL), y si no, importe.
--
-- Consulta 1. Version y esquema:
--   ultima_version                  32.18
--   columna_cuantia_personalizada   0 (la crea V32_19)
-- Consulta 2. Por escuela, lo que V32_19 dejara marcado. GUARDAR LA SALIDA: el postcheck debe dar los mismos
--   personalizadas y no_personalizadas por escuela.
--   inscripciones           todas las de la escuela
--   con_tarifa_y_cuantia    las unicas que pueden ser personalizadas
--   personalizadas          las que quedaran en TRUE
--   sin_importe_para_su_rol de ellas, las que tienen una tarifa sin importe para su rol (TRUE por esa razon)
--   no_personalizadas       las que quedaran en FALSE
-- Consulta 3. Tarifas por sede (tarifa_sede): filas en total y escuelas que las tienen. Moiskimdo (1) no debe tener
--   ninguna: la mensualidad de sus alumnos es su cuantia, con la marca que sea.

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 1
-- ----------------------------------------------------------------------------------------------------------------
SELECT
  (SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1)
    AS ultima_version,
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alumno_deporte' AND COLUMN_NAME = 'cuantia_personalizada')
    AS columna_cuantia_personalizada;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 2
-- ----------------------------------------------------------------------------------------------------------------
SELECT r.organizacion,
       COUNT(*) AS inscripciones,
       SUM(r.con_tarifa_y_cuantia) AS con_tarifa_y_cuantia,
       SUM(r.regla) AS personalizadas,
       SUM(r.regla = 1 AND r.base IS NULL) AS sin_importe_para_su_rol,
       SUM(r.regla = 0) AS no_personalizadas
  FROM (
        SELECT ad.organizacion_id AS organizacion,
               CASE WHEN t.id IS NOT NULL AND ad.cuantia_tarifa IS NOT NULL THEN 1 ELSE 0 END AS con_tarifa_y_cuantia,
               CASE
                 WHEN ad.rol_familiar IN ('PADRE', 'MADRE') AND t.importe_adulto IS NOT NULL THEN t.importe_adulto
                 WHEN ad.rol_familiar IN ('HIJO', 'HIJA') AND t.importe_menor IS NOT NULL THEN t.importe_menor
                 ELSE t.importe
               END AS base,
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
SELECT COUNT(*) AS filas_tarifa_sede,
       COUNT(DISTINCT ts.organizacion_id) AS escuelas_con_tarifa_sede,
       SUM(ts.organizacion_id = 1) AS filas_de_la_organizacion_1
  FROM tarifa_sede ts;
