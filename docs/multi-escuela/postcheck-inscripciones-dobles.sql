-- Alumnos inscritos más de una vez en la misma convocatoria (fase-panel-ediciones-simultaneas-plan.md, pieza 2a). Solo
-- lectura y SOLO RECUENTOS por convocatoria: sin nombres ni datos personales. Se puede repetir, antes y después de
-- desplegar. No lleva migración.
--
-- Por qué: hasta este arreglo, inscribir dos veces al mismo alumno creaba dos inscripciones, cada una con su cargo, y
-- después quitarlo de la convocatoria daba un error (500). Ahora la segunda vez responde 409. Las que ya existan no se
-- arreglan solas: hay que mirarlas.
--
--   alumnos_repetidos      alumnos con más de una inscripción en esa convocatoria.
--   inscripciones_de_mas   las que sobran (todas menos una por alumno).
--   con_mas_de_un_pago     de esos alumnos, los que tienen pagada más de una: REVISAR PRIMERO, pueden haber pagado dos
--                          veces el mismo examen. «Pagada» lo dice el cargo; sin cargo, la inscripción.
--   sin_ningun_pago        de esos alumnos, los que no tienen pagada ninguna: deben dos exámenes y es solo uno.
--
-- Si no sale ninguna fila, no hay ninguna. Tras desplegar, no deben crecer.

SELECT
  d.organizacion_id                                 AS escuela,
  c.id                                              AS convocatoria,
  c.fecha_convocatoria                              AS fecha,
  COUNT(*)                                          AS alumnos_repetidos,
  SUM(d.inscripciones - 1)                          AS inscripciones_de_mas,
  SUM(d.pagadas > 1)                                AS con_mas_de_un_pago,
  SUM(d.pagadas = 0)                                AS sin_ningun_pago
FROM (
  SELECT ac.organizacion_id, ac.convocatoria_id, COALESCE(ac.alumno_id, ad.alumno_id) AS alumno,
    COUNT(*)                                        AS inscripciones,
    SUM(COALESCE(IF(pa.id IS NULL, ac.pagado, pa.pagado), 0) = 1) AS pagadas
  FROM alumno_convocatoria ac
  LEFT JOIN alumno_deporte ad ON ad.id = ac.alumno_deporte_id
  LEFT JOIN producto_alumno pa ON pa.id = ac.producto_alumno_id
  WHERE COALESCE(ac.alumno_id, ad.alumno_id) IS NOT NULL
  GROUP BY ac.organizacion_id, ac.convocatoria_id, COALESCE(ac.alumno_id, ad.alumno_id)
  HAVING COUNT(*) > 1
) d
LEFT JOIN convocatoria c ON c.id = d.convocatoria_id
GROUP BY d.organizacion_id, c.id, c.fecha_convocatoria
ORDER BY d.organizacion_id, c.fecha_convocatoria, c.id;
