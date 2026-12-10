-- Catálogo común de deportes, paso CONTRAER (docs/multi-escuela/fase4-catalogo-deportes-plan.md §4.3 y §8 «PR-E»).
--
-- REQUISITO DE DESPLIEGUE: V32_20 va en un despliegue POSTERIOR al de V32_16 (y al de V32_17/V32_18), con
-- docs/multi-escuela/precheck-catalogo-contraccion.sql limpio (todos sus recuentos a 0). Después:
-- docs/multi-escuela/postcheck-catalogo-contraccion.sql. Vuelta atrás: la copia de seguridad de desplegar_migrar.
--
-- Pasos (cada uno repetible tras un fallo y `flyway repair`: las comprobaciones solo leen y cada cambio consulta
-- information_schema antes):
--   0. Guarda de despliegue: V32_20 se niega a ejecutarse en el mismo despliegue que V32_16. La guarda de V28 usa una
--      tabla temporal que crea V27, pero V32_16 ya está desplegada (no puede cambiar: su checksum) y no deja ninguna
--      marca en la conexión (Flyway, en MySQL, borra las variables de sesión entre migraciones). Por eso se mira la
--      historia de Flyway: si V32_16 se aplicó hace menos de UNA HORA (en esta misma ejecución o en un despliegue de
--      hace un rato), V32_20 se detiene ANTES de cambiar nada:
--        Table '<esquema>.v32_20_no_puede_aplicarse_en_el_mismo_despliegue_que_v32_16' doesn't exist
--      En producción V32_16 lleva días aplicada y la guarda no estorba; si salta: `flyway repair` y V32_20 en un
--      despliegue posterior (el plan pide unos días en producción entre la PR-B y la PR-E). Los entornos que migran de
--      cero en una sola ejecución (tests, docker-compose.yml, docker-compose.pruebas.yml, docker-compose.e2e.yml, perfil
--      local) la desactivan con el MISMO placeholder que la guarda de V28, v28_permitir_mismo_despliegue_que_v27 = true
--      (su valor por defecto, en application.properties, es false). Se reutiliza para no exigir un placeholder nuevo a
--      cada entorno y a cada test que migra de cero. La historia es la tabla por defecto, flyway_schema_history (no se
--      configura otra en ningún perfil).
--   1. Comprobación previa, antes de cualquier cambio. Para con un error con nombre si:
--        catalogo_deportes_disciplina_sin_deporte                  alguna disciplina sin deporte_id
--        catalogo_deportes_disciplina_con_codigo_distinto_del_deporte  alguna disciplina cuyo código no es,
--                                                                  byte a byte, el de su deporte
--        catalogo_deportes_grado_en_uso_sin_vinculo                algún grado de un sistema EN USO sin deporte_grado_id
--                                                                  (sistema en uso = el sistema_grados_id de alguna
--                                                                  disciplina, activa o no; la misma regla que el
--                                                                  relleno de V32_16/V32_17 y que
--                                                                  postcheck-catalogo-deportes.sql)
--        catalogo_deportes_grado_sin_uso_sin_vinculo               algún grado SIN sistema en uso (sistema que ninguna
--                                                                  disciplina usa, o sin sistema) sin deporte_grado_id:
--                                                                  el NOT NULL de grado no lo admitiría y V32_16 no lo
--                                                                  pudo enlazar. No se borra nada: se decide a mano.
--      Se informa del primero que falle (en ese orden). Se corrige, `flyway repair` y se vuelve a desplegar.
--   2. disciplina.deporte_id NOT NULL.
--   3. grado.deporte_grado_id NOT NULL.
--      Los dos conservan el tipo que tengan HOY (se lee de information_schema), sus índices, sus únicos
--      (uk_disciplina_organizacion_deporte, uk_grado_sistema_deporte_grado) y sus claves ajenas (fk_disciplina_deporte,
--      fk_grado_deporte_grado, sin ON DELETE SET NULL). Se cambian con foreign_key_checks = 0 (como V32_16): la columna
--      es parte de una clave ajena y los valores ya están comprobados.
--
-- Qué no hace: no cambia ninguna fila ni ningún id; disciplina.codigo y disciplina.nombre se quedan (los usa toda la
-- API). Comparación exacta: los códigos se comparan en binario con CAST(CONVERT(x USING utf8mb4) AS BINARY), como V32_16.

