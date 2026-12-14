-- Celebraciones del área de familias: qué subidas de cinturón desde el 30/11/2026 metería carga-ascensos.sql. Se pasa DESPUÉS
-- de desplegar V32_22 y ANTES de la carga (docs/multi-escuela/celebraciones-area-familias-plan.md, «Carga inicial»).
-- SOLO LECTURA: no cambia nada. Sin nombres ni datos personales: ids, deporte, grados y fechas.
--
-- Resultado A. CONFIRMADAS: lo que se cargaría, una por inscripción.
--   alumno_deporte_id   la inscripción: es el id que va en las listas de la carga. alumno_id es el de la ficha
--   grado_anterior      NULL: no consta y no se puede deducir (se celebra sin el cinturón anterior)
--   fecha               el día de la subida: el del registro si lo hay; si no, la fecha de grado
--   prueba              lo que la confirma, siempre un cambio hecho por la aplicación desde un grado inferior:
--     RALLAS            el registro de rayas a 0 al cambiar el grado, que dice de cuál a cuál
--     CONVOCATORIA      el primer cierre de una convocatoria en la que estaba inscrito
--     CARGO             un pase asignado desde el 20/10/2026 y cobrado el mismo día de la fecha de grado
--
-- Resultado B. DUDOSAS: no se cargan salvo que el propietario confirme su alumno_deporte_id. motivo:
--     FICHA_FECHA_ANTIGUA  se envió ese grado en la ficha desde el 30/11, con una fecha de grado anterior. El diálogo guardaba
--                          la fecha del grado de antes, así que puede ser una subida; o se guardó sin cambiar el grado
--     SOLO_FICHA           lo mismo, con la fecha de grado dentro de la ventana
--     CARGO_SIN_GRADO      pagó algo que parece un pase y su producto no dice qué grado concede
--     CARGO_ANTIGUO        pagó el pase de ese grado, pero lo tenía asignado desde antes del 20/10/2026, cuando aún no se
--                          guardaban los cobros: puede ser un pago deshecho y repetido, o una deuda
--     SOLO_PASE            solo consta que ya tenía ese grado al pedirle el siguiente pase
--     CARGO_NO_CUADRA, RALLAS_NO_CUADRA, CONVOCATORIA_NO_CUADRA   hay un registro, pero no encaja con una subida
--     SIN_RASTRO           solo la fecha de grado, o registros que se contradicen
--   Y al final, las que casi seguro no lo son:
--     FECHA_CORREGIDA      ya tenía ese grado antes del 30/11, o solo consta el cambio de fecha
--     NO_SUBE              venía de un grado superior: es una corrección hacia abajo
--
-- Resultado C. Totales por escuela, grupo y motivo. Las EXCLUIDAS no entran ni confirmándolas:
--     YA_GUARDADA          ya tiene una subida: la guardó la aplicación o una carga anterior
--     ALTA                 la fecha de grado es la del alta (altas, preinscripciones e importaciones) sin cambios posteriores
--     MISMO_GRADO          fecha de grado antigua y consta que ya tenía el grado que se envió en la ficha
--     GRADO_INICIAL        está en el primer grado de la progresión
--     SIN_ORDEN, INACTIVA, ANONIMIZADO
--
-- Cada resultado lleva delante su título y, detrás de A y B, cuántas filas tiene: mysql no dibuja nada si no hay ninguna.
-- Los títulos van sin tildes para que se lean igual con cualquier juego de caracteres.
--
-- El bloque entre marcas son las reglas: es idéntico en carga-ascensos.sql (lo comprueba CargaAscensosIntegrationTest). Está
-- repetido porque cada consulta lo necesita entero. Todo lo que se compara es ASCII: no hace falta indicar el juego de
-- caracteres. Tarda unos segundos: recorre el registro de actividad.

-- ======== A. CONFIRMADAS
SELECT 'A) CONFIRMADAS: se cargaran, salvo las que descartes' AS apartado;

SELECT r.alumno_deporte_id, r.alumno_id, r.disciplina AS deporte,
       (SELECT g.codigo FROM grado g WHERE g.id = r.grado_anterior_id) AS grado_anterior, r.grado_nuevo,
       DATE(r.momento) AS fecha, r.prueba
