-- Comprobacion posterior del catalogo comun de deportes (fase4-catalogo-deportes-plan.md, secciones 4 y 7).
-- SOLO LECTURA y solo recuentos y sumas: sin nombres de alumnos, DNI ni id sueltos. No cambia nada.
-- Solo funciona con V32_16 aplicada (usa deporte, deporte_grado y las columnas de vinculo).
-- Literales en ASCII: los nombres con tilde se comparan por HEX de sus bytes UTF-8, asi que no hace falta
-- --default-character-set=utf8mb4 (no estorba).
-- Cuando: tras la PR-A (V32_16), tras la PR-B (V32_17 y V32_18), antes y despues de la PR-E (V32_20).
--
-- Consulta 1. Versiones:
--   v32_16 .. v32_19         1 si esa version esta aplicada con exito (0 si aun no toca); v32_18 es la de
--                            tarifa.importe sin precio (PR-B), v32_19 la contraccion (PR-E)
--   ultima_version           la del despliegue que se comprueba
-- Consulta 2. El molde, por orden. Justo tras la PR-A debe salir EXACTAMENTE:
--   orden codigo                     nombre_ok grados retirados tiene_grados competicion licencia edad activo
--   1     TAEKWONDO                  1         19     0         1            1           1        14   1
--   2     KICKBOXING                 1         19     0         1            1           1        15   1
--   3     GIMNASIA_ACROBATICA        1         19     0         1            0           0        14   1
--   4     PILATES                    1         0      0         0            0           0        14   1
--   5     DEFENSA_PERSONAL_FEMENINA  1         0      0         0            0           0        14   1
--   6     ACONDICIONAMIENTO          1         0      0         0            0           0        14   1
--   (competicion, licencia y edad de TAEKWONDO, KICKBOXING, PILATES, DEFENSA y ACONDICIONAMIENTO son los de la
--   organizacion 1: si alguien los hubiera cambiado, mandan los de la organizacion 1.)
-- Consulta 3. Molde igual que Moiskimdo (solo vale hasta que alguien edite el molde). Deben ser 0:
--   tkd_diferencias          grados de TAEKWONDO del molde distintos de los de la organizacion 1 (en los dos sentidos;
--                            compara codigo, nombre, orden, colores, aplica_a, requiere_examen, meses y bloque)
--   kb_diferencias           lo mismo con KICKBOXING
--   gimnasia_diferencias     grados de GIMNASIA_ACROBATICA distintos de los de TAEKWONDO del molde (sin el bloque)
--   gimnasia_con_bloque      grados de GIMNASIA_ACROBATICA con bloque de temario
-- Consulta 4. Vinculos de las escuelas. Deben ser 0:
--   disciplinas_sin_deporte, disciplinas_codigo_distinto, grados_en_uso_sin_vinculo, grados_vinculo_otro_deporte,
--   grados_vinculo_codigo_distinto, deporte_repetido_en_escuela
--   Informativa: con_grados_sin_fecha (disciplinas con grados sin grados_sincronizados_en; 0 tras V32_16 y V32_17).
-- Consulta 7 (solo tras V32_18). Tarifas sin precio:
--   importe_admite_null      YES tras V32_18 (information_schema; NO antes)
--   por organizacion: tarifas_sin_importe  tarifas con importe IS NULL; esperado 0 en produccion hoy (solo las
--                     escuelas nuevas dadas de alta con la PR-B las tienen)
-- Consulta 5 y 6. Las mismas del precheck: cada fila IDENTICA a la del precheck lanzado antes del despliegue.

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 1
-- ----------------------------------------------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.16' AND success = 1) AS v32_16,
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.17' AND success = 1) AS v32_17,
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.18' AND success = 1) AS v32_18,
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.19' AND success = 1) AS v32_19,
  (SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1)
    AS ultima_version;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 2
