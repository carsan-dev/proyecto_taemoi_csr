-- Exámenes de convocatoria sin cargo o pagados sin cobro (fase-panel-ediciones-simultaneas-plan.md, pieza 1). Solo
-- lectura y SOLO RECUENTOS por convocatoria: sin nombres ni datos personales. Se puede repetir, antes y después de
-- desplegar. No lleva migración.
--
-- Por qué: hasta este arreglo, quitar de una convocatoria a un alumno borraba el cargo, pero la inscripción seguía, sin
-- cargo. Si después se marcaba «Pagado», quedaba pagada sin ningún cobro.
--
-- Tabla 1. Inscripciones sin cargo. Las columnas se solapan:
--   sin_pagar, pagadas      según la propia inscripción; las pagadas no tienen cobro en la caja.
--   quitadas_que_siguen     alguien la quitó (DELETE con 204 en la auditoría) y sigue ahí: es el fallo. La auditoría
--                           guarda 12 meses; en convocatorias más antiguas, 0 no descarta el fallo.
--   quitadas_y_pagadas      de ellas, las pagadas: REVISAR UNA A UNA. O alguien cobró dinero que no está en la caja, o
--                           quedó pagada y devuelta y solo sobra la inscripción.
--   Lo demás son, en principio, inscripciones antiguas, de antes de que el examen tuviera cargo: son correctas.
--
-- Tabla 2. Exámenes con cargo que constan pagados (en la inscripción, en el cargo o en los dos) sin cobro ACTIVO:
--   pagados_sin_cobro       el total. Se reparte entre las tres columnas siguientes, según la fecha de pago (la del cargo
--                           o, si no tiene, la de la inscripción).
--   antes_del_registro      pagados antes de que existiera el registro de cobros (V31_5): es normal.
--   despues_del_registro    debería ser 0. Si no, REVISAR: falta su cobro en la caja.
--   sin_fecha_de_pago       no se sabe cuándo se pagaron: revisar solo si la convocatoria es reciente.
--   Las dos últimas dicen en cuántos de ese total no coinciden la inscripción y el cargo. Deberían ser 0:
--   cargo_sin_pagar         la inscripción dice pagada y su cargo no.
--   inscripcion_sin_pagar   el cargo dice pagado y su inscripción no.
--
-- Una tabla que no sale no tiene filas: nada que revisar. Tras desplegar, sin_pagar y quitadas_que_siguen no deben crecer.

SELECT
  ac.organizacion_id                                AS escuela,
  c.id                                              AS convocatoria,
  c.fecha_convocatoria                              AS fecha,
  COUNT(*)                                          AS sin_cargo,
  SUM(ac.pagado = 0)                                AS sin_pagar,
  SUM(ac.pagado = 1)                                AS pagadas,
  SUM(q.convocatoria_id IS NOT NULL)                AS quitadas_que_siguen,
  SUM(q.convocatoria_id IS NOT NULL AND ac.pagado = 1) AS quitadas_y_pagadas
FROM alumno_convocatoria ac
LEFT JOIN convocatoria c ON c.id = ac.convocatoria_id
LEFT JOIN (
  SELECT DISTINCT s.id AS inscripcion_id, s.convocatoria_id
  FROM alumno_convocatoria s
  JOIN auditoria_evento a
    ON a.endpoint = CONCAT('/api/alumnos/', s.convocatoria_id, '/alumno/', s.alumno_id)
   AND a.organizacion_id = s.organizacion_id AND a.metodo_http = 'DELETE' AND a.estado_http = 204
  WHERE s.producto_alumno_id IS NULL
) q ON q.inscripcion_id = ac.id
WHERE ac.producto_alumno_id IS NULL
GROUP BY ac.organizacion_id, c.id, c.fecha_convocatoria
ORDER BY ac.organizacion_id, c.fecha_convocatoria, c.id;

SELECT
  ac.organizacion_id                                AS escuela,
  c.id                                              AS convocatoria,
  c.fecha_convocatoria                              AS fecha,
  COUNT(*)                                          AS pagados_sin_cobro,
  SUM(COALESCE(pa.fecha_pago, ac.fecha_pago) < r.desde)  AS antes_del_registro,
  SUM(COALESCE(pa.fecha_pago, ac.fecha_pago) >= r.desde) AS despues_del_registro,
  SUM(COALESCE(pa.fecha_pago, ac.fecha_pago) IS NULL)    AS sin_fecha_de_pago,
  SUM(COALESCE(pa.pagado, 0) = 0)                   AS cargo_sin_pagar,
  SUM(COALESCE(ac.pagado, 0) = 0)                   AS inscripcion_sin_pagar
FROM alumno_convocatoria ac
JOIN producto_alumno pa ON pa.id = ac.producto_alumno_id
LEFT JOIN convocatoria c ON c.id = ac.convocatoria_id
CROSS JOIN (SELECT MIN(installed_on) AS desde FROM flyway_schema_history WHERE version = '31.5' AND success = 1) r
WHERE (ac.pagado = 1 OR pa.pagado = 1)
  AND NOT EXISTS (SELECT 1 FROM cobro co WHERE co.producto_alumno_id = pa.id AND co.estado = 'ACTIVO')
GROUP BY ac.organizacion_id, c.id, c.fecha_convocatoria
ORDER BY ac.organizacion_id, c.fecha_convocatoria, c.id;
