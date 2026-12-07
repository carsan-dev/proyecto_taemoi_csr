-- Asunción de responsabilidad de la clase de prueba gratis (decisión del propietario): quien pide la clase desde la web
-- pública marca una casilla obligatoria por la que asume la responsabilidad por accidentes o lesiones propios de la
-- práctica (en menores, el padre, la madre o el tutor). La aceptación se guarda como constancia y se borra sola a los
-- cinco años (AceptacionClasePruebaPurgaJob, cada noche). Sin DNI.
--
-- SOLO AMPLÍA: una tabla nueva VACÍA. No cambia ninguna tabla, columna, índice, restricción ni fila existente. El código
-- anterior sigue funcionando sobre este esquema: no conoce la tabla (ddl-auto=validate solo mira lo mapeado).
--
--   aceptacion_clase_prueba   Una fila por solicitud aceptada (POST /api/mail/clase-prueba), en la escuela de la
--                             petición (la misma cuyo buzón recibe el correo). Su id es el «N.º» de la aceptación.
--     nombre                  Quien la pide y acepta (hasta 50).
--     contacto                Teléfono o correo, tal cual se recibió una vez recortado (hasta 160).
--     quien                   'yo' (la clase es para quien escribe) o 'peque' (para su hijo o hija).
--     participante            Nombre del hijo o hija (hasta 50); NULL si la clase es para quien escribe.
--     edad                    Edad del hijo o hija (3-17), si la indicó; NULL si no.
--     clase                   Valor de la clase elegida ('tkd', 'pilates'…); la validación la exige.
--     version_texto           Versión del texto de responsabilidad aceptado (hoy 1).
--     aceptada_en             Hora del servidor al aceptarla, local de la escuela (Europe/Madrid), sin fracciones.
--   Índices: (organizacion_id, aceptada_en) para el borrado por escuela y la clave ajena; (aceptada_en) para el borrado
--   por fecha.
--
-- Coste en producción (mysql:8.0): un CREATE TABLE vacío. `desplegar_migrar` para antes la app.
--
-- Vuelta atrás: la imagen anterior arranca sobre este esquema, así que basta con volver a ella, sin tocar la base de
-- datos. Quitar lo nuevo borraría las aceptaciones guardadas: DROP TABLE aceptacion_clase_prueba.
--
-- Repetible: CREATE TABLE IF NOT EXISTS es atómico en MySQL 8. Tras un fallo, `flyway repair` y volver a desplegar.

CREATE TABLE IF NOT EXISTS aceptacion_clase_prueba (
  id BIGINT NOT NULL AUTO_INCREMENT,
  organizacion_id BIGINT NOT NULL,
  nombre VARCHAR(50) NOT NULL,
  contacto VARCHAR(160) NOT NULL,
  quien VARCHAR(5) NOT NULL,
  participante VARCHAR(50) NULL,
  edad INT NULL,
  clase VARCHAR(20) NULL,
  version_texto INT NOT NULL,
  aceptada_en DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_aceptacion_clase_prueba_organizacion_aceptada_en (organizacion_id, aceptada_en),
  KEY idx_aceptacion_clase_prueba_aceptada_en (aceptada_en),
  CONSTRAINT fk_aceptacion_clase_prueba_organizacion FOREIGN KEY (organizacion_id) REFERENCES organizacion(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