-- ----------------------------------------------------------------------------------------------------------------
SELECT p.orden,
       p.codigo,
       CASE CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY)
         WHEN CAST('TAEKWONDO' AS BINARY)
           THEN CAST(CONVERT(p.nombre USING utf8mb4) AS BINARY) = CAST('Taekwondo' AS BINARY)
         WHEN CAST('KICKBOXING' AS BINARY)
           THEN CAST(CONVERT(p.nombre USING utf8mb4) AS BINARY) = CAST('Kickboxing' AS BINARY)
         WHEN CAST('GIMNASIA_ACROBATICA' AS BINARY)
           THEN HEX(CONVERT(p.nombre USING utf8mb4)) = '47696D6E61736961206163726F62C3A174696361'
         WHEN CAST('PILATES' AS BINARY)
           THEN CAST(CONVERT(p.nombre USING utf8mb4) AS BINARY) = CAST('Pilates' AS BINARY)
         WHEN CAST('DEFENSA_PERSONAL_FEMENINA' AS BINARY)
           THEN CAST(CONVERT(p.nombre USING utf8mb4) AS BINARY) = CAST('Defensa personal femenina' AS BINARY)
         WHEN CAST('ACONDICIONAMIENTO' AS BINARY)
           THEN HEX(CONVERT(p.nombre USING utf8mb4)) = '41636F6E646963696F6E616D69656E746F2066C3AD7369636F'
         ELSE 0
       END AS nombre_ok,
       (SELECT COUNT(*) FROM deporte_grado dg WHERE dg.deporte_id = p.id AND dg.retirado = FALSE) AS grados,
       (SELECT COUNT(*) FROM deporte_grado dg WHERE dg.deporte_id = p.id AND dg.retirado = TRUE) AS retirados,
       p.tiene_grados,
       p.permite_competicion AS competicion,
       p.requiere_licencia AS licencia,
       p.edad_adulto AS edad,
       p.activo
  FROM deporte p
 ORDER BY p.orden, p.id;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 3
