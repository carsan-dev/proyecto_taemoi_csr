-- Licencias erróneas del 26/12/2026: busca las dos cargas generales que hay que quitar. SOLO LECTURA.
--
-- Qué pasó: el 26/12/2026 se lanzó dos veces la carga general de licencias de la organización 1, primero con el año
-- 2026 (por error) y luego con 2027, las dos con fecha de asignación manual 01/01/2027. Las de 2027 salieron con la
-- parte proporcional («DEL 01/09/2027 AL 31/12/2027»), porque la aplicación miraba el mes de hoy y no el año cargado.
--
-- Candidata (la que borra licencias-erroneas-borrar.sql), si cumple TODO:
--   organización 1; producto de tipo LICENCIA; concepto de licencia federativa que termina en
--   «DEL 01/09/2026 AL 31/12/2026» o «DEL 01/09/2027 AL 31/12/2027»; día de fecha_asignacion 2027-01-01; no pagada;
--   no cancelada; ninguna fila en cobro, en ningún estado; ninguna referencia desde alumno_convocatoria,
--   movimiento_caja ni solicitud (los encargos son filas de solicitud).
-- La fecha es la que separa estas licencias de las proporcionales de 2026 legítimas, cargadas desde septiembre.
-- No se distingue la carga general de una licencia individual puesta con esa misma fecha y ese mismo periodo: primer_id
-- y ultimo_id ayudan a ver si las filas van seguidas.
--
-- Zona horaria: fecha_asignacion es DATETIME (sin zona). La fecha manual se guarda a las 12:00 de la zona del servidor
-- y la conexión de producción escribe en UTC, así que queda a las 12:00 (o a las 11:00) del mismo día: el día es el
-- elegido en la pantalla.
--
-- Cómo se ejecuta (bash, desde /opt/taemoi). Los literales no llevan tildes: no hace falta --default-character-set.
--   docker exec -i taemoi-mysql-prod sh -c 'mysql -t -h 127.0.0.1 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE' < docs/multi-escuela/licencias-erroneas-buscar.sql
--
-- Qué debe dar:
--   1. Candidatas por año, concepto y precio (recuento, importe y primer y último id).
--   2. Las demás licencias con esos periodos, con el motivo por el que NO se borran. Cada una sale una vez, con el
--      primer motivo que cumple.
--   3. De esas, los ids que hay que mirar a mano: las que tienen fecha de asignación 2027-01-01 y todas las de 2027, sea
--      cual sea su fecha. Las de 2027 (columna aviso) hay que resolverlas ANTES de volver a cargar 2027: el borrado no
--      las toca, y la carga general solo se salta a quien ya tiene el mismo concepto. El de estas es otro («DEL
--      01/09/2027 AL 31/12/2027»), así que esos alumnos recibirían además la completa. cobrada = SIN_DATO: pagado NULL.
--   4. esperado_2026 y esperado_2027: los números que recibe el script de borrado.
--   5. referencias_no_previstas = 0. Si no, hay tablas nuevas que apuntan a producto_alumno y el borrado para.
-- Sin nombres ni datos personales: solo ids.

START TRANSACTION READ ONLY;

-- 1. Candidatas
SELECT IF(pa.concepto LIKE '%2026', 2026, 2027) AS anio, pa.concepto, pa.precio, pa.cantidad,
       COUNT(*) AS candidatas, SUM(pa.precio) AS importe, MIN(pa.id) AS primer_id, MAX(pa.id) AS ultimo_id
FROM producto_alumno pa
JOIN producto p ON p.id = pa.producto_id
WHERE pa.organizacion_id = 1
  AND p.tipo = 'LICENCIA'
  AND (pa.concepto LIKE '%LICENCIA FEDERATIVA% DEL 01/09/2026 AL 31/12/2026'
       OR pa.concepto LIKE '%LICENCIA FEDERATIVA% DEL 01/09/2027 AL 31/12/2027')
  AND pa.fecha_asignacion >= '2027-01-01' AND pa.fecha_asignacion < '2027-01-02'
  AND pa.pagado = FALSE
  AND pa.cancelado_en IS NULL
  AND NOT EXISTS (SELECT 1 FROM cobro c WHERE c.producto_alumno_id = pa.id)
  AND NOT EXISTS (SELECT 1 FROM alumno_convocatoria ac WHERE ac.producto_alumno_id = pa.id)
  AND NOT EXISTS (SELECT 1 FROM movimiento_caja mc WHERE mc.producto_alumno_id = pa.id)
  AND NOT EXISTS (SELECT 1 FROM solicitud s WHERE s.producto_alumno_id = pa.id)
