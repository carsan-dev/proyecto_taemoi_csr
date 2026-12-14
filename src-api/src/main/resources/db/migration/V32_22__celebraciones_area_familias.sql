-- Celebraciones del área de familias (docs/multi-escuela/celebraciones-area-familias-plan.md): cumpleaños y subidas de
-- cinturón. Dos tablas nuevas y la carga de las subidas de las dos últimas semanas. SOLO AMPLÍA: no cambia ninguna tabla,
-- columna ni fila que ya exista.
--
--   ascenso_grado      una fila por subida de grado de una inscripción (alumno_deporte). La escribe
--                      AlumnoDeporteServiceImpl#actualizarGradoPorCodigo en la transacción que cambia el grado.
--     alumno_deporte_id  la inscripción, no el alumno: guardar una subida no bloquea la ficha. Al quitar el deporte, cae.
--     grado_anterior_id  NULL solo en la carga inicial, cuando no consta. Si se borra ese grado del catálogo, NULL.
--     grado_nuevo_id     si se borra ese grado del catálogo, la subida cae con él.
--     carga_inicial      TRUE en las filas que mete esta migración (el postcheck las cuenta). La aplicación no la usa.
--   celebracion_vista  lo que cada cuenta ya ha visto de cada alumno, para no repetirlo en otro dispositivo.
--     tipo, clave        CUMPLEANOS con el año, o CINTURON con el id de la subida.
--     ascenso_id         columna calculada: la clave cuando es CINTURON. Sirve para que la fila caiga con su subida.
--
-- Al borrar la cuenta o el alumno, sus filas caen en cascada. Al anonimizarlo las borra AlumnoServiceImpl#anonimizarAlumno.
--
-- CARGA INICIAL (decisión del propietario): quien subió de grado en las dos últimas semanas ve la celebración. Una subida
-- por inscripción activa con fecha de grado entre el 30/11/2026 (fecha fija, para que no dependa del día del despliegue)
-- y el día en que corre la migración. La fecha sola no basta: también cambia al corregirla a mano y la trae puesta un
-- alta. Por eso se reconstruye lo que consta de cada inscripción, ordenado por momento (CTE estado):
--
--   RALLAS        auditoria_evento, RALLAS A_CERO_POR_GRADO: grado anterior y nuevo exactos (si tenía rayas)
--   CONVOCATORIA  auditoria_evento, cierre de la convocatoria, con los grados de alumno_convocatoria
--   CARGO         producto_alumno pagado de un pase de grado, con el grado de su producto
--   PASE          auditoria_evento, PROFESOR PASE_*: el grado que tenía al pedir el pase
--   FICHA         auditoria_evento, PUT .../grado: el grado elegido en la ficha, sea otro o el mismo
--
-- Solo se carga lo que está confirmado: un cambio hecho por la aplicación (RALLAS, CONVOCATORIA o CARGO) que lo llevó de
-- un grado inferior al actual. FICHA no confirma nada: el formulario envía el grado aunque solo se corrija la fecha. El
-- grado anterior es el último inferior que consta. Motivos por los que una inscripción no entra:
--
--   ANONIMIZADO, INACTIVA
--   ALTA              la fecha de grado es la del alta (o anterior): altas, preinscripciones e importaciones
--   GRADO_INICIAL     está en el primer grado de la progresión
--   SIN_ORDEN         el grado no tiene orden
--   NO_SUBE           consta en un grado superior y en ninguno inferior: es una corrección hacia abajo
--   FECHA_CORREGIDA   ya tenía ese grado antes del 30/11, o solo consta el cambio de fecha
--   DUDOSA            ninguna prueba lo confirma. No toda subida deja una: a mano y sin rayas solo queda FICHA, y un cargo
--                     cuyo producto no tiene grado_id lo concede por su nombre. Si es el nombre exacto de otro producto
--                     se reconoce aquí; si no, el precheck lo señala como CARGO_SIN_GRADO
--
-- El precheck lista las tres últimas. Si el propietario confirma alguna, su id se añade a la lista «confirmada» del
-- bloque antes de fusionar. Después de desplegar ya no es posible.
--
-- Si no consta el grado anterior, se deduce cuando solo un grado lleva al actual para su edad (la misma regla que
-- ProgresionGradosServiceImpl#siguiente); si hay más de uno, NULL.
--
-- El bloque entre las dos marcas es idéntico en docs/multi-escuela/precheck-v32-22.sql (lo comprueba
-- CelebracionesV32_22MigracionIntegrationTest): si cambias uno, cambia el otro.
--
-- Producción (mysql:8.0): crear las tablas es inmediato. La carga recorre auditoria_evento dos veces (unos segundos) y
-- solo inserta en ascenso_grado.
-- Código anterior: ignora las tablas. Vuelta atrás: se pueden quedar, o DROP TABLE celebracion_vista, ascenso_grado.
-- Repetible: las tablas llevan IF NOT EXISTS y la carga se salta las inscripciones que ya tienen una subida. Si falla a
-- medias, la versión nueva no arranca: flyway repair y volver a desplegar.
-- Antes de desplegar: docs/multi-escuela/precheck-v32-22.sql. Después: docs/multi-escuela/postcheck-v32-22.sql.

CREATE TABLE IF NOT EXISTS ascenso_grado (
  id BIGINT NOT NULL AUTO_INCREMENT,
  organizacion_id BIGINT NOT NULL,
  alumno_deporte_id BIGINT NOT NULL,
  grado_anterior_id BIGINT NULL,
  grado_nuevo_id BIGINT NOT NULL,
  momento DATETIME(6) NOT NULL,
  carga_inicial BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (id),
  KEY idx_ascenso_grado_alumno_deporte (alumno_deporte_id),
  KEY idx_ascenso_grado_organizacion (organizacion_id),
  KEY idx_ascenso_grado_anterior (grado_anterior_id),
  KEY idx_ascenso_grado_nuevo (grado_nuevo_id),
  CONSTRAINT fk_ascenso_grado_organizacion FOREIGN KEY (organizacion_id) REFERENCES organizacion(id),
  CONSTRAINT fk_ascenso_grado_alumno_deporte FOREIGN KEY (alumno_deporte_id) REFERENCES alumno_deporte(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_ascenso_grado_anterior FOREIGN KEY (grado_anterior_id) REFERENCES grado(id) ON DELETE SET NULL,
  CONSTRAINT fk_ascenso_grado_nuevo FOREIGN KEY (grado_nuevo_id) REFERENCES grado(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS celebracion_vista (
  id BIGINT NOT NULL AUTO_INCREMENT,
  organizacion_id BIGINT NOT NULL,
  usuario_id BIGINT NOT NULL,
  alumno_id BIGINT NOT NULL,
  -- CUMPLEANOS, CINTURON
  tipo VARCHAR(20) NOT NULL,
  clave BIGINT NOT NULL,
  momento DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  ascenso_id BIGINT GENERATED ALWAYS AS (CASE WHEN tipo = 'CINTURON' THEN clave END) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uk_celebracion_vista (usuario_id, alumno_id, tipo, clave),
  KEY idx_celebracion_vista_alumno (alumno_id),
  KEY idx_celebracion_vista_organizacion (organizacion_id),
  KEY idx_celebracion_vista_ascenso (ascenso_id),
  CONSTRAINT fk_celebracion_vista_organizacion FOREIGN KEY (organizacion_id) REFERENCES organizacion(id),
  CONSTRAINT fk_celebracion_vista_usuario FOREIGN KEY (usuario_id) REFERENCES usuario(id) ON DELETE CASCADE,
  CONSTRAINT fk_celebracion_vista_alumno FOREIGN KEY (alumno_id) REFERENCES alumno(id) ON DELETE CASCADE,
  CONSTRAINT fk_celebracion_vista_ascenso FOREIGN KEY (ascenso_id) REFERENCES ascenso_grado(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO ascenso_grado (organizacion_id, alumno_deporte_id, grado_anterior_id, grado_nuevo_id, momento, carga_inicial)
-- >>> bloque comun
WITH confirmada AS (
  -- LISTA DEL PROPIETARIO: inscripciones (alumno_deporte.id) que el precheck da como DUDOSA, FECHA_CORREGIDA o NO_SUBE y él
  -- confirma que sí subieron. Se añaden ANTES de fusionar, una línea por id y la misma lista en todas las copias:
  --   UNION ALL SELECT 1234
  -- Después de desplegar no se puede cambiar: la migración ya se ha ejecutado y Flyway comprueba que su texto es el mismo.
  SELECT 0 AS id FROM DUAL WHERE FALSE
),
candidata AS (
  -- Toda inscripción con grado y fecha de grado en la ventana, también las que luego se excluyen.
  SELECT ad.id, ad.organizacion_id, ad.alumno_id, ad.disciplina_id, ad.activo, ad.fecha_grado, ad.medias_rallas,
         a.anonimizado_en, d.codigo AS disciplina, g.id AS grado_id, g.codigo, g.orden, g.aplica_a, g.sistema_grados_id,
         (ad.fecha_grado <= ad.fecha_alta_inicial OR ad.fecha_grado = ad.fecha_alta) AS es_alta,
         (SELECT MIN(p.orden) FROM grado p
           WHERE p.sistema_grados_id = g.sistema_grados_id AND p.aplica_a <> 'NINGUNO') AS primer_orden,
         YEAR(a.fecha_nacimiento) + d.edad_adulto > YEAR(ad.fecha_grado) AS menor,
         YEAR(a.fecha_nacimiento) + d.edad_adulto
           > YEAR(COALESCE(ad.fecha_alta_inicial, ad.fecha_alta, a.fecha_nacimiento)) AS menor_al_alta
  FROM alumno_deporte ad
  JOIN alumno a ON a.id = ad.alumno_id AND a.organizacion_id = ad.organizacion_id
  JOIN disciplina d ON d.id = ad.disciplina_id AND d.organizacion_id = ad.organizacion_id
  JOIN grado g ON g.id = ad.grado_id AND g.organizacion_id = ad.organizacion_id
  WHERE ad.fecha_grado BETWEEN '2026-11-30' AND CURRENT_DATE
),
peticion AS (
  -- Peticiones terminadas bien que cambian el grado, la fecha de grado o cierran una convocatoria.
  SELECT e.organizacion_id, e.fecha_evento, CONVERT(e.endpoint USING utf8mb4) COLLATE utf8mb4_0900_ai_ci AS endpoint,
         CASE WHEN JSON_VALID(e.payload_json)
              THEN JSON_UNQUOTE(JSON_EXTRACT(e.payload_json, '$.nuevoGrado')) END AS grado_pedido
  FROM auditoria_evento e
  WHERE e.metodo_http = 'PUT' AND e.estado_http BETWEEN 200 AND 299
    AND (e.endpoint LIKE '/api/alumnos/%/grado' OR e.endpoint LIKE '/api/alumnos/%/fecha-grado'
         OR e.endpoint LIKE '/api/convocatorias/%/actualizar-grados')
),
apunte AS (
  -- Apuntes de rayas y de profesores, con los ids que llevan en el resumen.
  SELECT e.organizacion_id, e.fecha_evento,
         CASE WHEN e.resumen LIKE 'RALLAS A!_CERO!_POR!_GRADO %' ESCAPE '!' THEN 'RALLAS'
              WHEN e.resumen LIKE 'RALLAS PASO %' THEN 'PASO'
              WHEN e.resumen LIKE 'PROFESOR FECHA!_GRADO!_CAMBIADA %' ESCAPE '!' THEN 'FECHA'
              ELSE 'PASE' END AS tipo,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= alumnoDeporte=#)[0-9]+') AS UNSIGNED) AS inscripcion_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoAnterior=#)[0-9]+') AS UNSIGNED) AS anterior_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoNuevo=#)[0-9]+') AS UNSIGNED) AS nuevo_id,
         CAST(REGEXP_SUBSTR(e.resumen, '(?<= gradoActual=#)[0-9]+') AS UNSIGNED) AS actual_id
  FROM auditoria_evento e
  WHERE e.resumen LIKE 'RALLAS A!_CERO!_POR!_GRADO %' ESCAPE '!' OR e.resumen LIKE 'RALLAS PASO %'
     OR e.resumen LIKE 'PROFESOR FECHA!_GRADO!_CAMBIADA %' ESCAPE '!' OR e.resumen LIKE 'PROFESOR PASE!_%' ESCAPE '!'
),
cierre AS (
  -- Cierres de convocatoria en los que estaba inscrito.
  SELECT c.id, c.sistema_grados_id, p.fecha_evento, ac.grado_actual, ac.grado_siguiente
  FROM candidata c
  JOIN alumno_convocatoria ac ON ac.alumno_id = c.alumno_id AND ac.organizacion_id = c.organizacion_id
  JOIN convocatoria cv ON cv.id = ac.convocatoria_id AND cv.disciplina_id = c.disciplina_id
  JOIN peticion p ON p.organizacion_id = c.organizacion_id
   AND p.endpoint = CONVERT(CONCAT('/api/convocatorias/', cv.id, '/actualizar-grados') USING utf8mb4)
       COLLATE utf8mb4_0900_ai_ci
),
cargo AS (
  -- Cargos pagados de su inscripción, con el grado que concede cada uno (las tres primeras reglas de
  -- ProductosCatalogoServiceImpl#buscarCodigoGradoConcedido): el de su producto; si no tiene, el de otro producto con ese
  -- nombre exacto; si no, el de ese nombre sin la disciplina del final. La cuarta regla, nombres contenidos en otro, no
  -- está: depende de listas del código. El momento es el primer cobro, aunque se deshiciera y se volviera a cobrar.
  SELECT x.id, x.concepto, x.tipo, x.concedido, x.momento, x.mismo_dia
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
             WHERE co.producto_alumno_id = pa.id AND DATE(co.creado_en) = c.fecha_grado)) AS mismo_dia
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
  SELECT c.id, k.momento, g.id, 'CARGO', NULL, k.mismo_dia
  FROM candidata c
  JOIN cargo k ON k.id = c.id
  JOIN grado g ON g.sistema_grados_id = c.sistema_grados_id AND g.codigo = k.concedido AND g.orden <= c.orden
  UNION ALL
  SELECT c.id, p.fecha_evento, g.id, 'FICHA', NULL, 0
  FROM candidata c
  JOIN peticion p ON p.organizacion_id = c.organizacion_id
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
  SELECT x.id, x.prueba
  FROM (SELECT e.id, e.prueba, ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY e.momento, e.prueba) AS n
        FROM estado e
        LEFT JOIN inferior i ON i.id = e.id
        LEFT JOIN superior m ON m.id = e.id
        WHERE e.sube = 1 AND e.momento >= '2026-11-30' AND (i.id IS NULL OR e.momento > i.momento)
          AND (e.prueba <> 'CARGO' OR m.id IS NULL)) x
  WHERE x.n = 1
),
cargo_sin_grado AS (
  -- Pagado en la ventana, parece de un pase y no se sabe qué grado concede: pudo subirlo por la cuarta regla.
  SELECT DISTINCT k.id
  FROM cargo k
  WHERE k.concedido IS NULL AND k.momento >= '2026-11-30'
    AND (k.tipo IN ('EXAMEN', 'RECOMPENSA') OR k.concepto LIKE '%EXAMEN%' OR k.concepto LIKE '%RECOMPENSA%'
         OR k.concepto LIKE '%GRADO%' OR k.concepto LIKE '%CINTUR%')
),
con_rayas AS (
  -- Solo consta en la ficha y conserva rayas que no se le han puesto después: el grado no cambió (se pondrían a 0).
  SELECT c.id
  FROM candidata c
  JOIN subida s ON s.id = c.id AND s.prueba = 'FICHA'
  LEFT JOIN inferior i ON i.id = c.id
  WHERE i.id IS NULL AND c.medias_rallas > 0
    AND NOT EXISTS (SELECT 1 FROM apunte t WHERE t.tipo = 'PASO' AND t.inscripcion_id = c.id
                     AND t.organizacion_id = c.organizacion_id AND t.fecha_evento > s.momento)
),
fecha_cambiada AS (
  -- Se le cambió la fecha de grado desde el 30/11.
  SELECT c.id
  FROM candidata c JOIN peticion p ON p.organizacion_id = c.organizacion_id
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
resultado AS (
  SELECT c.id AS alumno_deporte_id, c.organizacion_id, c.alumno_id, c.disciplina, c.grado_id AS grado_nuevo_id,
         c.codigo AS grado_nuevo, c.fecha_grado,
         COALESCE(i.grado_id, CASE WHEN d.posibles = 1 THEN d.grado_id END) AS grado_anterior_id,
         CASE WHEN i.id IS NOT NULL THEN 'CONSTA' WHEN d.posibles = 1 THEN 'DEDUCIDO' ELSE 'NO_CONSTA' END
           AS origen_anterior,
         CASE WHEN o.id IS NOT NULL THEN 'PROPIETARIO'
              WHEN q.id IS NOT NULL THEN q.prueba
              WHEN y.id IS NOT NULL THEN 'CARGO_SIN_GRADO'
              ELSE COALESCE(s.prueba, '-') END AS prueba,
         CASE WHEN c.anonimizado_en IS NOT NULL THEN 'ANONIMIZADO'
              WHEN c.activo IS NOT TRUE THEN 'INACTIVA'
              WHEN c.es_alta THEN 'ALTA'
              WHEN c.orden IS NULL THEN 'SIN_ORDEN'
              WHEN c.orden <= c.primer_orden THEN 'GRADO_INICIAL'
              WHEN o.id IS NOT NULL THEN NULL
              WHEN i.id IS NULL AND m.id IS NOT NULL THEN 'NO_SUBE'
              WHEN s.momento < '2026-11-30' THEN 'FECHA_CORREGIDA'
              WHEN q.id IS NOT NULL THEN NULL
              WHEN r.id IS NOT NULL OR (s.id IS NULL AND f.id IS NOT NULL) THEN 'FECHA_CORREGIDA'
              ELSE 'DUDOSA' END AS motivo
  FROM candidata c
  LEFT JOIN inferior i ON i.id = c.id
  LEFT JOIN subida s ON s.id = c.id
  LEFT JOIN superior m ON m.id = c.id
  LEFT JOIN prueba_firme q ON q.id = c.id
  LEFT JOIN cargo_sin_grado y ON y.id = c.id
  LEFT JOIN confirmada o ON o.id = c.id
  LEFT JOIN con_rayas r ON r.id = c.id
  LEFT JOIN fecha_cambiada f ON f.id = c.id
  LEFT JOIN deducido d ON d.id = c.id
)
-- <<< bloque comun
SELECT r.organizacion_id, r.alumno_deporte_id, r.grado_anterior_id, r.grado_nuevo_id, r.fecha_grado, TRUE
FROM resultado r
WHERE r.motivo IS NULL
  AND NOT EXISTS (SELECT 1 FROM ascenso_grado ya WHERE ya.alumno_deporte_id = r.alumno_deporte_id)
ORDER BY r.alumno_deporte_id;
