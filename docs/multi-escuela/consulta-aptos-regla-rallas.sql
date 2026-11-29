-- Consulta de los aptos para examen frente a la regla del apto automatico del 29/11 (fix/apto-rallas-negros).
-- SOLO LECTURA y solo recuentos: sin nombres ni datos personales. No cambia nada.
--
-- Regla nueva del apto que se pone sin una persona (tarea nocturna, alta, cambio de grado o de fecha):
--   - grado PUM o DAN (codigo PUM, DAN o acabado en _PUM / _DAN): nunca automatico; lo pone una persona.
--   - resto de grados, si la disciplina tiene las rallas activas: el tiempo del grado Y las 10 medias.
--   - resto de grados sin rallas: solo el tiempo, como antes.
-- El cambio no quita ningun apto existente. Esta consulta cuenta cuantos aptos de hoy no los habria puesto la regla
-- nueva (puestos antes por tiempo o a mano: la base no guarda quien los puso).
--
-- Una fila por organizacion y disciplina (todas las disciplinas, tengan o no inscripciones). Columnas:
--   organizacion                id de la organizacion (1 = Moiskimdo)
--   disciplina                  codigo de la disciplina
--   rallas_activas              1 si la disciplina tiene las rallas activas (disciplina.rallas_activas)
--   inscripciones_activas       inscripciones (alumno_deporte) activas de esa disciplina
--   aptos                       de ellas, con apto para examen
--   aptos_pum_dan               aptos en un grado PUM o DAN
--   aptos_pum_dan_sin_quitado   de esos, con apto_quitado_a_mano = FALSE
--   aptos_rallas_sin_10         aptos en una disciplina con rallas activas y grado que las lleva (no PUM ni DAN),
--                               con medias_rallas < 10 (o NULL)
--   aptos_rallas_sin_10_sin_quitado  de esos, con apto_quitado_a_mano = FALSE
-- Los dos "sin_quitado" deberian ser iguales a su columna anterior: quitar el apto a mano lo deja siempre sin apto.
--
-- Solo cuenta inscripciones activas (las inactivas no se presentan a examen).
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