GROUP BY anio, pa.concepto, pa.precio, pa.cantidad
ORDER BY anio, pa.concepto, pa.precio, pa.cantidad;

-- 2. Las demás licencias con esos periodos y por qué no se borran
WITH periodo AS (
  SELECT pa.id, pa.precio, IF(pa.concepto LIKE '%2026', 2026, 2027) AS anio,
    CASE
      WHEN pa.pagado IS NULL THEN 'pagado_sin_dato'
      WHEN pa.pagado <> FALSE THEN 'cobrada'
      WHEN EXISTS (SELECT 1 FROM cobro c WHERE c.producto_alumno_id = pa.id) THEN 'con_filas_en_cobro'
      WHEN pa.cancelado_en IS NOT NULL THEN 'cancelada'
      WHEN EXISTS (SELECT 1 FROM alumno_convocatoria ac WHERE ac.producto_alumno_id = pa.id)
        THEN 'referenciada_por_alumno_convocatoria'
      WHEN EXISTS (SELECT 1 FROM movimiento_caja mc WHERE mc.producto_alumno_id = pa.id)
        THEN 'referenciada_por_movimiento_caja'
      WHEN EXISTS (SELECT 1 FROM solicitud s WHERE s.producto_alumno_id = pa.id) THEN 'referenciada_por_solicitud'
      WHEN pa.fecha_asignacion IS NULL OR pa.fecha_asignacion < '2027-01-01' OR pa.fecha_asignacion >= '2027-01-02'
        THEN 'otra_fecha_de_asignacion'
      WHEN p.id IS NULL OR p.tipo <> 'LICENCIA' THEN 'producto_que_no_es_licencia'
      WHEN pa.concepto NOT LIKE '%LICENCIA FEDERATIVA% DEL 01/09/%' THEN 'concepto_que_no_es_licencia_federativa'
      ELSE NULL
    END AS motivo
  FROM producto_alumno pa
  LEFT JOIN producto p ON p.id = pa.producto_id
  WHERE pa.organizacion_id = 1
    AND (pa.concepto LIKE '%DEL 01/09/2026 AL 31/12/2026' OR pa.concepto LIKE '%DEL 01/09/2027 AL 31/12/2027')
)
SELECT anio, motivo AS no_se_borra_por, COUNT(*) AS licencias, SUM(precio) AS importe
FROM periodo
WHERE motivo IS NOT NULL
GROUP BY anio, motivo
ORDER BY anio, motivo;

-- 3. NO son candidatas, pero tienen la fecha de las cargas (2027-01-01) o son de 2027: para mirarlas a mano
SELECT pa.id AS cargo_id, IF(pa.concepto LIKE '%2026', 2026, 2027) AS anio, p.tipo AS tipo_producto,
       DATE(pa.fecha_asignacion) AS asignada,
       CASE WHEN pa.pagado IS NULL THEN 'SIN_DATO' WHEN pa.pagado = FALSE THEN 'NO' ELSE 'SI' END AS cobrada,
       IF(pa.cancelado_en IS NULL, 'NO', 'SI') AS cancelada,
       (SELECT COUNT(*) FROM cobro c WHERE c.producto_alumno_id = pa.id) AS cobros,
       (SELECT COUNT(*) FROM alumno_convocatoria ac WHERE ac.producto_alumno_id = pa.id) AS convocatorias,
       (SELECT COUNT(*) FROM movimiento_caja mc WHERE mc.producto_alumno_id = pa.id) AS movimientos_caja,
       (SELECT COUNT(*) FROM solicitud s WHERE s.producto_alumno_id = pa.id) AS solicitudes,
       IF(pa.concepto LIKE '%2027', 'RESOLVER ANTES DE RECARGAR 2027', '') AS aviso
