-- Quita el apto para examen que la tarea nocturna antigua (AptoExamenPorTiempoJob, solo por tiempo, desde el 29/11 a
-- las 02:30) puso a 81 inscripciones de la organización 1 (Moiskimdo) y que la regla del apto automático de la
-- decisión 564 no habría puesto. El propietario las ha sacado cruzando producción con la copia de seguridad del 29/11
-- a las 00:15 (anterior a la tarea): son aptas hoy, no cumplen la regla nueva y NO eran aptas en la copia.
--
--   disciplina   inscripciones (alumno_deporte.id)
--   -----------  -----------------------------------------------------------------------------------------------
--   KICKBOXING   16: 827, 828, 831, 833, 835, 837, 839, 840, 842, 859, 888, 915, 916, 929, 933, 935
--   TAEKWONDO    65: 76, 102, 133, 142, 157, 250, 320, 321, 402, 478, 491, 532, 533, 543, 544, 545, 549, 550, 574,
--                    602, 659, 668, 669, 670, 675, 677, 682, 683, 688, 692, 695, 698, 701, 702, 707, 722, 744, 751,
--                    754, 757, 769, 771, 776, 786, 790, 804, 809, 810, 812, 813, 823, 836, 911, 927, 932, 934, 939,
--                    950, 952, 954, 955, 956, 957, 958, 985
--
-- Regla (ReglaRallas.permiteAptoAutomatico, la misma que docs/multi-escuela/consulta-aptos-regla-rallas.sql): el apto
-- automático no se pone nunca en un grado PUM o DAN (por el CÓDIGO del grado: PUM, DAN o acabado en _PUM / _DAN, sin
-- distinguir mayúsculas ni espacios de los extremos) y, si la disciplina tiene las rallas activas y el grado las lleva
-- (tiene código y no es PUM ni DAN), solo con las 10 medias (el CHECK de V32_8 limita medias_rallas a 0..10).
--
-- Solo pone apto_para_examen = FALSE, y solo en una fila de la lista que siga siendo de la organización 1, activa,
-- apta, sin apto_quitado_a_mano y sin cumplir la regla con su grado y su disciplina (de la misma organización). Sin
-- grado, la regla no impide el apto: esa fila no se toca. No cambia apto_quitado_a_mano (se queda en FALSE: la tarea,
-- ya con la regla nueva, volverá a poner el apto cuando el alumno complete las 10 medias, y en PUM o DAN nunca), ni
-- las medias, el grado ni las fechas. Un apto de la lista que una persona haya quitado a mano desde entonces, o uno
-- que ya cumpla la regla (10 medias, rallas apagadas), se queda como está.
--
-- Repetible: tras aplicarla ninguna fila de la lista cumple a la vez «apta» y el resto de condiciones, así que no
-- cambia nada. Una sola sentencia: no hay fallos a medias.
--
-- Código anterior: no cambia el esquema. Vuelta atrás: la copia de seguridad de `desplegar_migrar`, o poner otra vez
-- apto_para_examen = TRUE en las filas que cambió (el postcheck las cuenta, no las guarda).
-- Comprobación posterior: docs/multi-escuela/postcheck-v32-12.sql.

UPDATE alumno_deporte ad
JOIN grado g
  ON g.id = ad.grado_id
JOIN disciplina d
  ON d.id = ad.disciplina_id
 AND d.organizacion_id = ad.organizacion_id
SET ad.apto_para_examen = FALSE
WHERE ad.organizacion_id = 1
  AND ad.id IN (827, 828, 831, 833, 835, 837, 839, 840, 842, 859, 888, 915, 916, 929, 933, 935,
                76, 102, 133, 142, 157, 250, 320, 321, 402, 478, 491, 532, 533, 543, 544, 545, 549, 550, 574,
                602, 659, 668, 669, 670, 675, 677, 682, 683, 688, 692, 695, 698, 701, 702, 707, 722, 744, 751,
                754, 757, 769, 771, 776, 786, 790, 804, 809, 810, 812, 813, 823, 836, 911, 927, 932, 934, 939,
                950, 952, 954, 955, 956, 957, 958, 985)
  AND ad.activo = TRUE
  AND ad.apto_para_examen = TRUE
  AND ad.apto_quitado_a_mano = FALSE
  AND (
        -- grado PUM o DAN: nunca automático
        UPPER(TRIM(g.codigo)) IN ('PUM', 'DAN')
        OR UPPER(TRIM(g.codigo)) LIKE '%!_PUM' ESCAPE '!'
        OR UPPER(TRIM(g.codigo)) LIKE '%!_DAN' ESCAPE '!'
        -- rallas activas y grado que las lleva, sin las 10 medias
        OR (d.rallas_activas = TRUE
            AND TRIM(g.codigo) <> ''
            AND UPPER(TRIM(g.codigo)) NOT IN ('PUM', 'DAN')
            AND UPPER(TRIM(g.codigo)) NOT LIKE '%!_PUM' ESCAPE '!'
            AND UPPER(TRIM(g.codigo)) NOT LIKE '%!_DAN' ESCAPE '!'
            AND COALESCE(ad.medias_rallas, 0) < 10)
      );
