-- «Cuantía personalizada» (d597, sustituye la comparación de D6-27): una marca en cada inscripción dice si su cuantía
-- es un precio puesto a mano (un descuento) o el de su tarifa. Hasta ahora el resolutor de la mensualidad lo deducía al
-- generar, comparando la cuantía con el importe ACTUAL de la tarifa con el rol; si la escuela sube el precio de una
-- tarifa, los alumnos con la cuantía antigua dejarían de coincidir y perderían el precio de su sede (tarifa_sede).
--
-- AMPLÍA: una columna NOT NULL con valor por defecto al final de alumno_deporte, y su relleno. No cambia ninguna otra
-- columna, índice ni fila (tampoco cuantia_tarifa: lo que se cobra no cambia).
--
--   alumno_deporte.cuantia_personalizada  TRUE: la mensualidad cobra la cuantía tal cual (D6-28). FALSE: si la sede
--                                         principal del alumno tiene precio propio vigente (tarifa_sede), se cobra ese.
--
-- Relleno, la regla que aplicaba el resolutor (TarifasService.esCuantiaPersonalizada, la misma comparación):
--   TRUE  si la inscripción tiene tarifa y cuantía y
--           - la tarifa no tiene importe para su rol (esa cuantía no puede venir de la tarifa; el resolutor la cobraba
--             tal cual), o
--           - la cuantía redondeada a 2 decimales no es ese importe.
--   FALSE en el resto: sin tarifa o sin cuantía (no hay nada que comparar; el resolutor cobraba la cuantía tal cual).
-- Importe con el rol (TarifasService.calcularImporte): PADRE o MADRE, importe_adulto si no es NULL; HIJO o HIJA,
-- importe_menor si no es NULL; en otro caso (NINGUNO, rol NULL o sin importe por rol), importe (NULL desde V32_18 si
-- la tarifa no tiene precio). El redondeo es el de Java (BigDecimal.valueOf(double), HALF_UP): la cuantía DOUBLE se
-- pasa antes a DECIMAL, porque ROUND sobre el DOUBLE no redondea igual (30.005 daría 30.00; Java, 30.01).
--
-- Moiskimdo (organización 1) no tiene filas en tarifa_sede: la mensualidad cobra su cuantía con la marca que sea.
--
-- Coste en producción (mysql:8.0): ADD COLUMN ... NOT NULL DEFAULT al final de la tabla es INSTANT (solo metadatos);
-- el UPDATE recorre alumno_deporte (unos miles de filas). `desplegar_migrar` para antes la app.
--
-- Vuelta atrás: la imagen anterior arranca sobre este esquema (no conoce la columna: ddl-auto=validate solo mira lo
-- mapeado, y sus INSERT la dejan en FALSE), así que basta con volver a ella. Quitar lo nuevo:
-- ALTER TABLE alumno_deporte DROP COLUMN cuantia_personalizada.
--
-- Repetible (el DDL de MySQL no es transaccional): la columna lleva su guarda de existencia (information_schema) y el
-- UPDATE solo pone TRUE donde lo dice la regla. Tras un fallo, `flyway repair` y volver a desplegar.
-- Comprobaciones: docs/multi-escuela/precheck-cuantia-personalizada.sql (antes) y
-- docs/multi-escuela/postcheck-cuantia-personalizada.sql (después).
-- La contracción del catálogo de deportes (PR-E) pasa a V32_20.

SET @schema_name = DATABASE();

SET @sql = (
    SELECT IF(
        EXISTS (SELECT 1 FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'alumno_deporte'
                  AND COLUMN_NAME = 'cuantia_personalizada'),
        'SELECT ''alumno_deporte.cuantia_personalizada already exists''',
        'ALTER TABLE alumno_deporte ADD COLUMN cuantia_personalizada BOOLEAN NOT NULL DEFAULT FALSE'
    )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

UPDATE alumno_deporte ad
JOIN tarifa t
  ON t.id = ad.tarifa_id
SET ad.cuantia_personalizada = TRUE
WHERE ad.cuantia_tarifa IS NOT NULL
  AND ad.cuantia_personalizada = FALSE
  AND (
        (CASE
           WHEN ad.rol_familiar IN ('PADRE', 'MADRE') AND t.importe_adulto IS NOT NULL THEN t.importe_adulto
           WHEN ad.rol_familiar IN ('HIJO', 'HIJA') AND t.importe_menor IS NOT NULL THEN t.importe_menor
           ELSE t.importe
         END) IS NULL
        OR ROUND(CAST(ad.cuantia_tarifa AS DECIMAL(65, 30)), 2) <> ROUND(
             CASE
               WHEN ad.rol_familiar IN ('PADRE', 'MADRE') AND t.importe_adulto IS NOT NULL THEN t.importe_adulto
               WHEN ad.rol_familiar IN ('HIJO', 'HIJA') AND t.importe_menor IS NOT NULL THEN t.importe_menor
               ELSE t.importe
             END, 2)
      );
