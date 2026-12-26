-- Licencias erróneas del 26/12/2026: borra las dos cargas generales (2026 y 2027) con fecha de asignación 01/01/2027.
--
-- Qué hace: dentro de una transacción, bloquea las licencias de esas cargas, vuelve a buscar las candidatas con el mismo
-- criterio que licencias-erroneas-buscar.sql (ahí está explicado), comprueba que son exactamente las que se esperan,
-- deja un evento por cargo en auditoria_evento y las borra de producto_alumno. No toca ninguna otra tabla y no
-- desactiva las claves ajenas.
--
-- Tablas que apuntan a producto_alumno: alumno_convocatoria (clave ajena sin ON DELETE: impediría el borrado), y cobro,
-- movimiento_caja y solicitud (ON DELETE SET NULL: borrar el cargo perdería el enlace sin avisar). Una licencia con una
-- fila en cualquiera de las cuatro no es candidata.
--
-- Guardas: antes de borrar nada, el script se DETIENE con un error «Table '...licencias_parada_<motivo>' doesn't exist»
-- (el cliente mysql en batch para en el primer error y la transacción, sin COMMIT, se deshace al cerrar) si:
--   falta_esperado_2026, falta_esperado_2027   falta la línea SET (los dos son obligatorios, aunque sea 0)
--   referencias_no_previstas                   otra tabla apunta a producto_alumno (con clave ajena o por el nombre)
--   esperado_2026_no_coincide, esperado_2027_no_coincide
--                                              las encontradas no son las que dio el buscador (también al repetirlo)
--   nada_que_borrar                            no hay candidatas y se esperaban 0 y 0
-- Después de borrar, si los recuentos no cuadran se detiene con licencias_parada_recuentos_no_cuadran y se deshace.
--
-- Registro de acciones: el borrado manual (DELETE /api/productos-alumno/{id}) deja un evento DELETE del módulo
-- productos-alumno con el resumen «CARGO CARGO_BORRADO sede=#S cargo=#N». Aquí se deja el mismo, uno por cargo y en la
-- misma transacción, con « script=licencias-erroneas» detrás, el script como endpoint y sin usuario (no se atribuye a
-- nadie). Por no llevar usuario, se ve en la auditoría completa pero no en el «Registro de acciones» del propietario.
--
-- Cómo se ejecuta (bash, desde /opt/taemoi). Lánzalo sin nadie cobrando ni cargando cuotas: producto_alumno no tiene
-- índice por concepto ni por fecha, así que el bloqueo puede alcanzar a muchos más cargos que los candidatos, y quien
-- toque uno espera hasta que acabe. Si es el script el que espera demasiado, se detiene con «Lock wait timeout exceeded»
-- sin cambiar nada: se repite más tarde.
-- Los literales no llevan tildes: no hace falta --default-character-set.
--   1. licencias-erroneas-buscar.sql, para tener A (esperado_2026) y B (esperado_2027).
--   2. Copia de los cargos con esa fecha de asignación, fuera del repositorio:
--      docker exec taemoi-mysql-prod sh -c 'mysqldump --no-create-info --hex-blob --insert-ignore --complete-insert --single-transaction --set-gtid-purged=OFF --no-tablespaces -h 127.0.0.1 -u$MYSQL_USER -p$MYSQL_PASSWORD --where="fecha_asignacion >= 20270101 AND fecha_asignacion < 20270102" $MYSQL_DATABASE producto_alumno' > ~/cargos-antes-de-borrar-licencias.sql
--      Comprueba que tiene contenido y que está entera; si no, no sigas:
--      grep -c "^INSERT" ~/cargos-antes-de-borrar-licencias.sql (1 o más)
--      tail -n 1 ~/cargos-antes-de-borrar-licencias.sql (debe ser «-- Dump completed on ...»)
--   3. El borrado:
--      { echo "SET @esperado_2026 := A; SET @esperado_2027 := B;"; cat docs/multi-escuela/licencias-erroneas-borrar.sql; } | docker exec -i taemoi-mysql-prod sh -c 'mysql -t -h 127.0.0.1 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE'
--
-- Antes de volver a cargar las licencias de 2027:
--   - El arreglo de la aplicación tiene que estar desplegado: si no, saldrían igual de mal.
--   - Resuelve los ids de 2027 que lista el buscador en la consulta 3 (cobradas, canceladas, referenciadas o con otra
--     fecha). Este script no las borra, y su concepto no es el de la licencia completa, así que la carga general no se
--     salta a esos alumnos: recibirían además la completa.
--
-- Qué debe dar: «guardas superadas»; «antes» con candidatas = A + B; «borradas» con cargos = eventos = A + B; «despues»
-- con candidatas = 0, cargos bajado en A + B y las cuatro tablas de referencia igual; «recuentos cuadran» y «COMMIT
-- hecho». Si sale un error licencias_parada_*, no ha cambiado nada.
--
-- Vuelta atrás: hasta el COMMIT, automática (cualquier error deshace la transacción). Después, con la copia del paso 2,
-- que repone los cargos con su id y se salta los que sigan existiendo:
--   docker exec -i taemoi-mysql-prod sh -c 'mysql -h 127.0.0.1 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE' < ~/cargos-antes-de-borrar-licencias.sql
-- Después, el buscador tiene que volver a dar A y B. Los eventos de auditoría se quedan.

