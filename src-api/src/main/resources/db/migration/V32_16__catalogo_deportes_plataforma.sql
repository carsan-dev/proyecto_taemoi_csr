-- Catálogo común de deportes, paso AMPLIAR (docs/multi-escuela/fase4-catalogo-deportes-plan.md, §4.1 y §5).
--
--   1. Comprobación previa, antes de cualquier cambio. Para con un error con nombre si:
--        catalogo_deportes_disciplina_con_codigo_fuera_del_molde   alguna disciplina, de cualquier escuela, con un
--                                                                  código que no es de los seis del molde
--        catalogo_deportes_sistema_compartido                      algún sistema de grados usado por dos disciplinas
--        catalogo_deportes_organizacion_1_sin_el_catalogo_del_molde la organización 1 no tiene alguna de sus cinco
--                                                                  disciplinas, o taekwondo o kickboxing sin grados
--                                                                  (el molde se siembra de ahí)
--   2. Tablas de la plataforma deporte y deporte_grado (globales: sin organizacion_id), con sus únicos y sus claves.
--   3. Siembra del molde (decisiones d574-d590). Nombre y orden, los de la maqueta; flags y edad adulta, los de la
--      disciplina de la organización 1 con ese código:
--        1 TAEKWONDO                  Taekwondo                  19 grados, copia del sistema de la organización 1
--        2 KICKBOXING                 Kickboxing                 19 grados, copia del sistema de la organización 1
--                                                                (d579: MARRÓN y aplica_a NINGUNO donde lo tiene, d590)
--        3 GIMNASIA_ACROBATICA        Gimnasia acrobática        19 grados, copia del molde de TAEKWONDO (d580) sin
--                                                                bloque de temario. Sin competición ni licencia, adulto
--                                                                a los 14 (d587)
--        4 PILATES                    Pilates                    sin grados
--        5 DEFENSA_PERSONAL_FEMENINA  Defensa personal femenina  sin grados (Moiskimdo conserva su nombre visible)
--        6 ACONDICIONAMIENTO          Acondicionamiento físico   sin grados
--      Los grados se copian columna a columna (codigo, nombre, orden, color_1, color_2, aplica_a, requiere_examen,
--      meses_minimos_menor, meses_minimos_adulto, bloque_temario). equivalente_adulto_id se resuelve por código en un
--      UPDATE aparte (hoy todos NULL).
--   4. disciplina.deporte_id y disciplina.grados_sincronizados_en (NULL), con índice.
--   5. grado.deporte_grado_id (NULL), con índice.
--   6. Relleno en TODAS las escuelas: disciplina.deporte_id por código; grado.deporte_grado_id por (deporte de la
--      disciplina que usa su sistema, código); grados_sincronizados_en = ahora en las disciplinas con grados. Un grado
--      de un sistema que no usa ninguna disciplina, o con un código que no está en el molde de su deporte, queda sin
--      vínculo (lo cuenta postcheck-catalogo-deportes.sql, y V32_18 pararía).
--   7. Únicos uk_disciplina_organizacion_deporte y uk_grado_sistema_deporte_grado (los NULL no chocan) y claves
--      ajenas fk_disciplina_deporte y fk_grado_deporte_grado.
--
-- Alcance y seguridad: SOLO AMPLÍA. No cambia ningún id ni ninguna columna existente (ni alumnos, grupos,
-- convocatorias, aptos, cargos, tarifas ni productos). Las columnas nuevas son NULL: la imagen anterior arranca igual
-- (ddl-auto=validate solo mira lo mapeado). NOT NULL llega en V32_18. Vuelta atrás: la imagen anterior, sin tocar la
-- base.
--
-- Comparación exacta: todos los códigos se comparan en binario con CAST(CONVERT(x USING utf8mb4) AS BINARY), como
-- V31_19 (COLLATE utf8mb4_bin es PAD SPACE en MySQL 8 y las tablas no comparten intercalación).
--
-- Repetible tras un fallo y `flyway repair`: CREATE TABLE IF NOT EXISTS, cada INSERT con NOT EXISTS, cada UPDATE solo
-- sobre lo que sigue a NULL y cada ALTER con su guarda en information_schema. Las claves ajenas se añaden con
-- foreign_key_checks = 0 tras rellenar (como V23): los valores salen de las propias tablas referenciadas.
-- Comprobaciones: docs/multi-escuela/precheck-catalogo-deportes.sql antes y postcheck-catalogo-deportes.sql después
-- (la foto de invariantes debe salir idéntica).