FROM producto_alumno pa
LEFT JOIN producto p ON p.id = pa.producto_id
WHERE pa.organizacion_id = 1
  AND (pa.concepto LIKE '%DEL 01/09/2026 AL 31/12/2026' OR pa.concepto LIKE '%DEL 01/09/2027 AL 31/12/2027')
  AND (pa.concepto LIKE '%2027'
       OR (pa.fecha_asignacion >= '2027-01-01' AND pa.fecha_asignacion < '2027-01-02'))
  AND (p.id IS NULL OR p.tipo <> 'LICENCIA'
       OR pa.concepto NOT LIKE '%LICENCIA FEDERATIVA% DEL 01/09/%'
       OR pa.pagado IS NULL OR pa.pagado <> FALSE
       OR pa.cancelado_en IS NOT NULL
       OR pa.fecha_asignacion IS NULL OR pa.fecha_asignacion < '2027-01-01' OR pa.fecha_asignacion >= '2027-01-02'
       OR EXISTS (SELECT 1 FROM cobro c WHERE c.producto_alumno_id = pa.id)
       OR EXISTS (SELECT 1 FROM alumno_convocatoria ac WHERE ac.producto_alumno_id = pa.id)
       OR EXISTS (SELECT 1 FROM movimiento_caja mc WHERE mc.producto_alumno_id = pa.id)
       OR EXISTS (SELECT 1 FROM solicitud s WHERE s.producto_alumno_id = pa.id))
ORDER BY pa.id;

-- 4. Totales por año: los números para licencias-erroneas-borrar.sql
SELECT COALESCE(SUM(pa.concepto LIKE '%2026'), 0) AS esperado_2026,
       COALESCE(SUM(pa.concepto LIKE '%2027'), 0) AS esperado_2027,
       COUNT(*) AS total, COALESCE(SUM(pa.precio), 0) AS importe_total
FROM producto_alumno pa
JOIN producto p ON p.id = pa.producto_id
WHERE pa.organizacion_id = 1
  AND p.tipo = 'LICENCIA'
  AND (pa.concepto LIKE '%LICENCIA FEDERATIVA% DEL 01/09/2026 AL 31/12/2026'
       OR pa.concepto LIKE '%LICENCIA FEDERATIVA% DEL 01/09/2027 AL 31/12/2027')
  AND pa.fecha_asignacion >= '2027-01-01' AND pa.fecha_asignacion < '2027-01-02'
  AND pa.pagado = FALSE
  AND pa.cancelado_en IS NULL
  AND NOT EXISTS (SELECT 1 FROM cobro c WHERE c.producto_alumno_id = pa.id)
  AND NOT EXISTS (SELECT 1 FROM alumno_convocatoria ac WHERE ac.producto_alumno_id = pa.id)
  AND NOT EXISTS (SELECT 1 FROM movimiento_caja mc WHERE mc.producto_alumno_id = pa.id)
  AND NOT EXISTS (SELECT 1 FROM solicitud s WHERE s.producto_alumno_id = pa.id);

-- 5. Columnas que apuntan a producto_alumno fuera de las cuatro tablas comprobadas (con o sin clave ajena)
SELECT COUNT(*) AS referencias_no_previstas
FROM information_schema.COLUMNS col
WHERE col.TABLE_SCHEMA = DATABASE()
  AND col.TABLE_NAME NOT IN ('cobro', 'alumno_convocatoria', 'movimiento_caja', 'solicitud')
  AND (col.COLUMN_NAME LIKE '%producto_alumno%' OR col.COLUMN_NAME = 'cargo_id'
       OR EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE k
                   WHERE k.TABLE_SCHEMA = col.TABLE_SCHEMA AND k.TABLE_NAME = col.TABLE_NAME
                     AND k.COLUMN_NAME = col.COLUMN_NAME AND k.REFERENCED_TABLE_SCHEMA = DATABASE()
                     AND k.REFERENCED_TABLE_NAME = 'producto_alumno'));

COMMIT;
