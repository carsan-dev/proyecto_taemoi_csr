-- Disciplina «Acondicionamiento físico» en la organización 1 (Moiskimdo), decidida por el propietario, con sus cuatro
-- tarifas y su plantilla de preinscripción.
--
--   disciplina  ACONDICIONAMIENTO «Acondicionamiento físico»: como PILATES (V23) — sin sistema de grados, sin
--               competición ni licencia, adulto a los 14, activa, sin productos de licencia ni de competidor,
--               rallas_activas igual que PILATES —; orden: la siguiente al máximo de la organización 1.
--
--   tarifa (importe_adulto e importe_menor NULL, activa, enlazada a la disciplina; orden seguido tras el máximo)
--     ACONDICIONAMIENTO_1_DIA        Acondicionamiento físico · 1 día                       25.00
--     ACONDICIONAMIENTO_2_DIAS       Acondicionamiento físico · 2 días                      40.00
--     ACONDICIONAMIENTO_1_DIA_OTRO   Acondicionamiento físico · 1 día con otro deporte      20.00
--     ACONDICIONAMIENTO_2_DIAS_OTRO  Acondicionamiento físico · 2 días con otro deporte     30.00
--
--   plantilla_preinscripcion  versión 1 activa: copia de la activa (la de versión más alta) de PILATES de la
--               organización 1 — contenido e instrucciones —, con el título cambiado («Pilates» por
--               «Acondicionamiento físico»). La preinscripción pública exige una plantilla activa por disciplina
--               (PreinscripcionService). Si PILATES no tiene plantilla activa, no se crea ninguna.
--
-- La cuantía de la mensualidad sale de alumno_deporte.cuantia_tarifa (el alta la toma del importe de la tarifa); el
-- código no tiene listas fijas de tarifas: las lee del catálogo, como PILATES.
--
-- Alcance y seguridad: SOLO AMPLÍA. Sin cambio de esquema; no cambia ninguna fila existente (ni tarifas, ni
-- inscripciones, ni cargos, ni otras escuelas). Los id se resuelven por organización y código, nunca fijos. Repetible:
-- cada INSERT comprueba con NOT EXISTS que su fila no está (repetirla no inserta nada; si falta solo una tarifa, la
-- añade detrás del máximo de ese momento). Comparación de códigos en binario (la intercalación de las columnas no
-- distingue mayúsculas).
--
-- Código anterior: la imagen anterior funciona igual (lee el catálogo). Vuelta atrás, si no hay inscripciones ni
-- preinscripciones de la disciplina: borrar la plantilla, las cuatro tarifas y la disciplina de la organización 1.
-- Comprobación posterior: docs/multi-escuela/postcheck-v32_13-acondicionamiento.sql.

INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, permite_competicion, requiere_licencia,
                        edad_adulto, orden, activa, producto_licencia_id, producto_competidor_id, rallas_activas)
SELECT 1, 'ACONDICIONAMIENTO', 'Acondicionamiento físico', NULL, FALSE, FALSE, 14, o.siguiente, TRUE, NULL, NULL,
       COALESCE((SELECT p.rallas_activas FROM disciplina p
                 WHERE p.organizacion_id = 1
                   AND CONVERT(p.codigo USING utf8mb4) COLLATE utf8mb4_bin = 'PILATES'
                 LIMIT 1), FALSE)
FROM (SELECT COALESCE(MAX(x.orden), 0) + 1 AS siguiente FROM disciplina x WHERE x.organizacion_id = 1) o
WHERE EXISTS (SELECT 1 FROM organizacion WHERE id = 1)
  AND NOT EXISTS (
    SELECT 1 FROM disciplina x
    WHERE x.organizacion_id = 1
      AND CONVERT(x.codigo USING utf8mb4) COLLATE utf8mb4_bin = 'ACONDICIONAMIENTO'
  );

INSERT INTO tarifa (organizacion_id, disciplina_id, codigo, nombre, importe, importe_adulto, importe_menor, activa,
                    orden)
SELECT 1, n.disciplina_id, n.codigo, n.nombre, n.importe, NULL, NULL, TRUE,
       o.maximo + ROW_NUMBER() OVER (ORDER BY n.posicion)
FROM (
  SELECT t.posicion, t.codigo, t.nombre, t.importe, d.id AS disciplina_id
  FROM (
    SELECT 1 AS posicion, 'ACONDICIONAMIENTO_1_DIA' AS codigo,
           'Acondicionamiento físico · 1 día' AS nombre, CAST(25.00 AS DECIMAL(8,2)) AS importe
    UNION ALL SELECT 2, 'ACONDICIONAMIENTO_2_DIAS', 'Acondicionamiento físico · 2 días', 40.00
    UNION ALL SELECT 3, 'ACONDICIONAMIENTO_1_DIA_OTRO', 'Acondicionamiento físico · 1 día con otro deporte', 20.00
    UNION ALL SELECT 4, 'ACONDICIONAMIENTO_2_DIAS_OTRO', 'Acondicionamiento físico · 2 días con otro deporte', 30.00
  ) t
  JOIN disciplina d
    ON d.organizacion_id = 1
   AND CONVERT(d.codigo USING utf8mb4) COLLATE utf8mb4_bin = 'ACONDICIONAMIENTO'
  WHERE NOT EXISTS (
    SELECT 1 FROM tarifa x
    WHERE x.organizacion_id = 1
      AND CONVERT(x.codigo USING utf8mb4) COLLATE utf8mb4_bin = CONVERT(t.codigo USING utf8mb4) COLLATE utf8mb4_bin
  )
) n
CROSS JOIN (SELECT COALESCE(MAX(x.orden), 0) AS maximo FROM tarifa x WHERE x.organizacion_id = 1) o
ORDER BY n.posicion;

INSERT INTO plantilla_preinscripcion (organizacion_id, disciplina_id, version, activa, contenido, instrucciones,
                                      creada_en)
SELECT 1, d.id, 1, 1,
       CASE
         WHEN NOT JSON_VALID(p.contenido) THEN p.contenido
         WHEN JSON_TYPE(JSON_EXTRACT(p.contenido, '$.titulo')) = 'STRING'
           THEN CAST(JSON_SET(p.contenido, '$.titulo',
                              REPLACE(JSON_UNQUOTE(JSON_EXTRACT(p.contenido, '$.titulo')), 'Pilates',
                                      'Acondicionamiento físico')) AS CHAR CHARACTER SET utf8mb4)
         ELSE p.contenido
       END,
       p.instrucciones, CURRENT_TIMESTAMP(6)
FROM plantilla_preinscripcion p
JOIN disciplina dp
  ON dp.id = p.disciplina_id
 AND dp.organizacion_id = 1
 AND CONVERT(dp.codigo USING utf8mb4) COLLATE utf8mb4_bin = 'PILATES'
JOIN disciplina d
  ON d.organizacion_id = 1
 AND CONVERT(d.codigo USING utf8mb4) COLLATE utf8mb4_bin = 'ACONDICIONAMIENTO'
WHERE p.organizacion_id = 1
  AND p.activa = 1
  AND NOT EXISTS (
    SELECT 1 FROM plantilla_preinscripcion x
    WHERE x.organizacion_id = 1 AND x.disciplina_id = d.id
  )
ORDER BY p.version DESC
LIMIT 1;