SET @schema_name = DATABASE();

-- ============================================================================
-- 1. Comprobación previa (antes de cualquier cambio)
-- ============================================================================
SET @v32_16_fallo = NULL;

SELECT COUNT(*) INTO @v32_16_n
FROM disciplina d
WHERE CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) NOT IN (
    CAST('TAEKWONDO' AS BINARY), CAST('KICKBOXING' AS BINARY), CAST('GIMNASIA_ACROBATICA' AS BINARY),
    CAST('PILATES' AS BINARY), CAST('DEFENSA_PERSONAL_FEMENINA' AS BINARY), CAST('ACONDICIONAMIENTO' AS BINARY));
SET @v32_16_fallo = IF(@v32_16_fallo IS NULL AND @v32_16_n > 0,
    'catalogo_deportes_disciplina_con_codigo_fuera_del_molde', @v32_16_fallo);

SELECT COUNT(*) INTO @v32_16_n
FROM (SELECT d.sistema_grados_id FROM disciplina d WHERE d.sistema_grados_id IS NOT NULL
      GROUP BY d.sistema_grados_id HAVING COUNT(*) > 1) x;
SET @v32_16_fallo = IF(@v32_16_fallo IS NULL AND @v32_16_n > 0,
    'catalogo_deportes_sistema_compartido', @v32_16_fallo);

SELECT COUNT(*) INTO @v32_16_n
FROM (
    SELECT 'TAEKWONDO' AS codigo, 1 AS con_grados
    UNION ALL SELECT 'KICKBOXING', 1
    UNION ALL SELECT 'PILATES', 0
    UNION ALL SELECT 'DEFENSA_PERSONAL_FEMENINA', 0
    UNION ALL SELECT 'ACONDICIONAMIENTO', 0
) c
WHERE NOT EXISTS (
    SELECT 1 FROM disciplina d
    WHERE d.organizacion_id = 1
      AND CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(c.codigo USING utf8mb4) AS BINARY)
      AND (c.con_grados = 0
           OR EXISTS (SELECT 1 FROM grado g WHERE g.sistema_grados_id = d.sistema_grados_id))
);
SET @v32_16_fallo = IF(@v32_16_fallo IS NULL AND @v32_16_n > 0,
    'catalogo_deportes_organizacion_1_sin_el_catalogo_del_molde', @v32_16_fallo);

