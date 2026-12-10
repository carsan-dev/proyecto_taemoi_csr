-- Comprobacion posterior de V32_20, contraccion del catalogo comun de deportes (fase4-catalogo-deportes-plan.md, 4.3
-- y PR-E). Lanzar JUSTO DESPUES de desplegar la PR-E.
-- SOLO LECTURA y solo recuentos: sin nombres de alumnos, DNI ni id sueltos. No cambia nada.
-- Literales en ASCII. Desde /opt/taemoi:
--   docker exec -i taemoi-mysql-prod sh -c 'mysql -t -h 127.0.0.1 --default-character-set=utf8mb4 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE' < docs/multi-escuela/postcheck-catalogo-contraccion.sql
--
-- Consulta 1. Version y columnas:
--   flyway_32_20, ultima_es_32_20               1
--   deporte_id_admite_null, deporte_grado_id_admite_null   NO
--   tipo_deporte_id, tipo_deporte_grado_id      bigint (el de antes)
--   fk_disciplina_deporte, fk_grado_deporte_grado, uk_disciplina_organizacion_deporte, uk_grado_sistema_deporte_grado   1
-- Consulta 2. Vinculos (las mismas condiciones que hacen parar V32_20). Deben ser 0.
-- Consulta 3. Por escuela: debe salir IDENTICA a la consulta 3 del precheck (V32_20 no cambia ninguna fila).

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 1
-- ----------------------------------------------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.20' AND success = 1) AS flyway_32_20,
  (SELECT (SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1) = '32.20')
    AS ultima_es_32_20,
  (SELECT IS_NULLABLE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'disciplina' AND COLUMN_NAME = 'deporte_id')
    AS deporte_id_admite_null,
  (SELECT IS_NULLABLE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'grado' AND COLUMN_NAME = 'deporte_grado_id')
    AS deporte_grado_id_admite_null,
  (SELECT COLUMN_TYPE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'disciplina' AND COLUMN_NAME = 'deporte_id')
    AS tipo_deporte_id,
  (SELECT COLUMN_TYPE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'grado' AND COLUMN_NAME = 'deporte_grado_id')
    AS tipo_deporte_grado_id,
  (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'disciplina' AND CONSTRAINT_NAME = 'fk_disciplina_deporte'
      AND CONSTRAINT_TYPE = 'FOREIGN KEY')
    AS fk_disciplina_deporte,
  (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'grado' AND CONSTRAINT_NAME = 'fk_grado_deporte_grado'
      AND CONSTRAINT_TYPE = 'FOREIGN KEY')
    AS fk_grado_deporte_grado,
  (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'disciplina'
      AND CONSTRAINT_NAME = 'uk_disciplina_organizacion_deporte' AND CONSTRAINT_TYPE = 'UNIQUE')
    AS uk_disciplina_organizacion_deporte,
  (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'grado'
      AND CONSTRAINT_NAME = 'uk_grado_sistema_deporte_grado' AND CONSTRAINT_TYPE = 'UNIQUE')
    AS uk_grado_sistema_deporte_grado;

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
-- Consulta 3 (identica a la del precheck)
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
