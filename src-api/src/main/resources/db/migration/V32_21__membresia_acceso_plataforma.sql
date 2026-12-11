-- Fase 4, «Darme acceso» (PR #332): la membresía PROPIETARIO que el superadmin de plataforma se da en una escuela
-- (POST /api/plataforma/escuelas/{id}/acceso, AccesoEscuelaService) lleva una marca y NO cuenta como propietario en la
-- regla «la escuela no se queda sin propietario» (409 SIN_PROPIETARIO de GestionMiembrosService). Sin la marca, el
-- propietario real podría irse y dejar al superadmin como único propietario, el superadmin podría quitar al último
-- propietario real y no podría irse si es el único. La marca va en la membresía, no en la cuenta: el superadmin es
-- propietario real de su propia escuela (Moiskimdo, organización 1).
--
-- AMPLÍA: una columna NOT NULL con valor por defecto al final de membresia, y su relleno. No cambia ninguna otra
-- columna, índice ni fila.
--
--   membresia.acceso_plataforma  TRUE: membresía PROPIETARIO creada o reactivada por «Darme acceso»; es propietario a
--                                todos los efectos de permisos, pero no cuenta en el recuento de propietarios y se
--                                puede quitar siempre. FALSE: el resto (toda membresía real).
--
-- Relleno: TRUE en una membresía PROPIETARIO (activa o no) si la PRIMERA fila del registro de acciones de su escuela
-- que habla de ella es de «Darme acceso» y la creó o la reactivó:
--   modulo 'plataforma', resumen exactamente 'PLATAFORMA ACCESO_DADO usuario=#<id>' (la creó: no había ninguna fila
--   PROPIETARIO de esa cuenta en esa escuela) o 'PLATAFORMA ACCESO_REACTIVADO usuario=#<id>' (estaba inactiva),
--   en la misma organizacion_id que la membresía.
-- Filas que hablan de ella (cualquiera anterior, por fecha_evento y, en empate, por id, impide la marca):
--   - 'PLATAFORMA ACCESO_DADO usuario=#<id> sinCambios=SI': ya era propietario activo (real o no).
--   - modulo 'miembros' con 'usuario=#<id> rol=PROPIETARIO' (ROL_DADO, ROL_REACTIVADO, ROL_QUITADO, CARGO_CAMBIADO,
--     MIEMBRO_INVITADO; también el alta de la escuela) o 'MIEMBROS INVITACION_CANCELADA usuario=#<id> …'.
-- Así una membresía real (alta, invitación o gestión de miembros) que después recibe un «Darme acceso» sin cambios o
-- reactivado no se marca: es el caso ambiguo y, ante la duda, cuenta como propietario (como hasta ahora). Una
-- membresía sembrada sin ninguna fila (V20, organización 1) que solo recibe «sinCambios» tampoco. Marcar de más sería
-- peor que no marcar: una membresía marcada se puede quitar siempre.
-- Si la PR #332 se despliega antes, en producción habrá 0, 1 o 2 filas así; si no, ninguna (el UPDATE no toca nada).
--
-- Coste en producción (mysql:8.0): ADD COLUMN ... NOT NULL DEFAULT al final de la tabla es INSTANT (solo metadatos).
-- El UPDATE recorre las membresías PROPIETARIO (pocas) y, por cada una, las filas de registro de módulo 'plataforma' y
-- 'miembros' de su escuela (índices idx_auditoria_evento_modulo e idx_auditoria_evento_organizacion).
-- `desplegar_migrar` para antes la app.
--
-- Vuelta atrás: la imagen anterior arranca sobre este esquema (no conoce la columna: ddl-auto=validate solo mira lo
-- mapeado, y sus INSERT la dejan en FALSE), así que basta con volver a ella; con ella la marca no se aplica (la
-- membresía de «Darme acceso» vuelve a contar). Quitar lo nuevo: ALTER TABLE membresia DROP COLUMN acceso_plataforma.
--
-- Repetible (el DDL de MySQL no es transaccional): la columna lleva su guarda de existencia (information_schema) y el
-- UPDATE solo pone TRUE donde lo dice la regla (nunca pone FALSE). Tras un fallo, `flyway repair` y volver a desplegar.

SET @schema_name = DATABASE();

SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'membresia'
                  AND COLUMN_NAME = 'acceso_plataforma'),
        'SELECT ''membresia.acceso_plataforma already exists''',
        'ALTER TABLE membresia ADD COLUMN acceso_plataforma BOOLEAN NOT NULL DEFAULT FALSE'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

UPDATE membresia m
SET m.acceso_plataforma = TRUE
WHERE m.rol = 'PROPIETARIO'
  AND m.acceso_plataforma = FALSE
  AND EXISTS (
        SELECT 1
        FROM auditoria_evento d
        WHERE d.organizacion_id = m.organizacion_id
          AND d.modulo = 'plataforma'
          AND d.resumen IN (CONCAT('PLATAFORMA ACCESO_DADO usuario=#', m.usuario_id),
                            CONCAT('PLATAFORMA ACCESO_REACTIVADO usuario=#', m.usuario_id))
          AND NOT EXISTS (
                SELECT 1
                FROM auditoria_evento r
                WHERE r.organizacion_id = m.organizacion_id
                  AND (r.fecha_evento < d.fecha_evento OR (r.fecha_evento = d.fecha_evento AND r.id < d.id))
                  AND (
                        (r.modulo = 'plataforma'
                         AND r.resumen = CONCAT('PLATAFORMA ACCESO_DADO usuario=#', m.usuario_id, ' sinCambios=SI'))
                        OR (r.modulo = 'miembros'
                            AND (r.resumen LIKE CONCAT('MIEMBROS % usuario=#', m.usuario_id, ' rol=PROPIETARIO')
                                 OR r.resumen LIKE CONCAT('MIEMBROS % usuario=#', m.usuario_id, ' rol=PROPIETARIO %')
                                 OR r.resumen LIKE CONCAT('MIEMBROS INVITACION_CANCELADA usuario=#', m.usuario_id,
                                                          ' %')))
                  )
          )
  );