SET @schema_name = DATABASE();

-- ============================================================================
-- 0. Guarda de despliegue: V32_16 no puede haberse aplicado en este mismo despliegue
-- ============================================================================
SET @v32_20_permitir_con_v32_16 = '${v28_permitir_mismo_despliegue_que_v27}';

SELECT COUNT(*) INTO @v32_20_v32_16_reciente
FROM flyway_schema_history h
WHERE h.version = '32.16'
  AND h.success = 1
  AND h.installed_on > NOW() - INTERVAL 1 HOUR;

SET @sql = IF(
    @v32_20_v32_16_reciente > 0 AND @v32_20_permitir_con_v32_16 <> 'true',
    'SELECT 1 FROM v32_20_no_puede_aplicarse_en_el_mismo_despliegue_que_v32_16',
    'SELECT ''v32_20: V32_16 se aplico en un despliegue anterior (o guarda desactivada en pruebas)'''
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ============================================================================
-- 1. Comprobación previa (antes de cualquier cambio)
-- ============================================================================
SET @v32_20_fallo = NULL;

SELECT COUNT(*) INTO @v32_20_n
FROM disciplina d
WHERE d.deporte_id IS NULL;
SET @v32_20_fallo = IF(@v32_20_fallo IS NULL AND @v32_20_n > 0,
    'catalogo_deportes_disciplina_sin_deporte', @v32_20_fallo);

SELECT COUNT(*) INTO @v32_20_n
FROM disciplina d
JOIN deporte p ON p.id = d.deporte_id
WHERE CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) <> CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY);
SET @v32_20_fallo = IF(@v32_20_fallo IS NULL AND @v32_20_n > 0,
    'catalogo_deportes_disciplina_con_codigo_distinto_del_deporte', @v32_20_fallo);

SELECT COUNT(*) INTO @v32_20_n
FROM grado g
WHERE g.deporte_grado_id IS NULL
  AND EXISTS (SELECT 1 FROM disciplina d WHERE d.sistema_grados_id = g.sistema_grados_id);
SET @v32_20_fallo = IF(@v32_20_fallo IS NULL AND @v32_20_n > 0,
    'catalogo_deportes_grado_en_uso_sin_vinculo', @v32_20_fallo);

SELECT COUNT(*) INTO @v32_20_n
FROM grado g
WHERE g.deporte_grado_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM disciplina d WHERE d.sistema_grados_id = g.sistema_grados_id);
SET @v32_20_fallo = IF(@v32_20_fallo IS NULL AND @v32_20_n > 0,
    'catalogo_deportes_grado_sin_uso_sin_vinculo', @v32_20_fallo);

SET @sql = IF(
    @v32_20_fallo IS NULL,
    'SELECT ''v32_20: comprobacion previa limpia''',
    CONCAT('SELECT 1 FROM ', @v32_20_fallo)
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ============================================================================
-- 2 y 3. Vínculos NOT NULL (mismo tipo; índices, únicos y claves ajenas intactos)
-- ============================================================================
SET @fk_checks_previo = @@foreign_key_checks;
SET foreign_key_checks = 0;

SET @sql = (
    SELECT IF(
        c.IS_NULLABLE = 'NO',
        'SELECT ''disciplina.deporte_id already NOT NULL''',
        CONCAT('ALTER TABLE disciplina MODIFY COLUMN deporte_id ', c.COLUMN_TYPE, ' NOT NULL')
    )
    FROM information_schema.COLUMNS c
    WHERE c.TABLE_SCHEMA = @schema_name
      AND c.TABLE_NAME = 'disciplina'
      AND c.COLUMN_NAME = 'deporte_id'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        c.IS_NULLABLE = 'NO',
        'SELECT ''grado.deporte_grado_id already NOT NULL''',
        CONCAT('ALTER TABLE grado MODIFY COLUMN deporte_grado_id ', c.COLUMN_TYPE, ' NOT NULL')
    )
    FROM information_schema.COLUMNS c
    WHERE c.TABLE_SCHEMA = @schema_name
      AND c.TABLE_NAME = 'grado'
      AND c.COLUMN_NAME = 'deporte_grado_id'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET foreign_key_checks = @fk_checks_previo;