-- ----------------------------------------------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM (SELECT t.firma FROM (
     SELECT CAST(CONVERT(CONCAT_WS('|', dg.codigo, COALESCE(dg.nombre, '~'), COALESCE(dg.orden, '~'),
                 COALESCE(dg.color_1, '~'), COALESCE(dg.color_2, '~'), dg.aplica_a, dg.requiere_examen,
                 COALESCE(dg.meses_minimos_menor, '~'), COALESCE(dg.meses_minimos_adulto, '~'),
                 COALESCE(dg.bloque_temario, '~')) USING utf8mb4) AS BINARY) AS firma, 'molde' AS lado
       FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id
      WHERE CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY) = CAST('TAEKWONDO' AS BINARY) AND dg.retirado = FALSE
     UNION ALL
     SELECT CAST(CONVERT(CONCAT_WS('|', g.codigo, COALESCE(g.nombre, '~'), COALESCE(g.orden, '~'),
                 COALESCE(g.color_1, '~'), COALESCE(g.color_2, '~'), g.aplica_a, g.requiere_examen,
                 COALESCE(g.meses_minimos_menor, '~'), COALESCE(g.meses_minimos_adulto, '~'),
                 COALESCE(g.bloque_temario, '~')) USING utf8mb4) AS BINARY), 'escuela'
       FROM grado g JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id AND d.organizacion_id = 1
      WHERE CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) = CAST('TAEKWONDO' AS BINARY)
   ) t GROUP BY t.firma HAVING SUM(t.lado = 'molde') <> 1 OR SUM(t.lado = 'escuela') <> 1) x)
    AS tkd_diferencias,
  (SELECT COUNT(*) FROM (SELECT t.firma FROM (
     SELECT CAST(CONVERT(CONCAT_WS('|', dg.codigo, COALESCE(dg.nombre, '~'), COALESCE(dg.orden, '~'),
                 COALESCE(dg.color_1, '~'), COALESCE(dg.color_2, '~'), dg.aplica_a, dg.requiere_examen,
                 COALESCE(dg.meses_minimos_menor, '~'), COALESCE(dg.meses_minimos_adulto, '~'),
                 COALESCE(dg.bloque_temario, '~')) USING utf8mb4) AS BINARY) AS firma, 'molde' AS lado
       FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id
      WHERE CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY) = CAST('KICKBOXING' AS BINARY) AND dg.retirado = FALSE
     UNION ALL
     SELECT CAST(CONVERT(CONCAT_WS('|', g.codigo, COALESCE(g.nombre, '~'), COALESCE(g.orden, '~'),
                 COALESCE(g.color_1, '~'), COALESCE(g.color_2, '~'), g.aplica_a, g.requiere_examen,
                 COALESCE(g.meses_minimos_menor, '~'), COALESCE(g.meses_minimos_adulto, '~'),
                 COALESCE(g.bloque_temario, '~')) USING utf8mb4) AS BINARY), 'escuela'
       FROM grado g JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id AND d.organizacion_id = 1
      WHERE CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) = CAST('KICKBOXING' AS BINARY)
   ) t GROUP BY t.firma HAVING SUM(t.lado = 'molde') <> 1 OR SUM(t.lado = 'escuela') <> 1) x)
    AS kb_diferencias,
  (SELECT COUNT(*) FROM (SELECT t.firma FROM (
     SELECT CAST(CONVERT(CONCAT_WS('|', dg.codigo, COALESCE(dg.nombre, '~'), COALESCE(dg.orden, '~'),
                 COALESCE(dg.color_1, '~'), COALESCE(dg.color_2, '~'), dg.aplica_a, dg.requiere_examen,
                 COALESCE(dg.meses_minimos_menor, '~'), COALESCE(dg.meses_minimos_adulto, '~')) USING utf8mb4)
                 AS BINARY) AS firma,
            CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY) = CAST('TAEKWONDO' AS BINARY) AS es_tkd
       FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id
      WHERE CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY) IN (CAST('TAEKWONDO' AS BINARY),
                                                               CAST('GIMNASIA_ACROBATICA' AS BINARY))
        AND dg.retirado = FALSE
   ) t GROUP BY t.firma HAVING SUM(t.es_tkd) <> 1 OR SUM(1 - t.es_tkd) <> 1) x)
    AS gimnasia_diferencias,
  (SELECT COUNT(*) FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id
    WHERE CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY) = CAST('GIMNASIA_ACROBATICA' AS BINARY)
      AND dg.bloque_temario IS NOT NULL)
    AS gimnasia_con_bloque;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 4
-- ----------------------------------------------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM disciplina d WHERE d.deporte_id IS NULL)
    AS disciplinas_sin_deporte,
  (SELECT COUNT(*) FROM disciplina d JOIN deporte p ON p.id = d.deporte_id
    WHERE CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) <> CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY))
    AS disciplinas_codigo_distinto,
  (SELECT COUNT(*) FROM grado g JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
    WHERE g.deporte_grado_id IS NULL)
    AS grados_en_uso_sin_vinculo,
  (SELECT COUNT(*) FROM grado g
     JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
     JOIN deporte_grado dg ON dg.id = g.deporte_grado_id
    WHERE NOT (dg.deporte_id <=> d.deporte_id))
    AS grados_vinculo_otro_deporte,
  (SELECT COUNT(*) FROM grado g JOIN deporte_grado dg ON dg.id = g.deporte_grado_id
    WHERE CAST(CONVERT(g.codigo USING utf8mb4) AS BINARY) <> CAST(CONVERT(dg.codigo USING utf8mb4) AS BINARY))
    AS grados_vinculo_codigo_distinto,
  (SELECT COUNT(*) FROM (SELECT d.organizacion_id, d.deporte_id FROM disciplina d WHERE d.deporte_id IS NOT NULL
                          GROUP BY d.organizacion_id, d.deporte_id HAVING COUNT(*) > 1) x)
    AS deporte_repetido_en_escuela,
  (SELECT COUNT(*) FROM disciplina d WHERE d.sistema_grados_id IS NOT NULL AND d.grados_sincronizados_en IS NULL)
    AS con_grados_sin_fecha;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 5. FOTO DE INVARIANTES (identica en precheck y postcheck; no cambiar una sin la otra)