-- Tablas de trabajo de esta conexión (desaparecen al cerrarla)
CREATE TEMPORARY TABLE lic_bloqueadas (id BIGINT NOT NULL PRIMARY KEY);
CREATE TEMPORARY TABLE lic_candidatas (id BIGINT NOT NULL PRIMARY KEY, anio INT NOT NULL, sede_id BIGINT NULL);

START TRANSACTION;

-- ============================================================================
-- 1. Bloqueo y candidatas
-- ============================================================================
-- Primero solo el bloqueo: desde aquí nadie puede cobrar, cancelar ni enlazar estos cargos (un cobro o una solicitud
-- nuevos necesitan la fila del cargo para su clave ajena).
INSERT INTO lic_bloqueadas (id)
SELECT pa.id
FROM producto_alumno pa
WHERE pa.organizacion_id = 1
  AND (pa.concepto LIKE '%LICENCIA FEDERATIVA% DEL 01/09/2026 AL 31/12/2026'
       OR pa.concepto LIKE '%LICENCIA FEDERATIVA% DEL 01/09/2027 AL 31/12/2027')
  AND pa.fecha_asignacion >= '2027-01-01' AND pa.fecha_asignacion < '2027-01-02'
FOR UPDATE;

-- Mismo criterio que licencias-erroneas-buscar.sql, sobre las filas ya bloqueadas.
INSERT INTO lic_candidatas (id, anio, sede_id)
SELECT pa.id, IF(pa.concepto LIKE '%2026', 2026, 2027), pa.sede_id
FROM lic_bloqueadas b
JOIN producto_alumno pa ON pa.id = b.id
JOIN producto p ON p.id = pa.producto_id
WHERE p.tipo = 'LICENCIA'
  AND pa.pagado = FALSE
  AND pa.cancelado_en IS NULL
  AND NOT EXISTS (SELECT 1 FROM cobro c WHERE c.producto_alumno_id = pa.id)
  AND NOT EXISTS (SELECT 1 FROM alumno_convocatoria ac WHERE ac.producto_alumno_id = pa.id)
  AND NOT EXISTS (SELECT 1 FROM movimiento_caja mc WHERE mc.producto_alumno_id = pa.id)
  AND NOT EXISTS (SELECT 1 FROM solicitud s WHERE s.producto_alumno_id = pa.id);

-- ============================================================================
-- 2. Guardas (antes de borrar nada)
-- ============================================================================
SET @lic_2026 = (SELECT COUNT(*) FROM lic_candidatas WHERE anio = 2026);
SET @lic_2027 = (SELECT COUNT(*) FROM lic_candidatas WHERE anio = 2027);
SET @lic_total = @lic_2026 + @lic_2027;
SET @lic_no_previstas = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS col
  WHERE col.TABLE_SCHEMA = DATABASE()
    AND col.TABLE_NAME NOT IN ('cobro', 'alumno_convocatoria', 'movimiento_caja', 'solicitud')
    AND (col.COLUMN_NAME LIKE '%producto_alumno%' OR col.COLUMN_NAME = 'cargo_id'
         OR EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE k
                     WHERE k.TABLE_SCHEMA = col.TABLE_SCHEMA AND k.TABLE_NAME = col.TABLE_NAME
                       AND k.COLUMN_NAME = col.COLUMN_NAME AND k.REFERENCED_TABLE_SCHEMA = DATABASE()
                       AND k.REFERENCED_TABLE_NAME = 'producto_alumno')));

SET @lic_motivo = CASE
  WHEN @esperado_2026 IS NULL THEN 'falta_esperado_2026'
  WHEN @esperado_2027 IS NULL THEN 'falta_esperado_2027'
  WHEN @lic_no_previstas > 0 THEN 'referencias_no_previstas'
  WHEN @lic_2026 <> @esperado_2026 THEN 'esperado_2026_no_coincide'
  WHEN @lic_2027 <> @esperado_2027 THEN 'esperado_2027_no_coincide'
  WHEN @lic_total = 0 THEN 'nada_que_borrar'
  ELSE NULL
