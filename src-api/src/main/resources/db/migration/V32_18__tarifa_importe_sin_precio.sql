-- Catálogo común de deportes, PR-B (docs/multi-escuela/fase4-catalogo-deportes-plan.md §4.2; decisión d593). AMPLIAR.
--
-- SOLO cambia una restricción: tarifa.importe pasa a admitir NULL. NULL = «sin precio»: el alta de una escuela crea por
-- cada deporte elegido un juego fijo de tarifas por defecto, desactivadas y sin precio, que la escuela completa antes
-- de usarlas. El servidor rechaza asignar a un alumno una tarifa desactivada o sin precio (TarifasServiceImpl), así que
-- una tarifa sin precio nunca llega a un cargo.
--
-- Ninguna fila cambia (Moiskimdo y las demás escuelas siguen con sus importes). Se conserva el tipo que tenga HOY la
-- columna (se lee de information_schema), sin DEFAULT nuevo (queda DEFAULT NULL, como cualquier columna NULL sin valor
-- por defecto). MySQL 8.0 hace este cambio INPLACE; tarifa es una tabla pequeña.
--
-- Repetible: si la columna ya admite NULL, no hace nada. El código anterior funciona sobre este esquema (siempre escribe
-- el importe). Volver a NOT NULL exige antes dar precio a las tarifas sin él:
--   SELECT COUNT(*) FROM tarifa WHERE importe IS NULL;
-- La contracción del catálogo de deportes (PR-E) pasa a V32_19.

SET @schema_name = DATABASE();

SET @sql = (
    SELECT IF(
        c.IS_NULLABLE = 'YES',
        'SELECT ''tarifa.importe already nullable''',
        CONCAT('ALTER TABLE tarifa MODIFY COLUMN importe ', c.COLUMN_TYPE, ' NULL')
    )
    FROM information_schema.COLUMNS c
    WHERE c.TABLE_SCHEMA = @schema_name
      AND c.TABLE_NAME = 'tarifa'
      AND c.COLUMN_NAME = 'importe'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
