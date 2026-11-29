-- Comprobacion posterior de V32_12 (quitar los aptos que puso la tarea nocturna antigua solo por tiempo).
-- SOLO LECTURA y solo recuentos: sin nombres ni datos personales. No cambia nada.
-- Literales en ASCII: no hace falta --default-character-set=utf8mb4.
--
-- Consulta 1. Deben ser (justo tras desplegar):
--   flyway_32_12             1   V32_12 aplicada con exito
--   ultima_es_32_12          1   es la ultima version aplicada
--   lista_aptos              0   de las 81 inscripciones de la lista (organizacion 1), cuantas siguen aptas
--   lista_quitados_a_mano    0   de esas 81, cuantas tienen apto_quitado_a_mano (V32_12 no lo toca)
-- Informativa:
--   lista_en_organizacion_1  81  cuantos id de la lista existen en alumno_deporte con organizacion 1
--
-- Consulta 2. El mismo resumen por organizacion y disciplina que consulta-aptos-regla-rallas.sql (ver sus columnas).
-- En la organizacion 1 deben salir:
--   KICKBOXING  aptos_pum_dan = 0, aptos_rallas_sin_10 = 1 (el apto que ya era apto antes de la tarea: se queda)
--   TAEKWONDO   aptos_pum_dan = 0, aptos_rallas_sin_10 = 0
-- y los dos "sin_quitado" iguales a su columna anterior.
SELECT
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.12' AND success = 1)
    AS flyway_32_12,
  (SELECT COUNT(*) FROM (SELECT version FROM flyway_schema_history WHERE success = 1
                         ORDER BY installed_rank DESC LIMIT 1) ultima
    WHERE ultima.version = '32.12')
    AS ultima_es_32_12,
  (SELECT COUNT(*) FROM alumno_deporte l WHERE l.organizacion_id = 1 AND l.id IN (
      827, 828, 831, 833, 835, 837, 839, 840, 842, 859, 888, 915, 916, 929, 933, 935,
      76, 102, 133, 142, 157, 250, 320, 321, 402, 478, 491, 532, 533, 543, 544, 545, 549, 550, 574,
      602, 659, 668, 669, 670, 675, 677, 682, 683, 688, 692, 695, 698, 701, 702, 707, 722, 744, 751,
      754, 757, 769, 771, 776, 786, 790, 804, 809, 810, 812, 813, 823, 836, 911, 927, 932, 934, 939,
      950, 952, 954, 955, 956, 957, 958, 985)
      AND l.apto_para_examen = TRUE)
    AS lista_aptos,
  (SELECT COUNT(*) FROM alumno_deporte l WHERE l.organizacion_id = 1 AND l.id IN (
      827, 828, 831, 833, 835, 837, 839, 840, 842, 859, 888, 915, 916, 929, 933, 935,
      76, 102, 133, 142, 157, 250, 320, 321, 402, 478, 491, 532, 533, 543, 544, 545, 549, 550, 574,
      602, 659, 668, 669, 670, 675, 677, 682, 683, 688, 692, 695, 698, 701, 702, 707, 722, 744, 751,
      754, 757, 769, 771, 776, 786, 790, 804, 809, 810, 812, 813, 823, 836, 911, 927, 932, 934, 939,
      950, 952, 954, 955, 956, 957, 958, 985)
      AND l.apto_quitado_a_mano = TRUE)
    AS lista_quitados_a_mano,
  (SELECT COUNT(*) FROM alumno_deporte l WHERE l.organizacion_id = 1 AND l.id IN (
      827, 828, 831, 833, 835, 837, 839, 840, 842, 859, 888, 915, 916, 929, 933, 935,
      76, 102, 133, 142, 157, 250, 320, 321, 402, 478, 491, 532, 533, 543, 544, 545, 549, 550, 574,
      602, 659, 668, 669, 670, 675, 677, 682, 683, 688, 692, 695, 698, 701, 702, 707, 722, 744, 751,
      754, 757, 769, 771, 776, 786, 790, 804, 809, 810, 812, 813, 823, 836, 911, 927, 932, 934, 939,
      950, 952, 954, 955, 956, 957, 958, 985))
    AS lista_en_organizacion_1;

SELECT
    t.organizacion,
    t.disciplina,
    t.rallas_activas,
    COUNT(t.id) AS inscripciones_activas,
    COALESCE(SUM(t.apto), 0) AS aptos,
    COALESCE(SUM(t.apto AND t.pum_o_dan), 0) AS aptos_pum_dan,
    COALESCE(SUM(t.apto AND t.pum_o_dan AND t.quitado = FALSE), 0) AS aptos_pum_dan_sin_quitado,
    COALESCE(SUM(t.apto AND t.rallas_activas AND t.lleva_rallas AND COALESCE(t.medias, 0) < 10), 0)
        AS aptos_rallas_sin_10,
    COALESCE(SUM(t.apto AND t.rallas_activas AND t.lleva_rallas AND COALESCE(t.medias, 0) < 10
        AND t.quitado = FALSE), 0) AS aptos_rallas_sin_10_sin_quitado
FROM (
    SELECT
        d.organizacion_id AS organizacion,
        d.codigo AS disciplina,
        d.rallas_activas AS rallas_activas,
        ad.id AS id,
        ad.apto_para_examen AS apto,
        ad.apto_quitado_a_mano AS quitado,
        ad.medias_rallas AS medias,
        (g.id IS NOT NULL
            AND (UPPER(TRIM(g.codigo)) IN ('PUM', 'DAN')
                 OR UPPER(TRIM(g.codigo)) LIKE '%!_PUM' ESCAPE '!'
                 OR UPPER(TRIM(g.codigo)) LIKE '%!_DAN' ESCAPE '!')) AS pum_o_dan,
        (g.id IS NOT NULL AND TRIM(g.codigo) <> ''
            AND UPPER(TRIM(g.codigo)) NOT IN ('PUM', 'DAN')
            AND UPPER(TRIM(g.codigo)) NOT LIKE '%!_PUM' ESCAPE '!'
            AND UPPER(TRIM(g.codigo)) NOT LIKE '%!_DAN' ESCAPE '!') AS lleva_rallas
    FROM disciplina d
    LEFT JOIN alumno_deporte ad ON ad.disciplina_id = d.id AND ad.organizacion_id = d.organizacion_id
        AND ad.activo = TRUE
    LEFT JOIN grado g ON g.id = ad.grado_id
) t
GROUP BY t.organizacion, t.disciplina, t.rallas_activas
ORDER BY t.organizacion, t.disciplina;
