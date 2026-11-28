-- «Apto quitado a mano» (decisión del propietario, tarea nocturna «apto por tiempo»): si una persona quita el apto para
-- examen (el interruptor de la ficha a no, o bajar las rallas desde las 10 medias), la tarea nocturna no lo vuelve a
-- poner hasta el siguiente cambio de grado.
--
-- SOLO AMPLÍA: una columna NOT NULL con valor por defecto al final de alumno_deporte. Todas las filas quedan en FALSE:
-- no se infiere nada del pasado. No cambia ninguna otra columna, índice ni fila. El código anterior sigue funcionando
-- sobre este esquema: no conoce la columna (ddl-auto=validate solo mira lo mapeado) y sus INSERT la dejan en FALSE.
--
--   alumno_deporte.apto_quitado_a_mano  La última decisión sobre el apto fue una persona quitándolo. Lo pone a TRUE,
--                                       en la misma sentencia que apto_para_examen = FALSE, quitar el apto a mano o
--                                       bajar desde las 10 medias; vuelve a FALSE con el cambio de grado o con el
--                                       apto puesto por una persona. Con TRUE, la tarea nocturna no pone apto.
--
-- Coste en producción (mysql:8.0): ADD COLUMN ... NOT NULL DEFAULT al final de la tabla es INSTANT (solo metadatos).
-- `desplegar_migrar` para antes la app.
--
-- Vuelta atrás: la imagen anterior arranca sobre este esquema, así que basta con volver a ella, sin tocar la base de
-- datos. Quitar lo nuevo olvidaría qué aptos se quitaron a mano:
-- ALTER TABLE alumno_deporte DROP COLUMN apto_quitado_a_mano.
--
-- Repetible (el DDL de MySQL no es transaccional): la columna lleva su guarda de existencia (information_schema, como
-- V32_8) y solo se añade si falta. Tras un fallo, `flyway repair` y volver a desplegar.
-- Comprobación posterior: docs/multi-escuela/postcheck-apto-quitado-a-mano.sql.

SET @schema_name = DATABASE();

SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'alumno_deporte'
                  AND COLUMN_NAME = 'apto_quitado_a_mano'),
        'SELECT ''alumno_deporte.apto_quitado_a_mano already exists''',
        'ALTER TABLE alumno_deporte ADD COLUMN apto_quitado_a_mano BOOLEAN NOT NULL DEFAULT FALSE'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