FROM (
WITH
-- >>> bloque comun
peticion AS (
  -- El LIMIT, aquí y en apunte, no recorta nada: obliga a MySQL a recorrer el registro de actividad una sola vez. Sin él, con
  -- las estadísticas de las tablas desfasadas lo recorría una vez por inscripción.
  -- Peticiones terminadas bien que cambian el grado o la fecha de grado, o cierran una convocatoria. recurso_id es el
  -- alumno o la convocatoria. Un JSON con más de 100 niveles es un error para MySQL: no se lee si tiene más corchetes.
  SELECT e.organizacion_id, e.fecha_evento, CONVERT(e.endpoint USING utf8mb4) COLLATE utf8mb4_0900_ai_ci AS endpoint,
         CAST(REGEXP_SUBSTR(SUBSTRING_INDEX(SUBSTRING_INDEX(e.endpoint, '/', 4), '/', -1), '^[0-9]{1,18}$') AS SIGNED)
           AS recurso_id,
         CASE WHEN CHAR_LENGTH(e.payload_json) - CHAR_LENGTH(REPLACE(REPLACE(e.payload_json, '[', ''), '{', '')) > 100
              THEN NULL
              WHEN JSON_VALID(e.payload_json)
              THEN JSON_UNQUOTE(JSON_EXTRACT(e.payload_json, '$.nuevoGrado')) END AS grado_pedido
  FROM auditoria_evento e
  WHERE e.metodo_http = 'PUT' AND e.estado_http BETWEEN 200 AND 299
    AND (e.endpoint LIKE '/api/alumnos/%/grado' OR e.endpoint LIKE '/api/alumnos/%/fecha-grado'
         OR e.endpoint LIKE '/api/convocatorias/%/actualizar-grados')
  LIMIT 1000000000
),
apunte AS (
  -- Apuntes de rayas y de profesores, con los ids que llevan en el resumen. Los pasos de rayas, solo desde el 30/11.
  SELECT e.organizacion_id, e.fecha_evento,
         CASE WHEN e.resumen LIKE 'RALLAS A!_CERO!_POR!_GRADO %' ESCAPE '!' THEN 'RALLAS'
              WHEN e.resumen LIKE 'RALLAS PASO %' THEN 'PASO'
              WHEN e.resumen LIKE 'PROFESOR FECHA!_GRADO!_CAMBIADA %' ESCAPE '!' THEN 'FECHA'
              ELSE 'PASE' END AS tipo,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= alumnoDeporte=#)[0-9]{1,18}') AS SIGNED) AS inscripcion_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoAnterior=#)[0-9]{1,18}') AS SIGNED) AS anterior_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoNuevo=#)[0-9]{1,18}') AS SIGNED) AS nuevo_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoActual=#)[0-9]{1,18}') AS SIGNED) AS actual_id
  FROM auditoria_evento e
  WHERE e.resumen LIKE 'RALLAS A!_CERO!_POR!_GRADO %' ESCAPE '!'
     OR (e.resumen LIKE 'RALLAS PASO %' AND e.fecha_evento >= '2026-11-30')
     OR e.resumen LIKE 'PROFESOR FECHA!_GRADO!_CAMBIADA %' ESCAPE '!' OR e.resumen LIKE 'PROFESOR PASE!_%' ESCAPE '!'
  LIMIT 1000000000
),
suceso AS (
  -- El último suceso desde el 30/11 que deja la inscripción en su grado actual, sea cual sea su fecha de grado: el diálogo
  -- «Actualizar grado» guardaba la fecha del grado anterior.
  SELECT x.id, MAX(x.fecha_evento) AS momento
  FROM (
    SELECT ad.id, t.fecha_evento
    FROM apunte t
    JOIN alumno_deporte ad ON ad.id = t.inscripcion_id AND ad.organizacion_id = t.organizacion_id AND ad.grado_id = t.nuevo_id
    WHERE t.tipo = 'RALLAS' AND t.fecha_evento >= '2026-11-30'
    UNION ALL
    SELECT ad.id, p.fecha_evento
    FROM peticion p
    JOIN alumno_deporte ad ON ad.alumno_id = p.recurso_id AND ad.organizacion_id = p.organizacion_id
    JOIN disciplina d ON d.id = ad.disciplina_id
     AND p.endpoint = CONVERT(CONCAT('/api/alumnos/', ad.alumno_id, '/deportes/', d.codigo, '/grado') USING utf8mb4)
         COLLATE utf8mb4_0900_ai_ci
    JOIN grado g ON g.id = ad.grado_id AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = p.grado_pedido
    WHERE p.fecha_evento >= '2026-11-30'
  ) x
  GROUP BY x.id
),
candidata AS (
  -- LA VENTANA: toda inscripción con grado y, o la fecha de grado desde el 30/11, o uno de esos sucesos. También las que
  -- luego se excluyen. es_alta: la fecha de grado es la del alta (o anterior) y no hay un suceso de un día posterior.
  SELECT ad.id, ad.organizacion_id, ad.alumno_id, ad.disciplina_id, ad.activo, ad.fecha_grado, ad.medias_rallas,
         a.anonimizado_en, d.codigo AS disciplina, g.id AS grado_id, g.codigo, g.orden, g.aplica_a, g.sistema_grados_id,
         z.momento AS suceso, COALESCE(ad.fecha_grado < '2026-11-30', TRUE) AS fecha_antigua,
         (ad.fecha_grado <= ad.fecha_alta_inicial AND COALESCE(DATE(z.momento) <= ad.fecha_alta_inicial, TRUE))
           OR (ad.fecha_grado = ad.fecha_alta AND COALESCE(DATE(z.momento) <= ad.fecha_alta, TRUE)) AS es_alta,
         (SELECT MIN(p.orden) FROM grado p
           WHERE p.sistema_grados_id = g.sistema_grados_id AND p.aplica_a <> 'NINGUNO') AS primer_orden,
         YEAR(a.fecha_nacimiento) + d.edad_adulto > YEAR(COALESCE(z.momento, ad.fecha_grado)) AS menor,
         YEAR(a.fecha_nacimiento) + d.edad_adulto
           > YEAR(COALESCE(ad.fecha_alta_inicial, ad.fecha_alta, a.fecha_nacimiento)) AS menor_al_alta
  FROM alumno_deporte ad
  JOIN alumno a ON a.id = ad.alumno_id AND a.organizacion_id = ad.organizacion_id
  JOIN disciplina d ON d.id = ad.disciplina_id AND d.organizacion_id = ad.organizacion_id
  JOIN grado g ON g.id = ad.grado_id AND g.organizacion_id = ad.organizacion_id
  LEFT JOIN suceso z ON z.id = ad.id
  WHERE ad.fecha_grado >= '2026-11-30' OR z.id IS NOT NULL
),
cierre AS (
  -- Las convocatorias en las que estaba inscrito, con su primer cierre: es el que sube de grado_actual a grado_siguiente.
  -- Cerrarla otra vez sube un grado más, que la convocatoria no guarda: ese segundo cierre no prueba ninguna subida.
  SELECT c.id, c.sistema_grados_id, MIN(p.fecha_evento) AS fecha_evento, ac.grado_actual, ac.grado_siguiente
  FROM candidata c
  JOIN alumno_convocatoria ac ON ac.alumno_id = c.alumno_id AND ac.organizacion_id = c.organizacion_id
  JOIN convocatoria cv ON cv.id = ac.convocatoria_id AND cv.disciplina_id = c.disciplina_id
  JOIN peticion p ON p.organizacion_id = c.organizacion_id AND p.recurso_id = cv.id
   AND p.endpoint = CONVERT(CONCAT('/api/convocatorias/', cv.id, '/actualizar-grados') USING utf8mb4)
       COLLATE utf8mb4_0900_ai_ci
  GROUP BY c.id, c.sistema_grados_id, ac.id, ac.grado_actual, ac.grado_siguiente
),
cargo AS (
  -- Cargos pagados de su inscripción, con el grado que concede cada uno (las tres primeras reglas de
  -- ProductosCatalogoServiceImpl#buscarCodigoGradoConcedido): el de su producto; si no tiene, el de otro producto con ese
  -- nombre exacto; si no, el de ese nombre sin la disciplina del final. La cuarta regla, nombres contenidos en otro, no
  -- está: depende de listas del código. El momento es el primer cobro, aunque se deshiciera y se volviera a cobrar.
  SELECT x.id, x.concepto, x.tipo, x.concedido, x.momento, x.mismo_dia, x.reciente
  FROM (
    SELECT c.id, pa.concepto, p.tipo,
           COALESCE(
             (SELECT g.codigo FROM grado g WHERE g.id = p.grado_id),
             (SELECT g.codigo FROM producto q JOIN grado g ON g.id = q.grado_id
               WHERE q.organizacion_id = c.organizacion_id
                 AND q.concepto = CONVERT(pa.concepto USING utf8mb4) COLLATE utf8mb4_0900_ai_ci ORDER BY q.id LIMIT 1),
             (SELECT g.codigo FROM producto q JOIN grado g ON g.id = q.grado_id
               WHERE q.organizacion_id = c.organizacion_id AND pa.concepto LIKE '_% - %'
                 AND q.concepto = CONVERT(LEFT(pa.concepto, CHAR_LENGTH(pa.concepto) - 3
                       - CHAR_LENGTH(SUBSTRING_INDEX(pa.concepto, ' - ', -1))) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci
               ORDER BY q.id LIMIT 1)) AS concedido,
           LEAST(pa.fecha_pago, COALESCE((SELECT MIN(LEAST(co.fecha_cobro, co.creado_en)) FROM cobro co
                                           WHERE co.producto_alumno_id = pa.id), pa.fecha_pago)) AS momento,
           -- Conceder el grado pone la fecha de grado en el día en que se cobra.
           (c.fecha_grado = DATE(pa.fecha_pago) OR EXISTS (SELECT 1 FROM cobro co
             WHERE co.producto_alumno_id = pa.id AND DATE(co.creado_en) = c.fecha_grado)) AS mismo_dia,
           -- La tabla cobro existe desde el 19/10/2026 (V31_5). Un pase asignado antes pudo cobrarse sin dejar fila en ella:
           -- si ahora se deshace y se vuelve a cobrar, parece el primer cobro y la fecha de grado pasa a ser la de hoy, con
           -- el mismo grado. O es una deuda de un grado que ya tenía. No prueba una subida.
           COALESCE(pa.fecha_asignacion >= '2026-10-20', FALSE) AS reciente
    FROM candidata c
    JOIN producto_alumno pa ON pa.alumno_deporte_id = c.id AND pa.organizacion_id = c.organizacion_id
     AND pa.pagado = TRUE AND pa.fecha_pago IS NOT NULL
    LEFT JOIN producto p ON p.id = pa.producto_id
    -- Pagar el examen desde la convocatoria no sube el grado: lo sube el cierre.
    WHERE NOT EXISTS (SELECT 1 FROM cobro co WHERE co.producto_alumno_id = pa.id AND co.estado = 'ACTIVO'
                       AND co.origen = 'CONVOCATORIA')
  ) x
),
consta AS (
  -- El grado que consta en cada momento: en un cambio, el anterior justo antes y el nuevo en el momento, con el grado del
  -- que sale (desde_id). confirma: 1 si es un cambio hecho por la aplicación, no solo un grado que consta.
  SELECT c.id, t.fecha_evento - INTERVAL 1 MICROSECOND AS momento, t.anterior_id AS grado_id, 'RALLAS' AS prueba,
         NULL AS desde_id, 0 AS confirma
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'RALLAS'
  UNION ALL
  SELECT c.id, t.fecha_evento, t.nuevo_id, 'RALLAS', t.anterior_id, 1
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'RALLAS'
  UNION ALL
  SELECT c.id, t.fecha_evento, t.actual_id, 'PASE', NULL, 0
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'PASE'
  UNION ALL
  SELECT x.id, x.fecha_evento - INTERVAL 1 MICROSECOND, g.id, 'CONVOCATORIA', NULL, 0
  FROM cierre x JOIN grado g ON g.sistema_grados_id = x.sistema_grados_id
   AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = x.grado_actual
  UNION ALL
  SELECT x.id, x.fecha_evento, g.id, 'CONVOCATORIA', a.id, 1
  FROM cierre x JOIN grado g ON g.sistema_grados_id = x.sistema_grados_id
   AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = x.grado_siguiente
  LEFT JOIN grado a ON a.sistema_grados_id = x.sistema_grados_id
   AND CONVERT(a.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = x.grado_actual
  UNION ALL
  -- Los de un grado superior al actual no dicen nada: no llegaron a subirlo.
  SELECT c.id, k.momento, g.id, 'CARGO', NULL, k.mismo_dia AND k.reciente
  FROM candidata c
  JOIN cargo k ON k.id = c.id
  JOIN grado g ON g.sistema_grados_id = c.sistema_grados_id AND g.codigo = k.concedido AND g.orden <= c.orden
  UNION ALL
  SELECT c.id, p.fecha_evento, g.id, 'FICHA', NULL, 0
  FROM candidata c
  JOIN peticion p ON p.organizacion_id = c.organizacion_id AND p.recurso_id = c.alumno_id
   AND p.endpoint = CONVERT(CONCAT('/api/alumnos/', c.alumno_id, '/deportes/', c.disciplina, '/grado') USING utf8mb4)
       COLLATE utf8mb4_0900_ai_ci
  JOIN grado g ON g.sistema_grados_id = c.sistema_grados_id
   AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = p.grado_pedido
),
estado AS (
  -- sube: ese cambio lo llevó de un grado por debajo del actual al actual, o más arriba (y luego se corrigió).
  SELECT c.id, k.momento, k.prueba, g.id AS grado_id, g.orden, g.orden - c.orden AS diferencia,
         k.confirma = 1 AND IF(k.prueba = 'CARGO', g.orden = c.orden, g.orden >= c.orden AND a.orden < c.orden) AS sube
  FROM consta k
  JOIN candidata c ON c.id = k.id
  JOIN grado g ON g.id = k.grado_id AND g.sistema_grados_id = c.sistema_grados_id AND g.orden IS NOT NULL
  LEFT JOIN grado a ON a.id = k.desde_id AND a.sistema_grados_id = c.sistema_grados_id
),
inferior AS (
  -- El último momento en que consta en un grado por debajo del actual.
  SELECT x.id, x.momento, x.grado_id
  FROM (SELECT e.id, e.momento, e.grado_id,
               ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY e.momento DESC, e.orden DESC, e.prueba) AS n
        FROM estado e WHERE e.diferencia < 0) x
  WHERE x.n = 1
),
subida AS (
  -- El primer momento en que consta en el actual, o por encima, después de ese.
  SELECT x.id, x.momento, x.prueba
  FROM (SELECT e.id, e.momento, e.prueba, ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY e.momento, e.prueba) AS n
        FROM estado e LEFT JOIN inferior i ON i.id = e.id
        WHERE e.diferencia >= 0 AND (i.id IS NULL OR e.momento > i.momento)) x
  WHERE x.n = 1
),
superior AS (
  SELECT DISTINCT e.id FROM estado e WHERE e.diferencia > 0
),
prueba_firme AS (
  -- La primera subida confirmada de la ventana: RALLAS, CONVOCATORIA o CARGO. Un cargo solo, si nunca consta más arriba.
  SELECT x.id, x.momento, x.prueba
  FROM (SELECT e.id, e.momento, e.prueba, ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY e.momento, e.prueba) AS n
        FROM estado e
        LEFT JOIN inferior i ON i.id = e.id
        LEFT JOIN superior m ON m.id = e.id
        WHERE e.sube = 1 AND e.momento >= '2026-11-30' AND (i.id IS NULL OR e.momento > i.momento)
          AND (e.prueba <> 'CARGO' OR m.id IS NULL)) x
  WHERE x.n = 1
),
ya_lo_tenia AS (
  -- Consta en el grado actual antes de que la ficha lo enviara en la ventana: ese envío no lo cambió. Un cargo no basta.
  SELECT e.id
  FROM estado e LEFT JOIN inferior i ON i.id = e.id
  WHERE e.diferencia = 0 AND (i.id IS NULL OR e.momento > i.momento)
  GROUP BY e.id
  HAVING MIN(CASE WHEN e.prueba = 'PASE' OR (e.prueba <> 'CARGO' AND e.momento < '2026-11-30') THEN e.momento END)
       < MIN(CASE WHEN e.prueba = 'FICHA' AND e.momento >= '2026-11-30' THEN e.momento END)
),
cargo_sin_grado AS (
  -- Pagado en la ventana, parece de un pase y no se sabe qué grado concede: pudo subirlo por la cuarta regla.
  SELECT DISTINCT k.id
  FROM cargo k
  WHERE k.concedido IS NULL AND k.momento >= '2026-11-30'
    AND (k.tipo IN ('EXAMEN', 'RECOMPENSA') OR k.concepto LIKE '%EXAMEN%' OR k.concepto LIKE '%RECOMPENSA%'
         OR k.concepto LIKE '%GRADO%' OR k.concepto LIKE '%CINTUR%')
),
cargo_antiguo AS (
  SELECT DISTINCT c.id
  FROM candidata c JOIN cargo k ON k.id = c.id AND k.concedido = c.codigo AND k.mismo_dia AND NOT k.reciente
),
con_rayas AS (
  -- Lo primero que consta es el envío de la ficha y conserva rayas que no se le han puesto después: ese envío no cambió el
  -- grado (se habrían puesto a 0).
  SELECT c.id
  FROM candidata c
  JOIN subida s ON s.id = c.id AND s.prueba = 'FICHA'
  WHERE c.medias_rallas > 0
    AND NOT EXISTS (SELECT 1 FROM apunte t WHERE t.tipo = 'PASO' AND t.inscripcion_id = c.id
                     AND t.organizacion_id = c.organizacion_id AND t.fecha_evento > s.momento)
),
fecha_cambiada AS (
  -- Se le cambió la fecha de grado desde el 30/11.
  SELECT c.id
  FROM candidata c JOIN peticion p ON p.organizacion_id = c.organizacion_id AND p.recurso_id = c.alumno_id
   AND p.endpoint = CONVERT(CONCAT('/api/alumnos/', c.alumno_id, '/deportes/', c.disciplina, '/fecha-grado') USING utf8mb4)
       COLLATE utf8mb4_0900_ai_ci
  WHERE p.fecha_evento >= '2026-11-30'
  UNION
  SELECT c.id
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'FECHA' AND t.fecha_evento >= '2026-11-30'
),
deducido AS (
  -- Los grados desde los que el siguiente, para su edad, es el actual. Los de menores cuentan para un adulto si era
  -- menor al darse de alta: pudo quedarse en uno de ellos.
  SELECT c.id, MIN(p.id) AS grado_id, COUNT(*) AS posibles
  FROM candidata c
  JOIN grado p ON p.sistema_grados_id = c.sistema_grados_id AND p.orden < c.orden
   AND (p.aplica_a IN ('TODOS', IF(c.menor, 'MENORES', 'ADULTOS')) OR (p.aplica_a = 'MENORES' AND c.menor_al_alta))
  WHERE c.menor IS NOT NULL AND c.aplica_a IN ('TODOS', IF(c.menor, 'MENORES', 'ADULTOS'))
    AND NOT EXISTS (SELECT 1 FROM grado q WHERE q.sistema_grados_id = c.sistema_grados_id
                     AND q.orden > p.orden AND q.orden < c.orden AND q.aplica_a IN ('TODOS', IF(c.menor, 'MENORES', 'ADULTOS')))
  GROUP BY c.id
),
clasificada AS (
  -- motivo: NULL si está confirmada.
  SELECT c.id AS alumno_deporte_id, c.organizacion_id, c.alumno_id, c.disciplina, c.grado_id AS grado_nuevo_id,
         c.codigo AS grado_nuevo, COALESCE(i.grado_id, CASE WHEN d.posibles = 1 THEN d.grado_id END) AS grado_anterior_id,
         COALESCE(q.momento, CASE WHEN s.momento >= '2026-11-30' THEN s.momento END, c.suceso,
                  LEAST(c.fecha_grado, CURRENT_DATE)) AS momento,
         q.prueba,
         CASE WHEN c.anonimizado_en IS NOT NULL THEN 'ANONIMIZADO'
              WHEN c.activo IS NOT TRUE THEN 'INACTIVA'
              WHEN EXISTS (SELECT 1 FROM ascenso_grado ya WHERE ya.alumno_deporte_id = c.id) THEN 'YA_GUARDADA'
              WHEN c.es_alta THEN 'ALTA'
              WHEN c.orden IS NULL THEN 'SIN_ORDEN'
              WHEN c.orden <= c.primer_orden THEN 'GRADO_INICIAL'
              WHEN i.id IS NULL AND m.id IS NOT NULL THEN 'NO_SUBE'
              WHEN s.momento < '2026-11-30' AND NOT c.fecha_antigua THEN 'FECHA_CORREGIDA'
              WHEN q.id IS NOT NULL THEN NULL
              WHEN c.fecha_antigua AND (v.id IS NOT NULL OR r.id IS NOT NULL) THEN 'MISMO_GRADO'
              WHEN c.fecha_antigua AND COALESCE(s.prueba, '-') NOT IN ('RALLAS', 'CONVOCATORIA') THEN 'FICHA_FECHA_ANTIGUA'
              WHEN (r.id IS NOT NULL AND i.id IS NULL) OR (s.id IS NULL AND f.id IS NOT NULL) THEN 'FECHA_CORREGIDA'
              WHEN y.id IS NOT NULL THEN 'CARGO_SIN_GRADO'
              WHEN s.prueba = 'FICHA' THEN 'SOLO_FICHA'
              WHEN s.prueba = 'PASE' THEN 'SOLO_PASE'
              WHEN s.prueba = 'CARGO' AND w.id IS NOT NULL THEN 'CARGO_ANTIGUO'
              WHEN s.prueba IS NOT NULL THEN CONCAT(s.prueba, '_NO_CUADRA')
              ELSE 'SIN_RASTRO' END AS motivo
  FROM candidata c
  LEFT JOIN inferior i ON i.id = c.id
  LEFT JOIN subida s ON s.id = c.id
  LEFT JOIN superior m ON m.id = c.id
  LEFT JOIN prueba_firme q ON q.id = c.id
  LEFT JOIN ya_lo_tenia v ON v.id = c.id
  LEFT JOIN cargo_sin_grado y ON y.id = c.id
  LEFT JOIN cargo_antiguo w ON w.id = c.id
  LEFT JOIN con_rayas r ON r.id = c.id
  LEFT JOIN fecha_cambiada f ON f.id = c.id
  LEFT JOIN deducido d ON d.id = c.id
),
resultado AS (
  SELECT r.*, CASE WHEN r.motivo IS NULL THEN 'CONFIRMADA'
                   WHEN r.motivo IN ('ANONIMIZADO', 'INACTIVA', 'YA_GUARDADA', 'ALTA', 'SIN_ORDEN', 'GRADO_INICIAL',
                                     'MISMO_GRADO') THEN 'EXCLUIDA'
                   ELSE 'DUDOSA' END AS grupo
  FROM clasificada r
)
-- <<< bloque comun
SELECT * FROM resultado
) r
WHERE r.grupo = 'CONFIRMADA'
ORDER BY r.organizacion_id, r.momento, r.alumno_deporte_id;

