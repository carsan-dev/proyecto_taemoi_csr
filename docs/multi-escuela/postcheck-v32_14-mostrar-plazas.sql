-- Comprobacion posterior de V32_14 (grupo.mostrar_plazas_web, «Mostrar plazas en la web»). SOLO LECTURA. No cambia
-- nada.
--
-- Consulta 1 (resumen). Deben ser, justo tras desplegar:
--   flyway_32_14        1   V32_14 aplicada con exito
--   ultima_es_32_14     1   es la ultima version aplicada
--   columna_ok          1   grupo.mostrar_plazas_web existe, tinyint(1) NOT NULL con valor por defecto 1
--   grupos              el numero total de grupos (de todas las escuelas)
--   grupos_encendidos   igual que grupos: todos quedan encendidos, ninguno cambia en la web
--   grupos_apagados     0   (despues, los que alguien haya apagado desde el panel)
-- Consulta 2: por escuela, grupos, encendidos y apagados (justo tras desplegar, apagados 0 en todas).
SELECT
  (SELECT COUNT(*) FROM flyway_schema_history WHERE version = '32.14' AND success = 1)
    AS flyway_32_14,
  (SELECT COUNT(*) FROM (SELECT version FROM flyway_schema_history WHERE success = 1
                         ORDER BY installed_rank DESC LIMIT 1) ultima
    WHERE ultima.version = '32.14')
    AS ultima_es_32_14,
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'grupo' AND COLUMN_NAME = 'mostrar_plazas_web'
      AND COLUMN_TYPE = 'tinyint(1)' AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT = '1')
    AS columna_ok,
  (SELECT COUNT(*) FROM grupo)
    AS grupos,
  (SELECT COUNT(*) FROM grupo WHERE mostrar_plazas_web = 1)
    AS grupos_encendidos,
  (SELECT COUNT(*) FROM grupo WHERE mostrar_plazas_web = 0)
    AS grupos_apagados;

SELECT g.organizacion_id,
       COUNT(*) AS grupos,
       SUM(g.mostrar_plazas_web = 1) AS encendidos,
       SUM(g.mostrar_plazas_web = 0) AS apagados
FROM grupo g
GROUP BY g.organizacion_id
ORDER BY g.organizacion_id;
