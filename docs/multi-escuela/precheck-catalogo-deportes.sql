-- Comprobacion previa del catalogo comun de deportes (fase4-catalogo-deportes-plan.md, secciones 4 y 7).
-- SOLO LECTURA y solo recuentos y sumas: sin nombres de alumnos, DNI ni id sueltos. No cambia nada.
-- Literales en ASCII: no hace falta --default-character-set=utf8mb4 (no estorba).
-- Se puede lanzar en cualquier version (no usa las columnas nuevas): antes de la PR-A, antes de la PR-B y antes de la
-- PR-E. Antes de la PR-E, lanzar tambien postcheck-catalogo-deportes.sql: sus consultas de vinculos deben dar 0.
--
-- Consulta 1. Version y estado del esquema:
--   ultima_version      32.15 antes de la PR-A; 32.16 antes de la PR-B; 32.17 antes de la PR-E
--   tablas_molde        0 antes de la PR-A; 2 despues (deporte, deporte_grado)
--   columnas_vinculo    0 antes de la PR-A; 2 despues (disciplina.deporte_id, grado.deporte_grado_id)
-- Consulta 2. Por escuela: disciplinas, activas, sistemas de grados y grados. Moiskimdo (1): 5, 5, 2, 38 si nadie ha
--   cambiado nada. Cualquier otra fila es una escuela creada por el alta: anotarla.
-- Consulta 3. Codigos de disciplina en uso (todas las escuelas). Solo deben salir TAEKWONDO, KICKBOXING, PILATES,
--   DEFENSA_PERSONAL_FEMENINA y ACONDICIONAMIENTO (y GIMNASIA_ACROBATICA despues de la PR-B, si se ha activado).
-- Consulta 4. Lo que haria parar V32_16 o dejaria grados sin vinculo. Deben ser 0:
--   codigos_fuera_del_molde     disciplinas con un codigo que no es de los seis del molde (V32_16 para)
--   sistemas_compartidos        sistemas de grados usados por mas de una disciplina (V32_16 para)
--   grados_codigo_fuera         grados de un sistema en uso con un codigo que no esta en el sistema de taekwondo de la
--                               organizacion 1 (quedarian sin vinculo y V32_20 pararia)
--   Informativas (no paran nada): sistemas_sin_disciplina, grados_sin_sistema.
-- Consulta 5. FOTO DE INVARIANTES. Guardar la salida: el postcheck repite la misma consulta y cada fila debe salir
--   IDENTICA (columnas n y s1..s5). Una diferencia es un fallo: parar y avisar.
-- Consulta 6. Inscripciones por escuela, disciplina y grado (alumnos por grado). Igual: debe repetirse identica.

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 1
-- ----------------------------------------------------------------------------------------------------------------
SELECT
  (SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1)
    AS ultima_version,
  (SELECT COUNT(*) FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('deporte', 'deporte_grado'))
    AS tablas_molde,
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND ((TABLE_NAME = 'disciplina' AND COLUMN_NAME = 'deporte_id')
        OR (TABLE_NAME = 'grado' AND COLUMN_NAME = 'deporte_grado_id')))
    AS columnas_vinculo;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 2
-- ----------------------------------------------------------------------------------------------------------------
SELECT o.id AS organizacion,
       (SELECT COUNT(*) FROM disciplina d WHERE d.organizacion_id = o.id) AS disciplinas,
       (SELECT COUNT(*) FROM disciplina d WHERE d.organizacion_id = o.id AND d.activa = TRUE) AS activas,
       (SELECT COUNT(*) FROM sistema_grados s WHERE s.organizacion_id = o.id) AS sistemas,
       (SELECT COUNT(*) FROM grado g WHERE g.organizacion_id = o.id) AS grados
  FROM organizacion o
 ORDER BY o.id;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 3
-- ----------------------------------------------------------------------------------------------------------------
SELECT MIN(d.codigo) AS codigo,
       COUNT(*) AS escuelas,
       SUM(CASE WHEN d.activa = TRUE THEN 1 ELSE 0 END) AS activas,
       SUM(CASE WHEN d.sistema_grados_id IS NULL THEN 0 ELSE 1 END) AS con_grados
  FROM disciplina d
 GROUP BY CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY)
 ORDER BY 1;

-- ----------------------------------------------------------------------------------------------------------------
-- Consulta 4
-- ----------------------------------------------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM disciplina d
    WHERE CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) NOT IN (
          CAST('TAEKWONDO' AS BINARY), CAST('KICKBOXING' AS BINARY), CAST('GIMNASIA_ACROBATICA' AS BINARY),
          CAST('PILATES' AS BINARY), CAST('DEFENSA_PERSONAL_FEMENINA' AS BINARY),
          CAST('ACONDICIONAMIENTO' AS BINARY)))
    AS codigos_fuera_del_molde,
  (SELECT COUNT(*) FROM (SELECT d.sistema_grados_id FROM disciplina d WHERE d.sistema_grados_id IS NOT NULL
                          GROUP BY d.sistema_grados_id HAVING COUNT(*) > 1) x)
    AS sistemas_compartidos,
  (SELECT COUNT(*) FROM grado g
     JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
    WHERE CAST(CONVERT(g.codigo USING utf8mb4) AS BINARY) NOT IN (
          SELECT CAST(CONVERT(t.codigo USING utf8mb4) AS BINARY)
            FROM grado t
            JOIN disciplina td ON td.sistema_grados_id = t.sistema_grados_id
           WHERE td.organizacion_id = 1
             AND CAST(CONVERT(td.codigo USING utf8mb4) AS BINARY) = CAST('TAEKWONDO' AS BINARY)))
    AS grados_codigo_fuera,
  (SELECT COUNT(*) FROM sistema_grados s
    WHERE NOT EXISTS (SELECT 1 FROM disciplina d WHERE d.sistema_grados_id = s.id))
    AS sistemas_sin_disciplina,
  (SELECT COUNT(*) FROM grado g WHERE g.sistema_grados_id IS NULL)
    AS grados_sin_sistema;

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
