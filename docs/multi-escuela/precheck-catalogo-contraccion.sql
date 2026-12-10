-- Comprobacion previa de V32_20, contraccion del catalogo comun de deportes (fase4-catalogo-deportes-plan.md, 4.3 y
-- PR-E). Lanzar ANTES de desplegar la PR-E (y antes de hacer la copia: si algo no da 0, no se despliega).
-- SOLO LECTURA y solo recuentos: sin nombres de alumnos, DNI ni id sueltos. No cambia nada.
-- Literales en ASCII. Desde /opt/taemoi:
--   docker exec -i taemoi-mysql-prod sh -c 'mysql -t -h 127.0.0.1 --default-character-set=utf8mb4 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE' < docs/multi-escuela/precheck-catalogo-contraccion.sql
--
-- Consulta 1. Version y guarda de despliegue:
--   ultima_version            32.19 (o la ultima desplegada; V32_20 aun no)
--   flyway_32_20              0
--   v32_16_hace_menos_de_1h   0 (si es 1, V32_20 pararia con v32_20_no_puede_aplicarse_en_el_mismo_despliegue_que_v32_16)
--   deporte_id_admite_null, deporte_grado_id_admite_null   YES (V32_20 los pasa a NO)
-- Consulta 2. Lo que haria parar V32_20 (mismo orden y mismas condiciones que la migracion). Deben ser 0:
--   disciplinas_sin_deporte          catalogo_deportes_disciplina_sin_deporte
--   disciplinas_codigo_distinto      catalogo_deportes_disciplina_con_codigo_distinto_del_deporte
--   grados_en_uso_sin_vinculo        catalogo_deportes_grado_en_uso_sin_vinculo (sistema en uso = el sistema_grados_id
--                                    de alguna disciplina, activa o no)
--   grados_sin_uso_sin_vinculo       catalogo_deportes_grado_sin_uso_sin_vinculo (grados de un sistema que no usa
--                                    ninguna disciplina, o sin sistema, sin vinculo: el NOT NULL no los admitiria)
-- Consulta 3. Por escuela: disciplinas y grados, y cuantos tienen vinculo. Guardar la salida: el postcheck repite la
--   misma consulta y debe salir IDENTICA (V32_20 no cambia ninguna fila).

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 1
-- ----------------------------------------------------------------------------------------------------------------
SELECT
  (SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1)
    AS ultima_version,
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.20' AND success = 1) AS flyway_32_20,
  (SELECT COUNT(*) FROM flyway_schema_history
    WHERE version = '32.16' AND success = 1 AND installed_on > NOW() - INTERVAL 1 HOUR)
    AS v32_16_hace_menos_de_1h,
  (SELECT IS_NULLABLE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'disciplina' AND COLUMN_NAME = 'deporte_id')
    AS deporte_id_admite_null,
  (SELECT IS_NULLABLE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'grado' AND COLUMN_NAME = 'deporte_grado_id')
    AS deporte_grado_id_admite_null;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 2
-- ----------------------------------------------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM disciplina d WHERE d.deporte_id IS NULL)
    AS disciplinas_sin_deporte,
  (SELECT COUNT(*) FROM disciplina d JOIN deporte p ON p.id = d.deporte_id
    WHERE CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) <> CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY))
    AS disciplinas_codigo_distinto,
  (SELECT COUNT(*) FROM grado g
    WHERE g.deporte_grado_id IS NULL
      AND EXISTS (SELECT 1 FROM disciplina d WHERE d.sistema_grados_id = g.sistema_grados_id))
    AS grados_en_uso_sin_vinculo,
  (SELECT COUNT(*) FROM grado g
    WHERE g.deporte_grado_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM disciplina d WHERE d.sistema_grados_id = g.sistema_grados_id))
    AS grados_sin_uso_sin_vinculo;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 3
-- ----------------------------------------------------------------------------------------------------------------
SELECT o.id AS organizacion,
       (SELECT COUNT(*) FROM disciplina d WHERE d.organizacion_id = o.id) AS disciplinas,
       (SELECT COUNT(*) FROM disciplina d WHERE d.organizacion_id = o.id AND d.deporte_id IS NOT NULL)
         AS disciplinas_con_deporte,
       (SELECT COALESCE(SUM(d.id), 0) FROM disciplina d WHERE d.organizacion_id = o.id) AS suma_id_disciplinas,
       (SELECT COUNT(*) FROM grado g WHERE g.organizacion_id = o.id) AS grados,
       (SELECT COUNT(*) FROM grado g WHERE g.organizacion_id = o.id AND g.deporte_grado_id IS NOT NULL)
         AS grados_con_vinculo,
       (SELECT COALESCE(SUM(g.id), 0) FROM grado g WHERE g.organizacion_id = o.id) AS suma_id_grados
  FROM organizacion o
 ORDER BY o.id;

-- ----------------------------------------------------------------------------------------------------------------
-- Desglose de las filas culpables (mismas condiciones que el paso 1 de V32_20; salen vacios si todo esta bien)
-- ----------------------------------------------------------------------------------------------------------------

-- Condicion 1: disciplinas sin deporte del molde.
SELECT d.organizacion_id, d.id AS disciplina_id, d.codigo AS disciplina_codigo, d.sistema_grados_id
  FROM disciplina d
 WHERE d.deporte_id IS NULL
 ORDER BY d.organizacion_id, d.id
 LIMIT 50;

-- Condicion 2: disciplinas cuyo codigo difiere del codigo de su deporte.
SELECT d.organizacion_id, d.id AS disciplina_id, d.codigo AS disciplina_codigo, d.sistema_grados_id,
       p.id AS deporte_id, p.codigo AS deporte_codigo
  FROM disciplina d
  JOIN deporte p ON p.id = d.deporte_id
 WHERE CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) <> CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY)
 ORDER BY d.organizacion_id, d.id
 LIMIT 50;

-- Condicion 3: grados sin vinculo con el molde y en uso (algun deporte de la organizacion usa su sistema).
SELECT g.organizacion_id, g.id AS grado_id, g.codigo AS grado_codigo, g.sistema_grados_id,
       d.id AS disciplina_id, d.codigo AS disciplina_codigo
  FROM grado g
  JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
 WHERE g.deporte_grado_id IS NULL
 ORDER BY g.organizacion_id, g.id, d.id
 LIMIT 50;

-- Condicion 4: grados sin vinculo con el molde y sin uso (ninguna disciplina usa su sistema).
SELECT g.organizacion_id, g.id AS grado_id, g.codigo AS grado_codigo, g.sistema_grados_id
  FROM grado g
 WHERE g.deporte_grado_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM disciplina d WHERE d.sistema_grados_id = g.sistema_grados_id)
 ORDER BY g.organizacion_id, g.id
 LIMIT 50;