-- ----------------------------------------------------------------------------------------------------------------
SELECT 'a_disciplina' AS tabla, organizacion_id AS org, COUNT(*) AS n, SUM(id) AS s1,
       SUM(CASE WHEN activa = TRUE THEN 1 ELSE 0 END) AS s2, SUM(COALESCE(sistema_grados_id, 0)) AS s3,
       SUM(CASE WHEN rallas_activas = TRUE THEN 1 ELSE 0 END) AS s4, SUM(edad_adulto * 1000 + orden) AS s5
  FROM disciplina GROUP BY organizacion_id
UNION ALL
SELECT 'b_disciplina_datos', organizacion_id, COUNT(*),
       SUM(CRC32(CONCAT_WS('|', codigo, nombre, permite_competicion, requiere_licencia))),
       SUM(COALESCE(producto_licencia_id, 0)), SUM(COALESCE(producto_competidor_id, 0)), 0, 0
  FROM disciplina GROUP BY organizacion_id
UNION ALL
SELECT 'c_sistema_grados', organizacion_id, COUNT(*), SUM(id),
       SUM(CRC32(CONCAT_WS('|', nombre, COALESCE(plantilla_origen, '~')))), 0, 0, 0
  FROM sistema_grados GROUP BY organizacion_id
UNION ALL
SELECT 'd_grado', organizacion_id, COUNT(*), SUM(id), SUM(COALESCE(sistema_grados_id, 0)),
       SUM(COALESCE(orden, 0)), SUM(COALESCE(meses_minimos_menor, 0)), SUM(COALESCE(meses_minimos_adulto, 0))
  FROM grado GROUP BY organizacion_id
UNION ALL
SELECT 'e_grado_datos', organizacion_id, COUNT(*),
       SUM(CRC32(CONCAT_WS('|', codigo, COALESCE(nombre, '~'), COALESCE(color_1, '~'), COALESCE(color_2, '~'),
                           aplica_a, requiere_examen, COALESCE(bloque_temario, '~')))),
       SUM(COALESCE(producto_examen_id, 0)), SUM(COALESCE(producto_recompensa_id, 0)),
       SUM(COALESCE(equivalente_adulto_id, 0)), 0
  FROM grado GROUP BY organizacion_id
UNION ALL
SELECT 'f_inscripciones', organizacion_id, COUNT(*), SUM(disciplina_id), SUM(COALESCE(grado_id, 0)),
       SUM(CASE WHEN activo = 1 THEN 1 ELSE 0 END), SUM(CASE WHEN apto_para_examen = 1 THEN 1 ELSE 0 END),
       SUM(CASE WHEN apto_quitado_a_mano = TRUE THEN 1 ELSE 0 END)
  FROM alumno_deporte GROUP BY organizacion_id
UNION ALL
SELECT 'g_inscripciones_datos', organizacion_id, COUNT(*), SUM(CASE WHEN tiene_licencia = 1 THEN 1 ELSE 0 END),
       SUM(COALESCE(numero_licencia, 0)), SUM(COALESCE(categoria_id, 0)), SUM(medias_rallas),
       SUM(COALESCE(tarifa_id, 0))
  FROM alumno_deporte GROUP BY organizacion_id
UNION ALL
SELECT 'h_grupo', organizacion_id, COUNT(*), SUM(id), SUM(disciplina_id), SUM(COALESCE(sede_id, 0)), 0, 0
  FROM grupo GROUP BY organizacion_id
UNION ALL
SELECT 'i_alumno_grupo', g.organizacion_id, COUNT(*), SUM(ag.alumno_id), SUM(ag.grupo_id), 0, 0, 0
  FROM alumno_grupo ag JOIN grupo g ON g.id = ag.grupo_id GROUP BY g.organizacion_id