SELECT CONCAT('Filas en A) CONFIRMADAS: ', FOUND_ROWS()) AS apartado;

-- ======== B. DUDOSAS
SELECT 'B) DUDOSAS: no se cargan, salvo las que confirmes' AS apartado;

SELECT r.alumno_deporte_id, r.alumno_id, r.disciplina AS deporte,
       (SELECT g.codigo FROM grado g WHERE g.id = r.grado_anterior_id) AS grado_anterior, r.grado_nuevo,
       DATE(r.momento) AS fecha, r.motivo
FROM (
WITH
-- >>> bloque comun
peticion AS (
  -- El LIMIT, aquí y en apunte, no recorta nada: obliga a MySQL a recorrer el registro de actividad una sola vez. Sin él, con
  -- las estadísticas de las tablas desfasadas lo recorría una vez por inscripción.
  -- Peticiones terminadas bien que cambian el grado o la fecha de grado, o cierran una convocatoria. recurso_id es el
  -- alumno o la convocatoria. Un JSON con más de 100 niveles es un error para MySQL: no se lee si tiene más corchetes.
  SELECT e.organizacion_id, e.fecha_evento, CONVERT(e.endpoint USING utf8mb4) COLLATE utf8mb4_0900_ai_ci AS endpoint,
         CAST(REGEXP_SUBSTR(SUBSTRING_INDEX(SUBSTRING_INDEX(e.endpoint, '/', 4), '/', -1), '^[0-9]{1,18}$') AS SIGNED)
           AS recurso_id,
         CASE WHEN CHAR_LENGTH(e.payload_json) - CHAR_LENGTH(REPLACE(REPLACE(e.payload_json, '[', ''), '{', '')) > 100
              THEN NULL
              WHEN JSON_VALID(e.payload_json)
              THEN JSON_UNQUOTE(JSON_EXTRACT(e.payload_json, '$.nuevoGrado')) END AS grado_pedido
  FROM auditoria_evento e
  WHERE e.metodo_http = 'PUT' AND e.estado_http BETWEEN 200 AND 299
    AND (e.endpoint LIKE '/api/alumnos/%/grado' OR e.endpoint LIKE '/api/alumnos/%/fecha-grado'
         OR e.endpoint LIKE '/api/convocatorias/%/actualizar-grados')
  LIMIT 1000000000
),
apunte AS (
  -- Apuntes de rayas y de profesores, con los ids que llevan en el resumen. Los pasos de rayas, solo desde el 30/11.
  SELECT e.organizacion_id, e.fecha_evento,
         CASE WHEN e.resumen LIKE 'RALLAS A!_CERO!_POR!_GRADO %' ESCAPE '!' THEN 'RALLAS'
              WHEN e.resumen LIKE 'RALLAS PASO %' THEN 'PASO'
              WHEN e.resumen LIKE 'PROFESOR FECHA!_GRADO!_CAMBIADA %' ESCAPE '!' THEN 'FECHA'
              ELSE 'PASE' END AS tipo,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= alumnoDeporte=#)[0-9]{1,18}') AS SIGNED) AS inscripcion_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoAnterior=#)[0-9]{1,18}') AS SIGNED) AS anterior_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoNuevo=#)[0-9]{1,18}') AS SIGNED) AS nuevo_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoActual=#)[0-9]{1,18}') AS SIGNED) AS actual_id
  FROM auditoria_evento e
  WHERE e.resumen LIKE 'RALLAS A!_CERO!_POR!_GRADO %' ESCAPE '!'
     OR (e.resumen LIKE 'RALLAS PASO %' AND e.fecha_evento >= '2026-11-30')
     OR e.resumen LIKE 'PROFESOR FECHA!_GRADO!_CAMBIADA %' ESCAPE '!' OR e.resumen LIKE 'PROFESOR PASE!_%' ESCAPE '!'
  LIMIT 1000000000
),
suceso AS (
  -- El último suceso desde el 30/11 que deja la inscripción en su grado actual, sea cual sea su fecha de grado: el diálogo
  -- «Actualizar grado» guardaba la fecha del grado anterior.
  SELECT x.id, MAX(x.fecha_evento) AS momento
  FROM (
    SELECT ad.id, t.fecha_evento
    FROM apunte t
    JOIN alumno_deporte ad ON ad.id = t.inscripcion_id AND ad.organizacion_id = t.organizacion_id AND ad.grado_id = t.nuevo_id
    WHERE t.tipo = 'RALLAS' AND t.fecha_evento >= '2026-11-30'
    UNION ALL
    SELECT ad.id, p.fecha_evento
    FROM peticion p
    JOIN alumno_deporte ad ON ad.alumno_id = p.recurso_id AND ad.organizacion_id = p.organizacion_id
    JOIN disciplina d ON d.id = ad.disciplina_id
     AND p.endpoint = CONVERT(CONCAT('/api/alumnos/', ad.alumno_id, '/deportes/', d.codigo, '/grado') USING utf8mb4)
         COLLATE utf8mb4_0900_ai_ci
    JOIN grado g ON g.id = ad.grado_id AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = p.grado_pedido
    WHERE p.fecha_evento >= '2026-11-30'
  ) x
  GROUP BY x.id
),
candidata AS (
  -- LA VENTANA: toda inscripción con grado y, o la fecha de grado desde el 30/11, o uno de esos sucesos. También las que
  -- luego se excluyen. es_alta: la fecha de grado es la del alta (o anterior) y no hay un suceso de un día posterior.
  SELECT ad.id, ad.organizacion_id, ad.alumno_id, ad.disciplina_id, ad.activo, ad.fecha_grado, ad.medias_rallas,
         a.anonimizado_en, d.codigo AS disciplina, g.id AS grado_id, g.codigo, g.orden, g.aplica_a, g.sistema_grados_id,
         z.momento AS suceso, COALESCE(ad.fecha_grado < '2026-11-30', TRUE) AS fecha_antigua,
         (ad.fecha_grado <= ad.fecha_alta_inicial AND COALESCE(DATE(z.momento) <= ad.fecha_alta_inicial, TRUE))
           OR (ad.fecha_grado = ad.fecha_alta AND COALESCE(DATE(z.momento) <= ad.fecha_alta, TRUE)) AS es_alta,
         (SELECT MIN(p.orden) FROM grado p
           WHERE p.sistema_grados_id = g.sistema_grados_id AND p.aplica_a <> 'NINGUNO') AS primer_orden,
         YEAR(a.fecha_nacimiento) + d.edad_adulto > YEAR(COALESCE(z.momento, ad.fecha_grado)) AS menor,
         YEAR(a.fecha_nacimiento) + d.edad_adulto
           > YEAR(COALESCE(ad.fecha_alta_inicial, ad.fecha_alta, a.fecha_nacimiento)) AS menor_al_alta
  FROM alumno_deporte ad
  JOIN alumno a ON a.id = ad.alumno_id AND a.organizacion_id = ad.organizacion_id
  JOIN disciplina d ON d.id = ad.disciplina_id AND d.organizacion_id = ad.organizacion_id
  JOIN grado g ON g.id = ad.grado_id AND g.organizacion_id = ad.organizacion_id
  LEFT JOIN suceso z ON z.id = ad.id
  WHERE ad.fecha_grado >= '2026-11-30' OR z.id IS NOT NULL
),
cierre AS (
  -- Las convocatorias en las que estaba inscrito, con su primer cierre: es el que sube de grado_actual a grado_siguiente.
  -- Cerrarla otra vez sube un grado más, que la convocatoria no guarda: ese segundo cierre no prueba ninguna subida.
  SELECT c.id, c.sistema_grados_id, MIN(p.fecha_evento) AS fecha_evento, ac.grado_actual, ac.grado_siguiente
  FROM candidata c
  JOIN alumno_convocatoria ac ON ac.alumno_id = c.alumno_id AND ac.organizacion_id = c.organizacion_id
  JOIN convocatoria cv ON cv.id = ac.convocatoria_id AND cv.disciplina_id = c.disciplina_id
  JOIN peticion p ON p.organizacion_id = c.organizacion_id AND p.recurso_id = cv.id
   AND p.endpoint = CONVERT(CONCAT('/api/convocatorias/', cv.id, '/actualizar-grados') USING utf8mb4)
       COLLATE utf8mb4_0900_ai_ci
  GROUP BY c.id, c.sistema_grados_id, ac.id, ac.grado_actual, ac.grado_siguiente
),
cargo AS (
  -- Cargos pagados de su inscripción, con el grado que concede cada uno (las tres primeras reglas de
  -- ProductosCatalogoServiceImpl#buscarCodigoGradoConcedido): el de su producto; si no tiene, el de otro producto con ese
  -- nombre exacto; si no, el de ese nombre sin la disciplina del final. La cuarta regla, nombres contenidos en otro, no
  -- está: depende de listas del código. El momento es el primer cobro, aunque se deshiciera y se volviera a cobrar.
  SELECT x.id, x.concepto, x.tipo, x.concedido, x.momento, x.mismo_dia, x.reciente
  FROM (
    SELECT c.id, pa.concepto, p.tipo,
           COALESCE(
             (SELECT g.codigo FROM grado g WHERE g.id = p.grado_id),
             (SELECT g.codigo FROM producto q JOIN grado g ON g.id = q.grado_id
               WHERE q.organizacion_id = c.organizacion_id
                 AND q.concepto = CONVERT(pa.concepto USING utf8mb4) COLLATE utf8mb4_0900_ai_ci ORDER BY q.id LIMIT 1),
             (SELECT g.codigo FROM producto q JOIN grado g ON g.id = q.grado_id
               WHERE q.organizacion_id = c.organizacion_id AND pa.concepto LIKE '_% - %'
                 AND q.concepto = CONVERT(LEFT(pa.concepto, CHAR_LENGTH(pa.concepto) - 3
                       - CHAR_LENGTH(SUBSTRING_INDEX(pa.concepto, ' - ', -1))) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci
               ORDER BY q.id LIMIT 1)) AS concedido,
           LEAST(pa.fecha_pago, COALESCE((SELECT MIN(LEAST(co.fecha_cobro, co.creado_en)) FROM cobro co
                                           WHERE co.producto_alumno_id = pa.id), pa.fecha_pago)) AS momento,
           -- Conceder el grado pone la fecha de grado en el día en que se cobra.
           (c.fecha_grado = DATE(pa.fecha_pago) OR EXISTS (SELECT 1 FROM cobro co
             WHERE co.producto_alumno_id = pa.id AND DATE(co.creado_en) = c.fecha_grado)) AS mismo_dia,
           -- La tabla cobro existe desde el 19/10/2026 (V31_5). Un pase asignado antes pudo cobrarse sin dejar fila en ella:
           -- si ahora se deshace y se vuelve a cobrar, parece el primer cobro y la fecha de grado pasa a ser la de hoy, con
           -- el mismo grado. O es una deuda de un grado que ya tenía. No prueba una subida.
           COALESCE(pa.fecha_asignacion >= '2026-10-20', FALSE) AS reciente
    FROM candidata c
    JOIN producto_alumno pa ON pa.alumno_deporte_id = c.id AND pa.organizacion_id = c.organizacion_id
     AND pa.pagado = TRUE AND pa.fecha_pago IS NOT NULL
    LEFT JOIN producto p ON p.id = pa.producto_id
    -- Pagar el examen desde la convocatoria no sube el grado: lo sube el cierre.
    WHERE NOT EXISTS (SELECT 1 FROM cobro co WHERE co.producto_alumno_id = pa.id AND co.estado = 'ACTIVO'
                       AND co.origen = 'CONVOCATORIA')
  ) x
),
consta AS (
  -- El grado que consta en cada momento: en un cambio, el anterior justo antes y el nuevo en el momento, con el grado del
  -- que sale (desde_id). confirma: 1 si es un cambio hecho por la aplicación, no solo un grado que consta.
  SELECT c.id, t.fecha_evento - INTERVAL 1 MICROSECOND AS momento, t.anterior_id AS grado_id, 'RALLAS' AS prueba,
         NULL AS desde_id, 0 AS confirma
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'RALLAS'
  UNION ALL
  SELECT c.id, t.fecha_evento, t.nuevo_id, 'RALLAS', t.anterior_id, 1
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'RALLAS'
  UNION ALL
  SELECT c.id, t.fecha_evento, t.actual_id, 'PASE', NULL, 0
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'PASE'
  UNION ALL
  SELECT x.id, x.fecha_evento - INTERVAL 1 MICROSECOND, g.id, 'CONVOCATORIA', NULL, 0
  FROM cierre x JOIN grado g ON g.sistema_grados_id = x.sistema_grados_id
   AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = x.grado_actual
  UNION ALL
  SELECT x.id, x.fecha_evento, g.id, 'CONVOCATORIA', a.id, 1
  FROM cierre x JOIN grado g ON g.sistema_grados_id = x.sistema_grados_id
   AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = x.grado_siguiente
  LEFT JOIN grado a ON a.sistema_grados_id = x.sistema_grados_id
   AND CONVERT(a.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = x.grado_actual
  UNION ALL
  -- Los de un grado superior al actual no dicen nada: no llegaron a subirlo.
  SELECT c.id, k.momento, g.id, 'CARGO', NULL, k.mismo_dia AND k.reciente
  FROM candidata c
  JOIN cargo k ON k.id = c.id
  JOIN grado g ON g.sistema_grados_id = c.sistema_grados_id AND g.codigo = k.concedido AND g.orden <= c.orden
  UNION ALL
  SELECT c.id, p.fecha_evento, g.id, 'FICHA', NULL, 0
  FROM candidata c
  JOIN peticion p ON p.organizacion_id = c.organizacion_id AND p.recurso_id = c.alumno_id
   AND p.endpoint = CONVERT(CONCAT('/api/alumnos/', c.alumno_id, '/deportes/', c.disciplina, '/grado') USING utf8mb4)
       COLLATE utf8mb4_0900_ai_ci
  JOIN grado g ON g.sistema_grados_id = c.sistema_grados_id
   AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = p.grado_pedido
),
estado AS (
  -- sube: ese cambio lo llevó de un grado por debajo del actual al actual, o más arriba (y luego se corrigió).
  SELECT c.id, k.momento, k.prueba, g.id AS grado_id, g.orden, g.orden - c.orden AS diferencia,
         k.confirma = 1 AND IF(k.prueba = 'CARGO', g.orden = c.orden, g.orden >= c.orden AND a.orden < c.orden) AS sube
  FROM consta k
  JOIN candidata c ON c.id = k.id
  JOIN grado g ON g.id = k.grado_id AND g.sistema_grados_id = c.sistema_grados_id AND g.orden IS NOT NULL
  LEFT JOIN grado a ON a.id = k.desde_id AND a.sistema_grados_id = c.sistema_grados_id
),
inferior AS (
  -- El último momento en que consta en un grado por debajo del actual.
  SELECT x.id, x.momento, x.grado_id
  FROM (SELECT e.id, e.momento, e.grado_id,
               ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY e.momento DESC, e.orden DESC, e.prueba) AS n
        FROM estado e WHERE e.diferencia < 0) x
  WHERE x.n = 1
),
subida AS (
  -- El primer momento en que consta en el actual, o por encima, después de ese.
  SELECT x.id, x.momento, x.prueba
  FROM (SELECT e.id, e.momento, e.prueba, ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY e.momento, e.prueba) AS n
        FROM estado e LEFT JOIN inferior i ON i.id = e.id
        WHERE e.diferencia >= 0 AND (i.id IS NULL OR e.momento > i.momento)) x
  WHERE x.n = 1
),
superior AS (
  SELECT DISTINCT e.id FROM estado e WHERE e.diferencia > 0
),
prueba_firme AS (
  -- La primera subida confirmada de la ventana: RALLAS, CONVOCATORIA o CARGO. Un cargo solo, si nunca consta más arriba.
  SELECT x.id, x.momento, x.prueba
  FROM (SELECT e.id, e.momento, e.prueba, ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY e.momento, e.prueba) AS n
        FROM estado e
        LEFT JOIN inferior i ON i.id = e.id
        LEFT JOIN superior m ON m.id = e.id
        WHERE e.sube = 1 AND e.momento >= '2026-11-30' AND (i.id IS NULL OR e.momento > i.momento)
          AND (e.prueba <> 'CARGO' OR m.id IS NULL)) x
  WHERE x.n = 1
),
ya_lo_tenia AS (
  -- Consta en el grado actual antes de que la ficha lo enviara en la ventana: ese envío no lo cambió. Un cargo no basta.
  SELECT e.id
  FROM estado e LEFT JOIN inferior i ON i.id = e.id
  WHERE e.diferencia = 0 AND (i.id IS NULL OR e.momento > i.momento)
  GROUP BY e.id
  HAVING MIN(CASE WHEN e.prueba = 'PASE' OR (e.prueba <> 'CARGO' AND e.momento < '2026-11-30') THEN e.momento END)
       < MIN(CASE WHEN e.prueba = 'FICHA' AND e.momento >= '2026-11-30' THEN e.momento END)
),
cargo_sin_grado AS (
  -- Pagado en la ventana, parece de un pase y no se sabe qué grado concede: pudo subirlo por la cuarta regla.
  SELECT DISTINCT k.id
  FROM cargo k
  WHERE k.concedido IS NULL AND k.momento >= '2026-11-30'
    AND (k.tipo IN ('EXAMEN', 'RECOMPENSA') OR k.concepto LIKE '%EXAMEN%' OR k.concepto LIKE '%RECOMPENSA%'
         OR k.concepto LIKE '%GRADO%' OR k.concepto LIKE '%CINTUR%')
),
cargo_antiguo AS (
  SELECT DISTINCT c.id
  FROM candidata c JOIN cargo k ON k.id = c.id AND k.concedido = c.codigo AND k.mismo_dia AND NOT k.reciente
),
con_rayas AS (
  -- Lo primero que consta es el envío de la ficha y conserva rayas que no se le han puesto después: ese envío no cambió el
  -- grado (se habrían puesto a 0).
  SELECT c.id
  FROM candidata c
  JOIN subida s ON s.id = c.id AND s.prueba = 'FICHA'
  WHERE c.medias_rallas > 0
    AND NOT EXISTS (SELECT 1 FROM apunte t WHERE t.tipo = 'PASO' AND t.inscripcion_id = c.id
                     AND t.organizacion_id = c.organizacion_id AND t.fecha_evento > s.momento)
),
fecha_cambiada AS (
  -- Se le cambió la fecha de grado desde el 30/11.
  SELECT c.id
  FROM candidata c JOIN peticion p ON p.organizacion_id = c.organizacion_id AND p.recurso_id = c.alumno_id
   AND p.endpoint = CONVERT(CONCAT('/api/alumnos/', c.alumno_id, '/deportes/', c.disciplina, '/fecha-grado') USING utf8mb4)
       COLLATE utf8mb4_0900_ai_ci
  WHERE p.fecha_evento >= '2026-11-30'
  UNION
  SELECT c.id
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'FECHA' AND t.fecha_evento >= '2026-11-30'
),
deducido AS (
  -- Los grados desde los que el siguiente, para su edad, es el actual. Los de menores cuentan para un adulto si era
  -- menor al darse de alta: pudo quedarse en uno de ellos.
  SELECT c.id, MIN(p.id) AS grado_id, COUNT(*) AS posibles
  FROM candidata c
  JOIN grado p ON p.sistema_grados_id = c.sistema_grados_id AND p.orden < c.orden
   AND (p.aplica_a IN ('TODOS', IF(c.menor, 'MENORES', 'ADULTOS')) OR (p.aplica_a = 'MENORES' AND c.menor_al_alta))
  WHERE c.menor IS NOT NULL AND c.aplica_a IN ('TODOS', IF(c.menor, 'MENORES', 'ADULTOS'))
    AND NOT EXISTS (SELECT 1 FROM grado q WHERE q.sistema_grados_id = c.sistema_grados_id
                     AND q.orden > p.orden AND q.orden < c.orden AND q.aplica_a IN ('TODOS', IF(c.menor, 'MENORES', 'ADULTOS')))
  GROUP BY c.id
),
clasificada AS (
  -- motivo: NULL si está confirmada.
  SELECT c.id AS alumno_deporte_id, c.organizacion_id, c.alumno_id, c.disciplina, c.grado_id AS grado_nuevo_id,
         c.codigo AS grado_nuevo, COALESCE(i.grado_id, CASE WHEN d.posibles = 1 THEN d.grado_id END) AS grado_anterior_id,
         COALESCE(q.momento, CASE WHEN s.momento >= '2026-11-30' THEN s.momento END, c.suceso,
                  LEAST(c.fecha_grado, CURRENT_DATE)) AS momento,
         q.prueba,
         CASE WHEN c.anonimizado_en IS NOT NULL THEN 'ANONIMIZADO'
              WHEN c.activo IS NOT TRUE THEN 'INACTIVA'
              WHEN EXISTS (SELECT 1 FROM ascenso_grado ya WHERE ya.alumno_deporte_id = c.id) THEN 'YA_GUARDADA'
              WHEN c.es_alta THEN 'ALTA'
              WHEN c.orden IS NULL THEN 'SIN_ORDEN'
              WHEN c.orden <= c.primer_orden THEN 'GRADO_INICIAL'
              WHEN i.id IS NULL AND m.id IS NOT NULL THEN 'NO_SUBE'
              WHEN s.momento < '2026-11-30' AND NOT c.fecha_antigua THEN 'FECHA_CORREGIDA'
              WHEN q.id IS NOT NULL THEN NULL
              WHEN c.fecha_antigua AND (v.id IS NOT NULL OR r.id IS NOT NULL) THEN 'MISMO_GRADO'
              WHEN c.fecha_antigua AND COALESCE(s.prueba, '-') NOT IN ('RALLAS', 'CONVOCATORIA') THEN 'FICHA_FECHA_ANTIGUA'
              WHEN (r.id IS NOT NULL AND i.id IS NULL) OR (s.id IS NULL AND f.id IS NOT NULL) THEN 'FECHA_CORREGIDA'
              WHEN y.id IS NOT NULL THEN 'CARGO_SIN_GRADO'
              WHEN s.prueba = 'FICHA' THEN 'SOLO_FICHA'
              WHEN s.prueba = 'PASE' THEN 'SOLO_PASE'
              WHEN s.prueba = 'CARGO' AND w.id IS NOT NULL THEN 'CARGO_ANTIGUO'
              WHEN s.prueba IS NOT NULL THEN CONCAT(s.prueba, '_NO_CUADRA')
              ELSE 'SIN_RASTRO' END AS motivo
  FROM candidata c
  LEFT JOIN inferior i ON i.id = c.id
  LEFT JOIN subida s ON s.id = c.id
  LEFT JOIN superior m ON m.id = c.id
  LEFT JOIN prueba_firme q ON q.id = c.id
  LEFT JOIN ya_lo_tenia v ON v.id = c.id
  LEFT JOIN cargo_sin_grado y ON y.id = c.id
  LEFT JOIN cargo_antiguo w ON w.id = c.id
  LEFT JOIN con_rayas r ON r.id = c.id
  LEFT JOIN fecha_cambiada f ON f.id = c.id
  LEFT JOIN deducido d ON d.id = c.id
),
resultado AS (
  SELECT r.*, CASE WHEN r.motivo IS NULL THEN 'CONFIRMADA'
                   WHEN r.motivo IN ('ANONIMIZADO', 'INACTIVA', 'YA_GUARDADA', 'ALTA', 'SIN_ORDEN', 'GRADO_INICIAL',
                                     'MISMO_GRADO') THEN 'EXCLUIDA'
                   ELSE 'DUDOSA' END AS grupo
  FROM clasificada r
)
-- <<< bloque comun
SELECT * FROM resultado
) r
WHERE r.grupo = 'DUDOSA'
ORDER BY r.organizacion_id, r.motivo IN ('FECHA_CORREGIDA', 'NO_SUBE'), r.motivo, r.alumno_deporte_id;