SET @sql = IF(
    @v32_16_fallo IS NULL,
    'SELECT ''v32_16: comprobacion previa limpia''',
    CONCAT('SELECT 1 FROM ', @v32_16_fallo)
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ============================================================================
-- 2. Tablas de la plataforma
-- ============================================================================
CREATE TABLE IF NOT EXISTS deporte (
  id BIGINT NOT NULL AUTO_INCREMENT,
  codigo VARCHAR(40) NOT NULL,
  nombre VARCHAR(100) NOT NULL,
  tiene_grados BOOLEAN NOT NULL,
  permite_competicion BOOLEAN NOT NULL DEFAULT FALSE,
  requiere_licencia BOOLEAN NOT NULL DEFAULT FALSE,
  edad_adulto TINYINT NOT NULL,
  orden INT NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  actualizado_en DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_deporte_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS deporte_grado (
  id BIGINT NOT NULL AUTO_INCREMENT,
  deporte_id BIGINT NOT NULL,
  codigo VARCHAR(40) NOT NULL,
  nombre VARCHAR(100) NULL,
  orden INT NULL,
  color_1 VARCHAR(7) NULL,
  color_2 VARCHAR(7) NULL,
  aplica_a ENUM('TODOS', 'MENORES', 'ADULTOS', 'NINGUNO') NOT NULL DEFAULT 'TODOS',
  requiere_examen BOOLEAN NOT NULL DEFAULT TRUE,
  equivalente_adulto_id BIGINT NULL,
  meses_minimos_menor INT NULL,
  meses_minimos_adulto INT NULL,
  bloque_temario VARCHAR(60) NULL,
  retirado BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (id),
  UNIQUE KEY uk_deporte_grado_codigo (deporte_id, codigo),
  KEY idx_deporte_grado_equivalente (equivalente_adulto_id),
  CONSTRAINT fk_deporte_grado_deporte FOREIGN KEY (deporte_id) REFERENCES deporte(id),
  CONSTRAINT fk_deporte_grado_equivalente FOREIGN KEY (equivalente_adulto_id) REFERENCES deporte_grado(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ============================================================================
-- 3. Siembra del molde
-- ============================================================================
-- desde_org1 = 1: competición, licencia y edad adulta de la disciplina de la organización 1 (la comprobación previa
-- garantiza que existe). Gimnasia acrobática: los literales (d587).
INSERT INTO deporte (codigo, nombre, tiene_grados, permite_competicion, requiere_licencia, edad_adulto, orden, activo,
                     actualizado_en)
SELECT m.codigo, m.nombre, m.tiene_grados,
       CASE WHEN m.desde_org1 = 1 THEN o.permite_competicion ELSE m.permite_competicion END,
       CASE WHEN m.desde_org1 = 1 THEN o.requiere_licencia ELSE m.requiere_licencia END,
       CASE WHEN m.desde_org1 = 1 THEN o.edad_adulto ELSE m.edad_adulto END,
       m.orden, TRUE, NOW()
FROM (
    SELECT 1 AS orden, 'TAEKWONDO' AS codigo, 'Taekwondo' AS nombre, TRUE AS tiene_grados, 1 AS desde_org1,
           FALSE AS permite_competicion, FALSE AS requiere_licencia, 14 AS edad_adulto
    UNION ALL SELECT 2, 'KICKBOXING', 'Kickboxing', TRUE, 1, FALSE, FALSE, 14
    UNION ALL SELECT 3, 'GIMNASIA_ACROBATICA', 'Gimnasia acrobática', TRUE, 0, FALSE, FALSE, 14
    UNION ALL SELECT 4, 'PILATES', 'Pilates', FALSE, 1, FALSE, FALSE, 14
    UNION ALL SELECT 5, 'DEFENSA_PERSONAL_FEMENINA', 'Defensa personal femenina', FALSE, 1, FALSE, FALSE, 14
    UNION ALL SELECT 6, 'ACONDICIONAMIENTO', 'Acondicionamiento físico', FALSE, 1, FALSE, FALSE, 14
) m
LEFT JOIN disciplina o
  ON o.organizacion_id = 1
 AND CAST(CONVERT(o.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(m.codigo USING utf8mb4) AS BINARY)
WHERE NOT EXISTS (
    SELECT 1 FROM deporte x
    WHERE CAST(CONVERT(x.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(m.codigo USING utf8mb4) AS BINARY)
)
ORDER BY m.orden;

-- Grados de TAEKWONDO y KICKBOXING: copia del sistema al que apunta la disciplina de ese código en la organización 1.
INSERT INTO deporte_grado (deporte_id, codigo, nombre, orden, color_1, color_2, aplica_a, requiere_examen,
                           equivalente_adulto_id, meses_minimos_menor, meses_minimos_adulto, bloque_temario, retirado)
SELECT p.id, g.codigo, g.nombre, g.orden, g.color_1, g.color_2, g.aplica_a, g.requiere_examen,
       NULL, g.meses_minimos_menor, g.meses_minimos_adulto, g.bloque_temario, FALSE
FROM deporte p
JOIN disciplina d
  ON d.organizacion_id = 1
 AND CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY)
JOIN grado g ON g.sistema_grados_id = d.sistema_grados_id
WHERE CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY) IN (CAST('TAEKWONDO' AS BINARY), CAST('KICKBOXING' AS BINARY))
  AND NOT EXISTS (
    SELECT 1 FROM deporte_grado x
    WHERE x.deporte_id = p.id
      AND CAST(CONVERT(x.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(g.codigo USING utf8mb4) AS BINARY)
  )
ORDER BY p.orden, g.orden, g.id;

-- Grados de GIMNASIA_ACROBATICA: copia de los de TAEKWONDO del molde, sin bloque de temario (d580).
INSERT INTO deporte_grado (deporte_id, codigo, nombre, orden, color_1, color_2, aplica_a, requiere_examen,
                           equivalente_adulto_id, meses_minimos_menor, meses_minimos_adulto, bloque_temario, retirado)
SELECT ga.id, t.codigo, t.nombre, t.orden, t.color_1, t.color_2, t.aplica_a, t.requiere_examen,
       NULL, t.meses_minimos_menor, t.meses_minimos_adulto, NULL, FALSE
FROM deporte ga
JOIN deporte tk ON CAST(CONVERT(tk.codigo USING utf8mb4) AS BINARY) = CAST('TAEKWONDO' AS BINARY)
JOIN deporte_grado t ON t.deporte_id = tk.id AND t.retirado = FALSE
WHERE CAST(CONVERT(ga.codigo USING utf8mb4) AS BINARY) = CAST('GIMNASIA_ACROBATICA' AS BINARY)
  AND NOT EXISTS (
    SELECT 1 FROM deporte_grado x
    WHERE x.deporte_id = ga.id
      AND CAST(CONVERT(x.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(t.codigo USING utf8mb4) AS BINARY)
  )
ORDER BY t.orden, t.id;

-- equivalente_adulto_id por código: TAEKWONDO y KICKBOXING desde la organización 1, GIMNASIA_ACROBATICA desde el molde
-- de TAEKWONDO. Hoy todos NULL (sin uso): no cambia nada, pero deja la copia completa.
UPDATE deporte_grado dg
JOIN deporte p ON p.id = dg.deporte_id
JOIN disciplina d
  ON d.organizacion_id = 1
 AND CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY)
JOIN grado g
  ON g.sistema_grados_id = d.sistema_grados_id
 AND CAST(CONVERT(g.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(dg.codigo USING utf8mb4) AS BINARY)
JOIN grado ge ON ge.id = g.equivalente_adulto_id
JOIN deporte_grado dge
  ON dge.deporte_id = p.id
 AND CAST(CONVERT(dge.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(ge.codigo USING utf8mb4) AS BINARY)
SET dg.equivalente_adulto_id = dge.id
WHERE dg.equivalente_adulto_id IS NULL
  AND CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY) IN (CAST('TAEKWONDO' AS BINARY), CAST('KICKBOXING' AS BINARY));

UPDATE deporte_grado dg
JOIN deporte ga
  ON ga.id = dg.deporte_id
 AND CAST(CONVERT(ga.codigo USING utf8mb4) AS BINARY) = CAST('GIMNASIA_ACROBATICA' AS BINARY)
JOIN deporte tk ON CAST(CONVERT(tk.codigo USING utf8mb4) AS BINARY) = CAST('TAEKWONDO' AS BINARY)
JOIN deporte_grado t
  ON t.deporte_id = tk.id
 AND CAST(CONVERT(t.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(dg.codigo USING utf8mb4) AS BINARY)
JOIN deporte_grado te ON te.id = t.equivalente_adulto_id
JOIN deporte_grado dge
  ON dge.deporte_id = ga.id
 AND CAST(CONVERT(dge.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(te.codigo USING utf8mb4) AS BINARY)
SET dg.equivalente_adulto_id = dge.id
WHERE dg.equivalente_adulto_id IS NULL;

-- ============================================================================
-- 4. disciplina: vínculo con el deporte y fecha de sincronización (NULL)
-- ============================================================================
SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'disciplina' AND COLUMN_NAME = 'deporte_id'),
        'SELECT ''disciplina.deporte_id already exists''',
        'ALTER TABLE disciplina ADD COLUMN deporte_id BIGINT NULL'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'disciplina'
                  AND COLUMN_NAME = 'grados_sincronizados_en'),
        'SELECT ''disciplina.grados_sincronizados_en already exists''',
        'ALTER TABLE disciplina ADD COLUMN grados_sincronizados_en DATETIME NULL'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.STATISTICS
                WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'disciplina'
                  AND INDEX_NAME = 'idx_disciplina_deporte'),
        'SELECT ''idx_disciplina_deporte already exists''',
        'ALTER TABLE disciplina ADD INDEX idx_disciplina_deporte (deporte_id)'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ============================================================================
-- 5. grado: vínculo con el grado del molde (NULL)
-- ============================================================================
SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'grado' AND COLUMN_NAME = 'deporte_grado_id'),
        'SELECT ''grado.deporte_grado_id already exists''',
        'ALTER TABLE grado ADD COLUMN deporte_grado_id BIGINT NULL'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.STATISTICS
                WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'grado'
                  AND INDEX_NAME = 'idx_grado_deporte_grado'),
        'SELECT ''idx_grado_deporte_grado already exists''',
        'ALTER TABLE grado ADD INDEX idx_grado_deporte_grado (deporte_grado_id)'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ============================================================================
-- 6. Relleno en todas las escuelas
-- ============================================================================
UPDATE disciplina d
JOIN deporte p
  ON CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY)
SET d.deporte_id = p.id
WHERE d.deporte_id IS NULL;

-- Sin sistemas compartidos (comprobación previa), cada grado en uso tiene una sola disciplina y un solo candidato.
UPDATE grado g
JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
JOIN deporte_grado dg
  ON dg.deporte_id = d.deporte_id
 AND dg.retirado = FALSE
 AND CAST(CONVERT(dg.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(g.codigo USING utf8mb4) AS BINARY)
SET g.deporte_grado_id = dg.id
WHERE g.deporte_grado_id IS NULL;

UPDATE disciplina
SET grados_sincronizados_en = NOW()
WHERE sistema_grados_id IS NOT NULL
  AND grados_sincronizados_en IS NULL;

-- ============================================================================
-- 7. Únicos y claves ajenas
-- ============================================================================
SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.STATISTICS
                WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'disciplina'
                  AND INDEX_NAME = 'uk_disciplina_organizacion_deporte'),
        'SELECT ''uk_disciplina_organizacion_deporte already exists''',
        'ALTER TABLE disciplina ADD CONSTRAINT uk_disciplina_organizacion_deporte UNIQUE (organizacion_id, deporte_id)'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.STATISTICS
                WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'grado'
                  AND INDEX_NAME = 'uk_grado_sistema_deporte_grado'),
        'SELECT ''uk_grado_sistema_deporte_grado already exists''',
        'ALTER TABLE grado ADD CONSTRAINT uk_grado_sistema_deporte_grado UNIQUE (sistema_grados_id, deporte_grado_id)'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @fk_checks_previo = @@foreign_key_checks;
SET foreign_key_checks = 0;

SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
                WHERE CONSTRAINT_SCHEMA = @schema_name AND TABLE_NAME = 'disciplina'
                  AND CONSTRAINT_NAME = 'fk_disciplina_deporte' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
        'SELECT ''fk_disciplina_deporte already exists''',
        'ALTER TABLE disciplina ADD CONSTRAINT fk_disciplina_deporte FOREIGN KEY (deporte_id) REFERENCES deporte(id)'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
                WHERE CONSTRAINT_SCHEMA = @schema_name AND TABLE_NAME = 'grado'
                  AND CONSTRAINT_NAME = 'fk_grado_deporte_grado' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
        'SELECT ''fk_grado_deporte_grado already exists''',
        'ALTER TABLE grado ADD CONSTRAINT fk_grado_deporte_grado FOREIGN KEY (deporte_grado_id) REFERENCES deporte_grado(id)'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET foreign_key_checks = @fk_checks_previo;
