-- Comprobacion posterior de V32_13 (disciplina «Acondicionamiento físico» en la organizacion 1, sus cuatro tarifas y
-- su plantilla de preinscripcion). SOLO LECTURA. No cambia nada.
--
-- EJECUTAR CON --default-character-set=utf8mb4 en el cliente mysql: hay literales con tilde y con «·»; sin esa opcion
-- las columnas *_ok que comparan nombres salen a 0 aunque los datos esten bien.
--
-- Consulta 1 (resumen). Deben ser, justo tras desplegar:
--   flyway_32_13               1   V32_13 aplicada con exito
--   ultima_es_32_13            1   es la ultima version aplicada
--   disciplina_ok              1   ACONDICIONAMIENTO activa, sin grados, sin competicion ni licencia, adulto a 14,
--                                  la ultima por orden de la organizacion 1
--   nombre_disciplina_ok       1   nombre exacto «Acondicionamiento físico»
--   tarifas_ok                 4   las cuatro tarifas con su importe (25, 40, 20, 30), sin importes por rol, activas
--                                  y enlazadas a la disciplina
--   nombres_tarifas_ok         4   nombres exactos con «·» y tildes
--   plantilla_activa           1   plantilla de preinscripcion activa de ACONDICIONAMIENTO
--   plantilla_pilates_activa   1   PILATES conserva su plantilla activa
--   otras_tarifas_org1         el numero de tarifas de la organizacion 1 de ANTES del despliegue (10 si no se crearon
--                              propias): las demas siguen ahi
--   fuera_de_org1              0   ninguna otra escuela tiene la disciplina ni tarifas ACONDICIONAMIENTO*
-- Consulta 2: disciplinas de la organizacion 1 por orden (ACONDICIONAMIENTO la ultima).
-- Consulta 3: tarifas de la organizacion 1 por orden, con su disciplina e inscripciones activas. Las cuatro nuevas
--   detras del maximo anterior, con 0 inscripciones; el resto, mismos importes, orden e inscripciones que antes (se
--   puede lanzar tambien ANTES de desplegar para comparar).
-- Consulta 4: plantillas activas de ACONDICIONAMIENTO y PILATES con su version y titulo. La columna menciona_pilates
--   vale 1 si el contenido o las instrucciones aun nombran Pilates (sin distinguir mayusculas): la plantilla de
--   Acondicionamiento es copia de la de PILATES, asi que si sale 1 en su fila, el propietario debe revisarla en el panel.
SELECT
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.13' AND success = 1)
    AS flyway_32_13,
  (SELECT COUNT(*) FROM (SELECT version FROM flyway_schema_history WHERE success = 1
                         ORDER BY installed_rank DESC LIMIT 1) ultima
    WHERE ultima.version = '32.13')
    AS ultima_es_32_13,
  (SELECT COUNT(*) FROM disciplina d
    WHERE d.organizacion_id = 1 AND d.codigo = 'ACONDICIONAMIENTO' AND d.activa = TRUE
      AND d.sistema_grados_id IS NULL AND d.permite_competicion = FALSE AND d.requiere_licencia = FALSE
      AND d.edad_adulto = 14 AND d.producto_licencia_id IS NULL AND d.producto_competidor_id IS NULL
      AND d.orden = (SELECT MAX(x.orden) FROM disciplina x WHERE x.organizacion_id = 1))
    AS disciplina_ok,
  (SELECT COUNT(*) FROM disciplina d
    WHERE d.organizacion_id = 1 AND d.codigo = 'ACONDICIONAMIENTO'
      AND CAST(d.nombre AS BINARY) = CAST('Acondicionamiento físico' AS BINARY))
    AS nombre_disciplina_ok,
  (SELECT COUNT(*) FROM tarifa t JOIN disciplina d ON d.id = t.disciplina_id
    WHERE t.organizacion_id = 1 AND d.organizacion_id = 1 AND d.codigo = 'ACONDICIONAMIENTO'
      AND t.activa = TRUE AND t.importe_adulto IS NULL AND t.importe_menor IS NULL
      AND ((t.codigo = 'ACONDICIONAMIENTO_1_DIA' AND t.importe = 25.00)
        OR (t.codigo = 'ACONDICIONAMIENTO_2_DIAS' AND t.importe = 40.00)
        OR (t.codigo = 'ACONDICIONAMIENTO_1_DIA_OTRO' AND t.importe = 20.00)
        OR (t.codigo = 'ACONDICIONAMIENTO_2_DIAS_OTRO' AND t.importe = 30.00)))
    AS tarifas_ok,
  (SELECT COUNT(*) FROM tarifa t
    WHERE t.organizacion_id = 1
      AND ((t.codigo = 'ACONDICIONAMIENTO_1_DIA'
            AND CAST(t.nombre AS BINARY) = CAST('Acondicionamiento físico · 1 día' AS BINARY))
        OR (t.codigo = 'ACONDICIONAMIENTO_2_DIAS'
            AND CAST(t.nombre AS BINARY) = CAST('Acondicionamiento físico · 2 días' AS BINARY))
        OR (t.codigo = 'ACONDICIONAMIENTO_1_DIA_OTRO'
            AND CAST(t.nombre AS BINARY) = CAST('Acondicionamiento físico · 1 día con otro deporte' AS BINARY))
        OR (t.codigo = 'ACONDICIONAMIENTO_2_DIAS_OTRO'
            AND CAST(t.nombre AS BINARY) = CAST('Acondicionamiento físico · 2 días con otro deporte' AS BINARY))))
    AS nombres_tarifas_ok,
  (SELECT COUNT(*) FROM plantilla_preinscripcion p JOIN disciplina d ON d.id = p.disciplina_id
    WHERE p.organizacion_id = 1 AND d.codigo = 'ACONDICIONAMIENTO' AND p.activa = 1)
    AS plantilla_activa,
  (SELECT COUNT(*) FROM plantilla_preinscripcion p JOIN disciplina d ON d.id = p.disciplina_id
    WHERE p.organizacion_id = 1 AND d.codigo = 'PILATES' AND p.activa = 1)
    AS plantilla_pilates_activa,
  (SELECT COUNT(*) FROM tarifa t WHERE t.organizacion_id = 1 AND t.codigo NOT LIKE 'ACONDICIONAMIENTO%')
    AS otras_tarifas_org1,
  (SELECT COUNT(*) FROM disciplina d WHERE d.organizacion_id <> 1 AND d.codigo = 'ACONDICIONAMIENTO')
    + (SELECT COUNT(*) FROM tarifa t WHERE t.organizacion_id <> 1 AND t.codigo LIKE 'ACONDICIONAMIENTO%')
    AS fuera_de_org1;

