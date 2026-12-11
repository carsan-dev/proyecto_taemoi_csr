-- Postcheck de V32_21 (membresia.acceso_plataforma). Solo lectura.
-- Esperado: version 32.21 success=1; columna tinyint(1) NOT NULL DEFAULT 0;
-- marcadas = las de «Darme acceso» que crearon o reactivaron (cuadran con las filas PLATAFORMA ACCESO_*);
-- org 1 sin marcadas; ninguna marcada que no sea PROPIETARIO;
-- escuelas sin propietario real activo: solo las que aún tienen la invitación del propietario pendiente
-- (Taekwondo Sierra Sur mientras Antonio no la acepte).
SELECT version, success FROM flyway_schema_history WHERE version = '32.21';
SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'membresia' AND COLUMN_NAME = 'acceso_plataforma';
SELECT organizacion_id, usuario_id, rol, activa, acceso_plataforma FROM membresia WHERE acceso_plataforma = TRUE;
SELECT organizacion_id, accion, resumen, fecha_evento FROM auditoria_evento
 WHERE modulo = 'plataforma' AND resumen LIKE 'PLATAFORMA ACCESO_%' ORDER BY fecha_evento, id;
SELECT COUNT(*) AS marcadas_org1 FROM membresia WHERE organizacion_id = 1 AND acceso_plataforma = TRUE;
SELECT COUNT(*) AS marcadas_no_propietario FROM membresia WHERE acceso_plataforma = TRUE AND rol <> 'PROPIETARIO';
SELECT o.id, o.nombre FROM organizacion o
  LEFT JOIN membresia m ON m.organizacion_id = o.id AND m.rol = 'PROPIETARIO' AND m.activa AND NOT m.acceso_plataforma
 GROUP BY o.id, o.nombre HAVING COUNT(m.id) = 0;
