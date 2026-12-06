-- «Mostrar plazas en la web» por grupo (decisión del propietario): apagada, los horarios públicos del grupo no enseñan
-- la ocupación ni el aforo (ni el aviso de «Pocas plazas»), pero sí «Completo» cuando está lleno. La preinscripción y
-- la lista de espera respetan el aforo igual que antes: la columna no entra en ningún cálculo de aforo.
--
-- SOLO AMPLÍA: una columna NOT NULL con valor por defecto al final de grupo. Todos los grupos quedan en TRUE (encendida):
-- ninguno cambia en la web. No cambia ninguna otra columna, índice ni fila. El código anterior sigue funcionando sobre
-- este esquema: no conoce la columna (ddl-auto=validate solo mira lo mapeado) y sus INSERT la dejan en TRUE.
--
--   grupo.mostrar_plazas_web  TRUE: los horarios públicos llevan la ocupación y el aforo de sus turnos (como siempre).
--                             FALSE: solo «completo». Se cambia desde el panel (PUT /api/grupos/{id}); un PUT sin el
--                             campo la conserva.
--
-- Coste en producción (mysql:8.0): ADD COLUMN ... NOT NULL DEFAULT al final de la tabla es INSTANT (solo metadatos).
-- `desplegar_migrar` para antes la app.
--
-- Vuelta atrás: la imagen anterior arranca sobre este esquema, así que basta con volver a ella, sin tocar la base de
-- datos. Quitar lo nuevo olvidaría qué grupos la tienen apagada:
-- ALTER TABLE grupo DROP COLUMN mostrar_plazas_web.
--
-- Repetible (el DDL de MySQL no es transaccional): la columna lleva su guarda de existencia (information_schema, como
-- V32_11) y solo se añade si falta. Tras un fallo, `flyway repair` y volver a desplegar.
-- Comprobación posterior: docs/multi-escuela/postcheck-v32_14-mostrar-plazas.sql.

SET @schema_name = DATABASE();

SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'grupo'
                  AND COLUMN_NAME = 'mostrar_plazas_web'),
        'SELECT ''grupo.mostrar_plazas_web already exists''',
        'ALTER TABLE grupo ADD COLUMN mostrar_plazas_web BOOLEAN NOT NULL DEFAULT TRUE'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