SELECT d.id, d.codigo, d.nombre, d.orden, d.activa, d.sistema_grados_id, d.permite_competicion, d.requiere_licencia,
       d.edad_adulto, d.rallas_activas
FROM disciplina d
WHERE d.organizacion_id = 1
ORDER BY d.orden, d.id;

SELECT t.id, t.codigo, t.nombre, t.importe, t.importe_adulto, t.importe_menor, t.activa, t.orden,
       d.codigo AS disciplina,
       (SELECT COUNT(*) FROM alumno_deporte ad WHERE ad.tarifa_id = t.id AND ad.activo = TRUE) AS inscripciones_activas
FROM tarifa t
LEFT JOIN disciplina d ON d.id = t.disciplina_id
WHERE t.organizacion_id = 1
ORDER BY t.orden, t.id;

SELECT d.codigo AS disciplina, p.version, p.activa,
       JSON_UNQUOTE(JSON_EXTRACT(p.contenido, '$.titulo')) AS titulo,
       (LOWER(CAST(p.contenido AS CHAR)) LIKE '%pilates%'
        OR LOWER(COALESCE(p.instrucciones, '')) LIKE '%pilates%') AS menciona_pilates
FROM plantilla_preinscripcion p
JOIN disciplina d ON d.id = p.disciplina_id
WHERE p.organizacion_id = 1 AND p.activa = 1 AND d.codigo IN ('ACONDICIONAMIENTO', 'PILATES')
ORDER BY d.codigo, p.version;
