-- Catálogo común de deportes, PR-B (docs/multi-escuela/fase4-catalogo-deportes-plan.md §4.2): repite el relleno de
-- V32_16 (paso 6) por si entre los despliegues de la PR-A y la PR-B el alta antigua creó una escuela sin vínculos
-- (patrón V26). Sin efecto si ya está al día.
--
--   1. Comprobación previa, antes de cualquier cambio. Para con el mismo error con nombre que V32_16 si alguna
--      disciplina, de cualquier escuela, tiene un código que no es de ningún deporte del molde:
--        catalogo_deportes_disciplina_con_codigo_fuera_del_molde
--      (V32_16 miraba los seis códigos sembrados; aquí, los de la tabla deporte, que es lo mismo mientras la plataforma
--      no cree deportes nuevos antes de este despliegue).
--   2. disciplina.deporte_id por código, solo donde sigue a NULL.
--   3. grado.deporte_grado_id por (deporte de la disciplina que usa su sistema, código), solo donde sigue a NULL y con un
--      grado del molde no retirado (como V32_16).
--   4. grados_sincronizados_en = ahora en las disciplinas con grados que no la tienen.
--
-- Alcance y seguridad: no cambia ningún id ni ninguna columna existente; solo rellena vínculos NULL. Un grado con un
-- código que no está en el molde de su deporte queda sin vínculo, como en V32_16 (lo cuenta
-- postcheck-catalogo-deportes.sql, y V32_18 pararía). Repetible tras un fallo y `flyway repair`.
-- Comparación exacta: códigos en binario con CAST(CONVERT(x USING utf8mb4) AS BINARY), como V32_16.

-- ============================================================================
-- 1. Comprobación previa (antes de cualquier cambio)
-- ============================================================================
SELECT COUNT(*) INTO @v32_17_n
FROM disciplina d
WHERE NOT EXISTS (
    SELECT 1 FROM deporte p
    WHERE CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY)
);

SET @sql = IF(
    @v32_17_n = 0,
    'SELECT ''v32_17: comprobacion previa limpia''',
    'SELECT 1 FROM catalogo_deportes_disciplina_con_codigo_fuera_del_molde'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ============================================================================
-- 2-4. Relleno en todas las escuelas (lo mismo que el paso 6 de V32_16)
-- ============================================================================
UPDATE disciplina d
JOIN deporte p
  ON CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY) = CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY)
SET d.deporte_id = p.id
WHERE d.deporte_id IS NULL;

-- Sin sistemas compartidos (lo comprobó V32_16 y el alta crea uno por disciplina), cada grado en uso tiene una sola
-- disciplina y un solo candidato (uk_grado_sistema_codigo impide dos grados del mismo código en un sistema).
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