UNION ALL
SELECT 'j_convocatoria', organizacion_id, COUNT(*), SUM(id), SUM(disciplina_id), 0, 0, 0
  FROM convocatoria GROUP BY organizacion_id
UNION ALL
SELECT 'k_alumno_convocatoria', organizacion_id, COUNT(*),
       SUM(CRC32(CONCAT_WS('|', COALESCE(grado_actual, '~'), COALESCE(grado_siguiente, '~')))),
       SUM(CASE WHEN pagado = 1 THEN 1 ELSE 0 END), 0, 0, 0
  FROM alumno_convocatoria GROUP BY organizacion_id
UNION ALL
SELECT 'l_tarifa', organizacion_id, COUNT(*), SUM(id), SUM(COALESCE(disciplina_id, 0)),
       SUM(CASE WHEN activa = TRUE THEN 1 ELSE 0 END),
       ROUND(SUM(importe + COALESCE(importe_adulto, 0) + COALESCE(importe_menor, 0)), 2), 0
  FROM tarifa GROUP BY organizacion_id
UNION ALL
SELECT 'm_producto', organizacion_id, COUNT(*), SUM(id), SUM(COALESCE(disciplina_id, 0)), SUM(COALESCE(grado_id, 0)),
       ROUND(SUM(COALESCE(precio, 0)), 2), 0
  FROM producto GROUP BY organizacion_id
UNION ALL
SELECT 'n_categoria', organizacion_id, COUNT(*), SUM(id), SUM(COALESCE(disciplina_id, 0)), 0, 0, 0
  FROM categoria GROUP BY organizacion_id
UNION ALL
SELECT 'o_cargos_examen', pa.organizacion_id, COUNT(*), SUM(pa.producto_id), SUM(COALESCE(pa.alumno_deporte_id, 0)),
       SUM(CASE WHEN pa.pagado = 1 THEN 1 ELSE 0 END), ROUND(SUM(COALESCE(pa.precio, 0)), 2), 0
  FROM producto_alumno pa
  JOIN producto p ON p.id = pa.producto_id
 WHERE p.tipo IN ('EXAMEN', 'RECOMPENSA')
 GROUP BY pa.organizacion_id
ORDER BY 1, 2;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 6. Inscripciones por escuela, disciplina y grado (identica en precheck y postcheck)
-- ----------------------------------------------------------------------------------------------------------------
SELECT ad.organizacion_id AS org,
       MIN(d.codigo) AS disciplina,
       COALESCE(MIN(g.codigo), '-') AS grado,
       COUNT(*) AS inscripciones,
       SUM(CASE WHEN ad.activo = 1 THEN 1 ELSE 0 END) AS activas,
       SUM(CASE WHEN ad.apto_para_examen = 1 THEN 1 ELSE 0 END) AS aptos
  FROM alumno_deporte ad
  JOIN disciplina d ON d.id = ad.disciplina_id
  LEFT JOIN grado g ON g.id = ad.grado_id
 GROUP BY ad.organizacion_id, ad.disciplina_id, ad.grado_id
 ORDER BY 1, 2, MIN(COALESCE(g.orden, 0)), ad.grado_id;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 7. Nulabilidad de tarifa.importe y tarifas sin precio (solo lectura; solo tras V32_18)
-- ----------------------------------------------------------------------------------------------------------------
SELECT 'importe_admite_null' AS dato, 0 AS org, c.is_nullable AS valor
  FROM information_schema.columns c
 WHERE c.table_schema = DATABASE() AND c.table_name = 'tarifa' AND c.column_name = 'importe'
UNION ALL
SELECT 'tarifas_sin_importe', t.organizacion_id, CAST(COUNT(*) AS CHAR)
  FROM tarifa t
 WHERE t.importe IS NULL
 GROUP BY t.organizacion_id
ORDER BY 1, 2;