END;

SET @sql = IF(@lic_motivo IS NULL,
    'SELECT ''licencias: guardas superadas'' AS guardas',
    CONCAT('SELECT 1 FROM licencias_parada_', @lic_motivo));
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ============================================================================
-- 3. Recuentos antes
-- ============================================================================
SELECT
  (SELECT COUNT(*) FROM producto_alumno),
  (SELECT COUNT(*) FROM producto_alumno pa JOIN lic_candidatas c ON c.id = pa.id),
  (SELECT COUNT(*) FROM cobro WHERE producto_alumno_id IS NOT NULL),
  (SELECT COUNT(*) FROM alumno_convocatoria WHERE producto_alumno_id IS NOT NULL),
  (SELECT COUNT(*) FROM movimiento_caja WHERE producto_alumno_id IS NOT NULL),
  (SELECT COUNT(*) FROM solicitud WHERE producto_alumno_id IS NOT NULL)
INTO @a_cargos, @a_candidatas, @a_cobros, @a_convocatorias, @a_movimientos, @a_solicitudes;

SELECT 'antes' AS momento, @a_cargos AS cargos, @a_candidatas AS candidatas, @lic_2026 AS de_2026,
       @lic_2027 AS de_2027, @a_cobros AS cobros, @a_convocatorias AS convocatorias,
       @a_movimientos AS movimientos_caja, @a_solicitudes AS solicitudes;

-- ============================================================================
-- 4. Registro de acciones y borrado
-- ============================================================================
INSERT INTO auditoria_evento (organizacion_id, fecha_evento, accion, metodo_http, endpoint, modulo, recurso_id,
                              estado_http, usuario_nombre, payload_truncado, resumen)
SELECT 1, UTC_TIMESTAMP(6), 'DELETE', 'DELETE', 'docs/multi-escuela/licencias-erroneas-borrar.sql', 'productos-alumno',
       c.id, 200, 'Script de mantenimiento', FALSE,
       CONCAT('CARGO CARGO_BORRADO sede=#', COALESCE(c.sede_id, 'null'), ' cargo=#', c.id, ' script=licencias-erroneas')
FROM lic_candidatas c
ORDER BY c.id;
SET @b_eventos = ROW_COUNT();

DELETE pa FROM producto_alumno pa JOIN lic_candidatas c ON c.id = pa.id WHERE pa.organizacion_id = 1;
SET @b_cargos = ROW_COUNT();

SELECT 'borradas' AS filas, @b_cargos AS cargos, @b_eventos AS eventos;

-- ============================================================================
-- 5. Recuentos después y comprobación final (si no cuadra, se detiene y se deshace)
-- ============================================================================
SELECT
  (SELECT COUNT(*) FROM producto_alumno),
  (SELECT COUNT(*) FROM producto_alumno pa JOIN lic_candidatas c ON c.id = pa.id),
  (SELECT COUNT(*) FROM cobro WHERE producto_alumno_id IS NOT NULL),
  (SELECT COUNT(*) FROM alumno_convocatoria WHERE producto_alumno_id IS NOT NULL),
  (SELECT COUNT(*) FROM movimiento_caja WHERE producto_alumno_id IS NOT NULL),
  (SELECT COUNT(*) FROM solicitud WHERE producto_alumno_id IS NOT NULL)
INTO @d_cargos, @d_candidatas, @d_cobros, @d_convocatorias, @d_movimientos, @d_solicitudes;

SELECT 'despues' AS momento, @d_cargos AS cargos, @d_candidatas AS candidatas, @d_cobros AS cobros,
       @d_convocatorias AS convocatorias, @d_movimientos AS movimientos_caja, @d_solicitudes AS solicitudes;

SET @lic_cuadra =
      @a_candidatas = @lic_total AND @b_cargos = @lic_total AND @b_eventos = @lic_total
  AND @d_candidatas = 0 AND @d_cargos = @a_cargos - @lic_total
  AND @d_cobros = @a_cobros AND @d_convocatorias = @a_convocatorias
  AND @d_movimientos = @a_movimientos AND @d_solicitudes = @a_solicitudes;

SET @sql = IF(@lic_cuadra = 1,
    'SELECT ''licencias: recuentos cuadran'' AS comprobacion',
    'SELECT 1 FROM licencias_parada_recuentos_no_cuadran');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

COMMIT;

SELECT 'licencias: COMMIT hecho' AS resultado;