SELECT CONCAT('Filas en B) DUDOSAS: ', FOUND_ROWS()) AS apartado;

-- ======== C. TOTALES
SELECT 'C) TOTALES: cuantas hay por escuela, grupo y motivo. Las EXCLUIDAS no se cargan nunca' AS apartado;

SELECT r.organizacion_id, r.grupo, COALESCE(r.motivo, '-') AS motivo, COUNT(*) AS inscripciones,
       COALESCE(SUM(r.grado_anterior_id IS NULL), 0) AS sin_grado_anterior
FROM (
WITH
-- >>> bloque comun
peticion AS (
  -- El LIMIT, aquí y en apunte, no recorta nada: obliga a MySQL a recorrer el registro de actividad una sola vez. Sin él, con
  -- las estadísticas de las tablas desfasadas lo recorría una vez por inscripción.
  -- Peticiones terminadas bien que cambian el grado o la fecha de grado, o cierran una convocatoria. recurso_id es el
  -- alumno o la convocatoria. Un JSON con más de 100 niveles es un error para MySQL: no se lee si tiene más corchetes.
  SELECT e.organizacion_id, e.fecha_evento, CONVERT(e.endpoint USING utf8mb4) COLLATE utf8mb4_0900_ai_ci AS endpoint,
         CAST(REGEXP_SUBSTR(SUBSTRING_INDEX(SUBSTRING_INDEX(e.endpoint, '/', 4), '/', -1), '^[0-9]{1,18}$') AS SIGNED)
           AS recurso_id,
         CASE WHEN CHAR_LENGTH(e.payload_json) - CHAR_LENGTH(REPLACE(REPLACE(e.payload_json, '[', ''), '{', '')) > 100
              THEN NULL
              WHEN JSON_VALID(e.payload_json)
              THEN JSON_UNQUOTE(JSON_EXTRACT(e.payload_json, '$.nuevoGrado')) END AS grado_pedido
  FROM auditoria_evento e
  WHERE e.metodo_http = 'PUT' AND e.estado_http BETWEEN 200 AND 299
    AND (e.endpoint LIKE '/api/alumnos/%/grado' OR e.endpoint LIKE '/api/alumnos/%/fecha-grado'
         OR e.endpoint LIKE '/api/convocatorias/%/actualizar-grados')
  LIMIT 1000000000
),
apunte AS (
  -- Apuntes de rayas y de profesores, con los ids que llevan en el resumen. Los pasos de rayas, solo desde el 30/11.
  SELECT e.organizacion_id, e.fecha_evento,
         CASE WHEN e.resumen LIKE 'RALLAS A!_CERO!_POR!_GRADO %' ESCAPE '!' THEN 'RALLAS'
              WHEN e.resumen LIKE 'RALLAS PASO %' THEN 'PASO'
              WHEN e.resumen LIKE 'PROFESOR FECHA!_GRADO!_CAMBIADA %' ESCAPE '!' THEN 'FECHA'
              ELSE 'PASE' END AS tipo,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= alumnoDeporte=#)[0-9]{1,18}') AS SIGNED) AS inscripcion_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoAnterior=#)[0-9]{1,18}') AS SIGNED) AS anterior_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoNuevo=#)[0-9]{1,18}') AS SIGNED) AS nuevo_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoActual=#)[0-9]{1,18}') AS SIGNED) AS actual_id
  FROM auditoria_evento e
  WHERE e.resumen LIKE 'RALLAS A!_CERO!_POR!_GRADO %' ESCAPE '!'
     OR (e.resumen LIKE 'RALLAS PASO %' AND e.fecha_evento >= '2026-11-30')
     OR e.resumen LIKE 'PROFESOR FECHA!_GRADO!_CAMBIADA %' ESCAPE '!' OR e.resumen LIKE 'PROFESOR PASE!_%' ESCAPE '!'
  LIMIT 1000000000
),
suceso AS (
  -- El último suceso desde el 30/11 que deja la inscripción en su grado actual, sea cual sea su fecha de grado: el diálogo
  -- «Actualizar grado» guardaba la fecha del grado anterior.
  SELECT x.id, MAX(x.fecha_evento) AS momento
  FROM (
    SELECT ad.id, t.fecha_evento
    FROM apunte t
    JOIN alumno_deporte ad ON ad.id = t.inscripcion_id AND ad.organizacion_id = t.organizacion_id AND ad.grado_id = t.nuevo_id
    WHERE t.tipo = 'RALLAS' AND t.fecha_evento >= '2026-11-30'
    UNION ALL
    SELECT ad.id, p.fecha_evento
    FROM peticion p
    JOIN alumno_deporte ad ON ad.alumno_id = p.recurso_id AND ad.organizacion_id = p.organizacion_id
    JOIN disciplina d ON d.id = ad.disciplina_id
     AND p.endpoint = CONVERT(CONCAT('/api/alumnos/', ad.alumno_id, '/deportes/', d.codigo, '/grado') USING utf8mb4)
         COLLATE utf8mb4_0900_ai_ci
    JOIN grado g ON g.id = ad.grado_id AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = p.grado_pedido
    WHERE p.fecha_evento >= '2026-11-30'
  ) x
  GROUP BY x.id
),
candidata AS (
  -- LA VENTANA: toda inscripción con grado y, o la fecha de grado desde el 30/11, o uno de esos sucesos. También las que
  -- luego se excluyen. es_alta: la fecha de grado es la del alta (o anterior) y no hay un suceso de un día posterior.
  SELECT ad.id, ad.organizacion_id, ad.alumno_id, ad.disciplina_id, ad.activo, ad.fecha_grado, ad.medias_rallas,
         a.anonimizado_en, d.codigo AS disciplina, g.id AS grado_id, g.codigo, g.orden, g.aplica_a, g.sistema_grados_id,
         z.momento AS suceso, COALESCE(ad.fecha_grado < '2026-11-30', TRUE) AS fecha_antigua,
         (ad.fecha_grado <= ad.fecha_alta_inicial AND COALESCE(DATE(z.momento) <= ad.fecha_alta_inicial, TRUE))
           OR (ad.fecha_grado = ad.fecha_alta AND COALESCE(DATE(z.momento) <= ad.fecha_alta, TRUE)) AS es_alta,
         (SELECT MIN(p.orden) FROM grado p
           WHERE p.sistema_grados_id = g.sistema_grados_id AND p.aplica_a <> 'NINGUNO') AS primer_orden,
         YEAR(a.fecha_nacimiento) + d.edad_adulto > YEAR(COALESCE(z.momento, ad.fecha_grado)) AS menor,
         YEAR(a.fecha_nacimiento) + d.edad_adulto
           > YEAR(COALESCE(ad.fecha_alta_inicial, ad.fecha_alta, a.fecha_nacimiento)) AS menor_al_alta
  FROM alumno_deporte ad
  JOIN alumno a ON a.id = ad.alumno_id AND a.organizacion_id = ad.organizacion_id
  JOIN disciplina d ON d.id = ad.disciplina_id AND d.organizacion_id = ad.organizacion_id
  JOIN grado g ON g.id = ad.grado_id AND g.organizacion_id = ad.organizacion_id
  LEFT JOIN suceso z ON z.id = ad.id
  WHERE ad.fecha_grado >= '2026-11-30' OR z.id IS NOT NULL
),
cierre AS (
  -- Las convocatorias en las que estaba inscrito, con su primer cierre: es el que sube de grado_actual a grado_siguiente.
  -- Cerrarla otra vez sube un grado más, que la convocatoria no guarda: ese segundo cierre no prueba ninguna subida.
  SELECT c.id, c.sistema_grados_id, MIN(p.fecha_evento) AS fecha_evento, ac.grado_actual, ac.grado_siguiente
  FROM candidata c
  JOIN alumno_convocatoria ac ON ac.alumno_id = c.alumno_id AND ac.organizacion_id = c.organizacion_id
  JOIN convocatoria cv ON cv.id = ac.convocatoria_id AND cv.disciplina_id = c.disciplina_id
  JOIN peticion p ON p.organizacion_id = c.organizacion_id AND p.recurso_id = cv.id
   AND p.endpoint = CONVERT(CONCAT('/api/convocatorias/', cv.id, '/actualizar-grados') USING utf8mb4)
       COLLATE utf8mb4_0900_ai_ci
  GROUP BY c.id, c.sistema_grados_id, ac.id, ac.grado_actual, ac.grado_siguiente
),
cargo AS (
  -- Cargos pagados de su inscripción, con el grado que concede cada uno (las tres primeras reglas de
  -- ProductosCatalogoServiceImpl#buscarCodigoGradoConcedido): el de su producto; si no tiene, el de otro producto con ese
  -- nombre exacto; si no, el de ese nombre sin la disciplina del final. La cuarta regla, nombres contenidos en otro, no
  -- está: depende de listas del código. El momento es el primer cobro, aunque se deshiciera y se volviera a cobrar.
  SELECT x.id, x.concepto, x.tipo, x.concedido, x.momento, x.mismo_dia, x.reciente
  FROM (
    SELECT c.id, pa.concepto, p.tipo,
           COALESCE(
             (SELECT g.codigo FROM grado g WHERE g.id = p.grado_id),
             (SELECT g.codigo FROM producto q JOIN grado g ON g.id = q.grado_id
               WHERE q.organizacion_id = c.organizacion_id
                 AND q.concepto = CONVERT(pa.concepto USING utf8mb4) COLLATE utf8mb4_0900_ai_ci ORDER BY q.id LIMIT 1),
             (SELECT g.codigo FROM producto q JOIN grado g ON g.id = q.grado_id
               WHERE q.organizacion_id = c.organizacion_id AND pa.concepto LIKE '_% - %'
                 AND q.concepto = CONVERT(LEFT(pa.concepto, CHAR_LENGTH(pa.concepto) - 3
                       - CHAR_LENGTH(SUBSTRING_INDEX(pa.concepto, ' - ', -1))) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci
               ORDER BY q.id LIMIT 1)) AS concedido,
           LEAST(pa.fecha_pago, COALESCE((SELECT MIN(LEAST(co.fecha_cobro, co.creado_en)) FROM cobro co
                                           WHERE co.producto_alumno_id = pa.id), pa.fecha_pago)) AS momento,
           -- Conceder el grado pone la fecha de grado en el día en que se cobra.
           (c.fecha_grado = DATE(pa.fecha_pago) OR EXISTS (SELECT 1 FROM cobro co
             WHERE co.producto_alumno_id = pa.id AND DATE(co.creado_en) = c.fecha_grado)) AS mismo_dia,
           -- La tabla cobro existe desde el 19/10/2026 (V31_5). Un pase asignado antes pudo cobrarse sin dejar fila en ella:
           -- si ahora se deshace y se vuelve a cobrar, parece el primer cobro y la fecha de grado pasa a ser la de hoy, con
           -- el mismo grado. O es una deuda de un grado que ya tenía. No prueba una subida.
           COALESCE(pa.fecha_asignacion >= '2026-10-20', FALSE) AS reciente
    FROM candidata c
    JOIN producto_alumno pa ON pa.alumno_deporte_id = c.id AND pa.organizacion_id = c.organizacion_id
     AND pa.pagado = TRUE AND pa.fecha_pago IS NOT NULL
    LEFT JOIN producto p ON p.id = pa.producto_id
    -- Pagar el examen desde la convocatoria no sube el grado: lo sube el cierre.
    WHERE NOT EXISTS (SELECT 1 FROM cobro co WHERE co.producto_alumno_id = pa.id AND co.estado = 'ACTIVO'
                       AND co.origen = 'CONVOCATORIA')
  ) x
),
consta AS (
  -- El grado que consta en cada momento: en un cambio, el anterior justo antes y el nuevo en el momento, con el grado del
  -- que sale (desde_id). confirma: 1 si es un cambio hecho por la aplicación, no solo un grado que consta.
  SELECT c.id, t.fecha_evento - INTERVAL 1 MICROSECOND AS momento, t.anterior_id AS grado_id, 'RALLAS' AS prueba,
         NULL AS desde_id, 0 AS confirma
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'RALLAS'
  UNION ALL
  SELECT c.id, t.fecha_evento, t.nuevo_id, 'RALLAS', t.anterior_id, 1
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'RALLAS'
  UNION ALL
  SELECT c.id, t.fecha_evento, t.actual_id, 'PASE', NULL, 0
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'PASE'
  UNION ALL
  SELECT x.id, x.fecha_evento - INTERVAL 1 MICROSECOND, g.id, 'CONVOCATORIA', NULL, 0
  FROM cierre x JOIN grado g ON g.sistema_grados_id = x.sistema_grados_id
   AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = x.grado_actual
  UNION ALL
  SELECT x.id, x.fecha_evento, g.id, 'CONVOCATORIA', a.id, 1
  FROM cierre x JOIN grado g ON g.sistema_grados_id = x.sistema_grados_id
   AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = x.grado_siguiente
  LEFT JOIN grado a ON a.sistema_grados_id = x.sistema_grados_id
   AND CONVERT(a.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = x.grado_actual
  UNION ALL
  -- Los de un grado superior al actual no dicen nada: no llegaron a subirlo.
  SELECT c.id, k.momento, g.id, 'CARGO', NULL, k.mismo_dia AND k.reciente
  FROM candidata c
  JOIN cargo k ON k.id = c.id
  JOIN grado g ON g.sistema_grados_id = c.sistema_grados_id AND g.codigo = k.concedido AND g.orden <= c.orden
  UNION ALL
  SELECT c.id, p.fecha_evento, g.id, 'FICHA', NULL, 0
  FROM candidata c
  JOIN peticion p ON p.organizacion_id = c.organizacion_id AND p.recurso_id = c.alumno_id
   AND p.endpoint = CONVERT(CONCAT('/api/alumnos/', c.alumno_id, '/deportes/', c.disciplina, '/grado') USING utf8mb4)
       COLLATE utf8mb4_0900_ai_ci
  JOIN grado g ON g.sistema_grados_id = c.sistema_grados_id
   AND CONVERT(g.codigo USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = p.grado_pedido
),
estado AS (
  -- sube: ese cambio lo llevó de un grado por debajo del actual al actual, o más arriba (y luego se corrigió).
  SELECT c.id, k.momento, k.prueba, g.id AS grado_id, g.orden, g.orden - c.orden AS diferencia,
         k.confirma = 1 AND IF(k.prueba = 'CARGO', g.orden = c.orden, g.orden >= c.orden AND a.orden < c.orden) AS sube
  FROM consta k
  JOIN candidata c ON c.id = k.id
  JOIN grado g ON g.id = k.grado_id AND g.sistema_grados_id = c.sistema_grados_id AND g.orden IS NOT NULL
  LEFT JOIN grado a ON a.id = k.desde_id AND a.sistema_grados_id = c.sistema_grados_id
),
inferior AS (
  -- El último momento en que consta en un grado por debajo del actual.
  SELECT x.id, x.momento, x.grado_id
  FROM (SELECT e.id, e.momento, e.grado_id,
               ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY e.momento DESC, e.orden DESC, e.prueba) AS n
        FROM estado e WHERE e.diferencia < 0) x
  WHERE x.n = 1
),
subida AS (
  -- El primer momento en que consta en el actual, o por encima, después de ese.
  SELECT x.id, x.momento, x.prueba
  FROM (SELECT e.id, e.momento, e.prueba, ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY e.momento, e.prueba) AS n
        FROM estado e LEFT JOIN inferior i ON i.id = e.id
        WHERE e.diferencia >= 0 AND (i.id IS NULL OR e.momento > i.momento)) x
  WHERE x.n = 1
),
superior AS (
  SELECT DISTINCT e.id FROM estado e WHERE e.diferencia > 0
),
prueba_firme AS (
  -- La primera subida confirmada de la ventana: RALLAS, CONVOCATORIA o CARGO. Un cargo solo, si nunca consta más arriba.
  SELECT x.id, x.momento, x.prueba
  FROM (SELECT e.id, e.momento, e.prueba, ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY e.momento, e.prueba) AS n
        FROM estado e
        LEFT JOIN inferior i ON i.id = e.id
        LEFT JOIN superior m ON m.id = e.id
        WHERE e.sube = 1 AND e.momento >= '2026-11-30' AND (i.id IS NULL OR e.momento > i.momento)
          AND (e.prueba <> 'CARGO' OR m.id IS NULL)) x
  WHERE x.n = 1
),
ya_lo_tenia AS (
  -- Consta en el grado actual antes de que la ficha lo enviara en la ventana: ese envío no lo cambió. Un cargo no basta.
  SELECT e.id
  FROM estado e LEFT JOIN inferior i ON i.id = e.id
  WHERE e.diferencia = 0 AND (i.id IS NULL OR e.momento > i.momento)
  GROUP BY e.id
  HAVING MIN(CASE WHEN e.prueba = 'PASE' OR (e.prueba <> 'CARGO' AND e.momento < '2026-11-30') THEN e.momento END)
       < MIN(CASE WHEN e.prueba = 'FICHA' AND e.momento >= '2026-11-30' THEN e.momento END)
),
cargo_sin_grado AS (
  -- Pagado en la ventana, parece de un pase y no se sabe qué grado concede: pudo subirlo por la cuarta regla.
  SELECT DISTINCT k.id
  FROM cargo k
  WHERE k.concedido IS NULL AND k.momento >= '2026-11-30'
    AND (k.tipo IN ('EXAMEN', 'RECOMPENSA') OR k.concepto LIKE '%EXAMEN%' OR k.concepto LIKE '%RECOMPENSA%'
         OR k.concepto LIKE '%GRADO%' OR k.concepto LIKE '%CINTUR%')
),
cargo_antiguo AS (
  SELECT DISTINCT c.id
  FROM candidata c JOIN cargo k ON k.id = c.id AND k.concedido = c.codigo AND k.mismo_dia AND NOT k.reciente
),
con_rayas AS (
  -- Lo primero que consta es el envío de la ficha y conserva rayas que no se le han puesto después: ese envío no cambió el
  -- grado (se habrían puesto a 0).
  SELECT c.id
  FROM candidata c
  JOIN subida s ON s.id = c.id AND s.prueba = 'FICHA'
  WHERE c.medias_rallas > 0
    AND NOT EXISTS (SELECT 1 FROM apunte t WHERE t.tipo = 'PASO' AND t.inscripcion_id = c.id
                     AND t.organizacion_id = c.organizacion_id AND t.fecha_evento > s.momento)
),
fecha_cambiada AS (
  -- Se le cambió la fecha de grado desde el 30/11.
  SELECT c.id
  FROM candidata c JOIN peticion p ON p.organizacion_id = c.organizacion_id AND p.recurso_id = c.alumno_id
   AND p.endpoint = CONVERT(CONCAT('/api/alumnos/', c.alumno_id, '/deportes/', c.disciplina, '/fecha-grado') USING utf8mb4)
       COLLATE utf8mb4_0900_ai_ci
  WHERE p.fecha_evento >= '2026-11-30'
  UNION
  SELECT c.id
  FROM candidata c JOIN apunte t ON t.inscripcion_id = c.id AND t.organizacion_id = c.organizacion_id
  WHERE t.tipo = 'FECHA' AND t.fecha_evento >= '2026-11-30'
),
deducido AS (
  -- Los grados desde los que el siguiente, para su edad, es el actual. Los de menores cuentan para un adulto si era
  -- menor al darse de alta: pudo quedarse en uno de ellos.
  SELECT c.id, MIN(p.id) AS grado_id, COUNT(*) AS posibles
  FROM candidata c
  JOIN grado p ON p.sistema_grados_id = c.sistema_grados_id AND p.orden < c.orden
   AND (p.aplica_a IN ('TODOS', IF(c.menor, 'MENORES', 'ADULTOS')) OR (p.aplica_a = 'MENORES' AND c.menor_al_alta))
  WHERE c.menor IS NOT NULL AND c.aplica_a IN ('TODOS', IF(c.menor, 'MENORES', 'ADULTOS'))
    AND NOT EXISTS (SELECT 1 FROM grado q WHERE q.sistema_grados_id = c.sistema_grados_id
                     AND q.orden > p.orden AND q.orden < c.orden AND q.aplica_a IN ('TODOS', IF(c.menor, 'MENORES', 'ADULTOS')))
  GROUP BY c.id
),
clasificada AS (
  -- motivo: NULL si está confirmada.
  SELECT c.id AS alumno_deporte_id, c.organizacion_id, c.alumno_id, c.disciplina, c.grado_id AS grado_nuevo_id,
         c.codigo AS grado_nuevo, COALESCE(i.grado_id, CASE WHEN d.posibles = 1 THEN d.grado_id END) AS grado_anterior_id,
         COALESCE(q.momento, CASE WHEN s.momento >= '2026-11-30' THEN s.momento END, c.suceso,
                  LEAST(c.fecha_grado, CURRENT_DATE)) AS momento,
         q.prueba,
         CASE WHEN c.anonimizado_en IS NOT NULL THEN 'ANONIMIZADO'
              WHEN c.activo IS NOT TRUE THEN 'INACTIVA'
              WHEN EXISTS (SELECT 1 FROM ascenso_grado ya WHERE ya.alumno_deporte_id = c.id) THEN 'YA_GUARDADA'
              WHEN c.es_alta THEN 'ALTA'
              WHEN c.orden IS NULL THEN 'SIN_ORDEN'
              WHEN c.orden <= c.primer_orden THEN 'GRADO_INICIAL'
              WHEN i.id IS NULL AND m.id IS NOT NULL THEN 'NO_SUBE'
              WHEN s.momento < '2026-11-30' AND NOT c.fecha_antigua THEN 'FECHA_CORREGIDA'
              WHEN q.id IS NOT NULL THEN NULL
              WHEN c.fecha_antigua AND (v.id IS NOT NULL OR r.id IS NOT NULL) THEN 'MISMO_GRADO'
              WHEN c.fecha_antigua AND COALESCE(s.prueba, '-') NOT IN ('RALLAS', 'CONVOCATORIA') THEN 'FICHA_FECHA_ANTIGUA'
              WHEN (r.id IS NOT NULL AND i.id IS NULL) OR (s.id IS NULL AND f.id IS NOT NULL) THEN 'FECHA_CORREGIDA'
              WHEN y.id IS NOT NULL THEN 'CARGO_SIN_GRADO'
              WHEN s.prueba = 'FICHA' THEN 'SOLO_FICHA'
              WHEN s.prueba = 'PASE' THEN 'SOLO_PASE'
              WHEN s.prueba = 'CARGO' AND w.id IS NOT NULL THEN 'CARGO_ANTIGUO'
              WHEN s.prueba IS NOT NULL THEN CONCAT(s.prueba, '_NO_CUADRA')
              ELSE 'SIN_RASTRO' END AS motivo
  FROM candidata c
  LEFT JOIN inferior i ON i.id = c.id
  LEFT JOIN subida s ON s.id = c.id
  LEFT JOIN superior m ON m.id = c.id
  LEFT JOIN prueba_firme q ON q.id = c.id
  LEFT JOIN ya_lo_tenia v ON v.id = c.id
  LEFT JOIN cargo_sin_grado y ON y.id = c.id
  LEFT JOIN cargo_antiguo w ON w.id = c.id
  LEFT JOIN con_rayas r ON r.id = c.id
  LEFT JOIN fecha_cambiada f ON f.id = c.id
  LEFT JOIN deducido d ON d.id = c.id
),
resultado AS (
  SELECT r.*, CASE WHEN r.motivo IS NULL THEN 'CONFIRMADA'
                   WHEN r.motivo IN ('ANONIMIZADO', 'INACTIVA', 'YA_GUARDADA', 'ALTA', 'SIN_ORDEN', 'GRADO_INICIAL',
                                     'MISMO_GRADO') THEN 'EXCLUIDA'
                   ELSE 'DUDOSA' END AS grupo
  FROM clasificada r
)
-- <<< bloque comun
SELECT * FROM resultado
) r
GROUP BY r.organizacion_id, r.grupo, r.motivo
ORDER BY r.organizacion_id, r.grupo, r.motivo;
