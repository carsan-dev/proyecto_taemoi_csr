# Fase 4 · Catálogo común de deportes (CD-2): plan de implementación

Plan para revisión · 10/12/2026 · base `origin/develop` = `2f4fdbf0` (la misma del inventario: no ha avanzado).
Solo diseño: no hay código ni migraciones escritas. Rutas abreviadas: `M/` = `src-api/src/main/resources/db/migration/`,
`J/` = `src-api/src/main/java/com/taemoi/project/`, `T/` = `src-api/src/test/java/com/taemoi/project/`,
`F/` = `src-frontend/src/app/`.

Fuentes:

- Inventario (CD-1): [`fase4-catalogo-deportes/inventario.md`](fase4-catalogo-deportes/inventario.md).
- Boceto aprobado (11 estados; **la maqueta manda sobre el texto**):
  [`fase4-catalogo-deportes/boceto-catalogo-deportes.html`](fase4-catalogo-deportes/boceto-catalogo-deportes.html)
  (artifact <https://claude.ai/artifact/YKkxyPXJ9xmYnzbG5Yj1eN>).
- Formato y decisiones del importador: [`fase4-importacion-plan.md`](fase4-importacion-plan.md) (d556, d558.1-6).
- Patrón ampliar → cambiar → contraer con precheck y postcheck: [`fase3-e10-plan.md`](fase3-e10-plan.md).

Regla: ampliar → cambiar el código → contraer, cada paso en su despliegue; cada PR se prueba en la app real antes del
merge (decisión 341).

## 1. Punto de partida (comprobado el 10/12)

- `origin/develop` = `2f4fdbf0`. Versión Flyway más alta: **V32_15** (`M/V32_15__aceptacion_clase_prueba.sql`).
  Ninguna de las 282 ramas remotas ni de las ramas locales tiene `V32_16` o superior: **V32_16, V32_17, V32_18 y V32_19
  están libres** (V32_18 pasó a ser la ampliación de `tarifa.importe` de la PR-B, d593; V32_19, la marca de cuantía
  personalizada, d597; la contracción, V32_20).
  Volver a comprobarlo al abrir cada PR con migración.
- Todo lo del inventario sigue igual: `disciplina`, `sistema_grados` y `grado` son por escuela (`@TenantId`,
  `J/entities/EntidadOrganizacion.java:23`); el alta copia el catálogo de la escuela plantilla
  (`J/plataforma/CopiaCatalogo.java:54-153`, decisión 392), tarifas incluidas (desactivadas) y productos de examen.
- Datos esperables de Moiskimdo (org. 1): 5 disciplinas, 2 sistemas de grados, 38 grados (19 + 19). Ninguna
  migración crea otra organización; si hay otras en producción, las creó el alta con los códigos de la org. 1. **Lo
  confirma el precheck** (§7), que el propietario lanza antes de la PR-A.
- Ninguno de los 11 JSON dorados (`src-api/src/test/resources/dorado/r2/`) contiene campos de `Disciplina` ni de las
  columnas internas de `Grado` (comprobado: ni `permiteCompeticion` ni `edadAdulto`): las columnas nuevas, con
  `@JsonIgnore`, no los tocan.
- `grupo` no tiene estado (ni `activo` ni baja): «grupos activos» del boceto = grupos de esa disciplina.

## 2. Decisiones (10/12/2026)

| N.º | Decisión |
|---|---|
| d574 | Molde de plataforma (deporte y sus grados). Al activar un deporte, la escuela recibe una copia de los grados enlazada al molde (`disciplina.deporte_id`, `grado.deporte_grado_id`). Los id de Moiskimdo no cambian; la lógica de grados, aptos, productos y PDF no se toca. |
| d575 | Los cambios de grados del molde no se propagan solos: botón «Revisar y aplicar» por escuela y deporte, que enseña los cambios y los aplica. |
| d576 | Grados, orden y colores, solo la plataforma (iguales en todas las escuelas). La escuela cambia el nombre visible, las rayas, sus productos y precios de examen y los meses mínimos (menores y adultos); por defecto, los de la federación. |
| d577 | Por ahora solo la plataforma (`ROLE_ADMIN_PLATAFORMA`) activa, quita y sincroniza los deportes de cada escuela. |
| d578 | Quitar un deporte con alumnos o grupos activos se bloquea con un aviso de cuántos hay. |
| d579 | El kickboxing del molde se siembra con los 19 grados que tiene hoy Moiskimdo. |
| d580 | El «freestyle» de Sierra Sur se llama «Gimnasia acrobática» y usa los cinturones del taekwondo: deporte nuevo del molde sembrado con los grados de taekwondo. |
| d581 | Al activar un deporte NO se copian tarifas ni productos de examen (cambia, para los deportes, lo que hace el alta según la decisión 392). |
| d582 | El importador admite no federados: sin número de federación entran con `tieneLicencia = false` y sin número (nunca inventado); sin número, los repetidos se detectan por DNI o por nombre + fecha de nacimiento. |
| d583 | Al sincronizar, un grado quitado del molde que tienen alumnos no se aplica hasta cambiarlos de grado. |
| d584 | En el importador, un DAN pasa a PUM solo si el alumno no llega a la edad adulta de la disciplina (`edad_adulto`, la regla de la app), no por ser menor de 18 (hoy `J/plataforma/importacion/ConversionGrados.java:14-60` y `ValidacionFilas.java:116`). |
| d585 | Al sincronizar, un grado quitado del molde que en la escuela tiene productos de examen o recompensas no se aplica, aunque no tenga alumnos. |
| d586 | Cada grado del molde lleva a quién aplica: menores, adultos o ambos, editable en la ficha. |
| d587 | La ficha del deporte permite editar edad adulta, competición y licencia; se siembran con los valores actuales (Gimnasia acrobática: adulto a los 14, sin competición ni licencia). |
| d588 | El alta de una escuela copia de la plantilla las tarifas y productos que no son de un deporte (desactivados) y las categorías de competición. |
| d589 | Importador: si un alumno ya está en la escuela (DNI, o nombre y fecha de nacimiento) y llega con otro deporte, se le añade la inscripción y el ensayo lo avisa. |
| d590 | El selector «A quién aplica» tiene cuatro opciones: Menores, Adultos, Ambos y «Nadie (no se usa)», que es `aplica_a = NINGUNO` (lo lleva el molde de kickboxing en intermedios y PUM). |
| d597 | (Sustituye D6-27 de [`entrega6-plan.md`](entrega6-plan.md).) Una marca por inscripción, `alumno_deporte.cuantia_personalizada`, decide si la mensualidad con tarifa por sede cobra el precio de la sede (FALSE) o la cuantía tal cual (TRUE, D6-28); ya no se compara la cuantía con el importe del catálogo, que cambia cuando la escuela cambia el precio. V32_19 la rellena con la regla anterior. Asignar o cambiar la tarifa pone su precio y FALSE; escribir la cuantía a mano, TRUE si no es el precio de su tarifa con su rol; cambiar el rol vuelve a decidirla; guardar sin cambios no la toca. |

Del importador también: Sierra Sur necesita alumnos con dos deportes (p. ej. kickboxing y taekwondo, en dos grupos).

**Boceto.** Su bloque «Decisiones que refleja» usa ya esta numeración (d574-d590). Manda la numeración de esta
tabla; la maqueta manda en lo visual.

## 3. Modelo de datos destino

### 3.1 Plataforma (tablas nuevas, globales: sin `organizacion_id` ni `@TenantId`)

Como `usuario` y `organizacion`: excepción consciente a la decisión 1 de `modelo-datos.md`.

`deporte`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | BIGINT PK AUTO_INCREMENT | |
| `codigo` | VARCHAR(40) NOT NULL | `UNIQUE uk_deporte_codigo`. Mismo valor que `disciplina.codigo` en las escuelas. Fijo una vez creado. |
| `nombre` | VARCHAR(100) NOT NULL | Nombre del catálogo («Por defecto, el del catálogo» en el estado 11). |
| `tiene_grados` | BOOLEAN NOT NULL | «Tiene grados Sí/No» de la ficha (estados 3-5). |
| `permite_competicion`, `requiere_licencia` | BOOLEAN NOT NULL DEFAULT FALSE | Editables en la ficha (d587); se copian a la disciplina al activar. |
| `edad_adulto` | TINYINT NOT NULL | Editable en la ficha (d587); se copia al activar (regla de menores y d584). |
| `orden` | INT NOT NULL DEFAULT 0 | Orden de la lista del catálogo (estado 2). |
| `activo` | BOOLEAN NOT NULL DEFAULT TRUE | Un deporte retirado no se ofrece para activar. |
| `actualizado_en` | DATETIME NOT NULL | Último guardado de la ficha. |

`deporte_grado`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | BIGINT PK AUTO_INCREMENT | |
| `deporte_id` | BIGINT NOT NULL | FK `fk_deporte_grado_deporte` → `deporte(id)`. |
| `codigo` | VARCHAR(40) NOT NULL | `UNIQUE uk_deporte_grado_codigo (deporte_id, codigo)`. Mismo valor que `grado.codigo`. |
| `nombre`, `orden`, `color_1`, `color_2` | como en `grado` | Solo la plataforma (d576). |
| `aplica_a` | ENUM('TODOS','MENORES','ADULTOS','NINGUNO') NOT NULL DEFAULT 'TODOS' | Estructural: solo la plataforma. Selector «A quién aplica» en cada fila de la ficha (d586, d590): Menores, Adultos, Ambos (`TODOS`) o «Nadie (no se usa)» (`NINGUNO`). |
| `requiere_examen` | BOOLEAN NOT NULL DEFAULT TRUE | Estructural. |
| `equivalente_adulto_id` | BIGINT NULL | FK a `deporte_grado(id)`. Sin uso hoy (`Grado.java:62`); se copia. |
| `meses_minimos_menor`, `meses_minimos_adulto` | INT NULL | Los de la federación: valor por defecto de la escuela y «Federación: N» del estado 11. |
| `bloque_temario` | VARCHAR(60) NULL | Valor inicial al copiar; después es de la escuela (no se sincroniza). |
| `retirado` | BOOLEAN NOT NULL DEFAULT FALSE | Quitar un grado del molde lo marca, no lo borra: las copias siguen enlazadas (d583). |

### 3.2 Escuela (lo de hoy, más el vínculo)

| Tabla | Columna nueva | Notas |
|---|---|---|
| `disciplina` | `deporte_id` BIGINT NULL → NOT NULL en V32_20 | FK `fk_disciplina_deporte`; `UNIQUE uk_disciplina_organizacion_deporte (organizacion_id, deporte_id)` desde V32_16 (los NULL no chocan). `disciplina.nombre` pasa a ser el **nombre visible** de la escuela (d576); `activa` = «la imparte». |
| `disciplina` | `grados_sincronizados_en` DATETIME NULL | Fecha de la última activación o sincronización («desde la última vez (12/11/2026)», estado 10). |
| `grado` | `deporte_grado_id` BIGINT NULL → NOT NULL en V32_20 | FK `fk_grado_deporte_grado`; `UNIQUE uk_grado_sistema_deporte_grado (sistema_grados_id, deporte_grado_id)` desde V32_16. |

No cambian: `sistema_grados` (uno por disciplina con grados), `grado.codigo` y el resto de columnas, tarifas,
productos, categorías, grupos, plantillas de preinscripción, `alumno_deporte`, convocatorias. Las entidades `Disciplina`
y `Grado` ganan los campos con `@JsonIgnore` (el JSON de `/api/catalogo` y de los dorados no cambia;
`T/entities/ContratoJsonCatalogoTest.java` lo vigila).

### 3.3 Reglas

**Quién pone cada dato (d576).**

| Dato | Plataforma (molde) | Escuela |
|---|---|---|
| Lista de grados, código, nombre del grado, orden, colores, `aplica_a`, `requiere_examen` | Sí; llega a la escuela al activar o al sincronizar | No |
| Meses mínimos (menores, adultos) | Valor de la federación | Sí, desde Configuración; «Restablecer los de la federación» copia los del molde |
| Nombre del deporte | El del catálogo | Nombre visible (`disciplina.nombre`) |
| Rayas | — | Sí (`disciplina.rallas_activas`, como hoy) |
| Productos y precios de examen | — | Sí (Tesorería, como hoy) |
| `bloque_temario` | Valor inicial | Se queda el suyo |
| Edad adulta, competición, licencia | Sí, en la ficha del deporte (d587); se copian al activar | No cambia en estas pantallas |

**Activar** (plataforma, en `TransaccionEnEscuela.escribir(orgId, …)`):

- Si la escuela ya tiene la disciplina de ese deporte (quitada antes): `activa = TRUE`. Sus grados quedan como estaban;
  si difieren del molde, la tarjeta dice «Hay cambios».
- Si no: crea la disciplina (`codigo`, `nombre`, flags y `edad_adulto` del deporte; `orden` = máximo de la escuela + 1;
  `rallas_activas = FALSE`; `deporte_id`); si `tiene_grados`, un `sistema_grados` (nombre = nombre del deporte,
  `plantilla_origen` = código) y una copia de cada `deporte_grado` no retirado con su `deporte_grado_id`, meses y
  bloque del molde y `equivalente_adulto` resuelto por código. `grados_sincronizados_en = ahora`.
- Sin tarifas, sin productos de examen, recompensa, licencia ni competidor, sin categorías ni plantilla de
  preinscripción (d581; diálogo del estado 8: «hasta entonces no puede cobrar esos exámenes»).
- Un deporte con un código que ya usa otra disciplina de la escuela sin vínculo: 409 (no debería pasar tras V32_16).

**Quitar** (d578): cuenta alumnos activos (`alumno.activo` y `alumno_deporte.activo` de esa disciplina) y grupos de
la disciplina. Con alguno, 409 con los dos números (estado 9). Con cero, `disciplina.activa = FALSE`: no se borra
nada, los id siguen y las inscripciones antiguas siguen apuntando a sus grados.

**Revisar y aplicar** (d575, d583, d585). Cambios = comparación en vivo, por `deporte_grado_id`, entre el molde y la copia de
la escuela (no hay histórico de versiones):

| Cambio | Se detecta | Se aplica |
|---|---|---|
| Grado nuevo | `deporte_grado` no retirado sin copia en el sistema de la escuela | Inserta el grado con meses y bloque del molde y sin productos. |
| Cambio de nombre, orden, color, `aplica_a` o `requiere_examen` | Valor distinto entre molde y copia | Actualiza esa columna; nunca toca meses, bloque ni productos. |
| Grado quitado | `deporte_grado.retirado` con copia en la escuela | Con alumnos en ese grado (cualquier `alumno_deporte.grado_id`, activo o no): **no se aplica** y se dice cuántos (d583). Sin alumnos: se borra la copia (antes, `equivalente_adulto_id` que la apunten a NULL). Con productos de examen o recompensa enlazados en la escuela, aunque no tenga alumnos: **no se aplica** y se dice (d585). |

Aplicar es todo o nada para los cambios aplicables y pone `grados_sincronizados_en = ahora`. «Al día» = ningún cambio.
La comparación usa los bytes (`CAST(CONVERT(x USING utf8mb4) AS BINARY)` en SQL, `equals` en Java), no la intercalación.

**Molde** (estados 3-5): guardar la ficha es todo o nada; quitar un grado lo marca `retirado` (si ninguna escuela lo
tiene copiado, se puede borrar de verdad); el código de un grado nuevo se deriva del nombre (mayúsculas, sin tildes,
`_`), único en el deporte. Un deporte nuevo deriva su código igual, fijo una vez creado. Cambiar de «Tiene grados: Sí» a
«No» con escuelas que lo imparten: 409.

**Configuración de la escuela** (estado 11, `ROLE_ADMIN` como hoy las rayas): por disciplina activa, nombre visible
(obligatorio), interruptor de rayas (solo con grados) y meses por grado; cada mes distinto del molde enseña
«Federación: N». Guardar es todo o nada. Los meses afectan a «Cumple tiempo» y al apto automático
(`AptoExamenPorTiempoService`, `FiltroCumpleTiempo`): es el efecto esperado de d576, y se prueba.

**Alta de escuela** (d581 sobre la decisión 392): la lista de deportes sale del molde (`deporte.activo`) y cada deporte
elegido se activa con la regla de arriba. De la plantilla se sigue copiando lo que no es de un deporte: tarifas y productos sin disciplina (desactivados) y
las categorías de competición (d588).

## 4. Migraciones

Patrón de todas: repetibles tras un fallo y `flyway repair` (guardas en `information_schema` y `NOT EXISTS`, como
`M/V23`, `M/V32_8`), códigos comparados en binario (`CAST(CONVERT(x USING utf8mb4) AS BINARY)`, como `M/V31_19`),
claves ajenas añadidas con `foreign_key_checks = 0` tras rellenar (como `M/V23:174-210`), errores con nombre mediante
`SELECT 1 FROM <tabla_que_explica_el_error>` (truco de `M/V28__contraccion_catalogo.sql:62-70`).

### 4.1 `V32_16__catalogo_deportes_plataforma.sql` (PR-A, ampliar)

1. **Comprobación previa** (antes de cualquier cambio), con error con nombre si:
   - alguna disciplina de cualquier escuela tiene un código fuera de los seis del molde
     (`catalogo_deportes_disciplina_con_codigo_fuera_del_molde`);
   - algún `sistema_grados` lo usan dos disciplinas (`catalogo_deportes_sistema_compartido`).
   El precheck (§7) cuenta los dos antes del despliegue.
2. `CREATE TABLE IF NOT EXISTS deporte` y `deporte_grado` (InnoDB, utf8mb4).
3. **Siembra del molde** (`NOT EXISTS` por código). Flags y edad, de la disciplina de la org. 1 con ese código; nombre y
   orden, los de la maqueta (literales):

   | Orden | Código | Nombre del catálogo | Grados | Flags y edad |
   |---|---|---|---|---|
   | 1 | `TAEKWONDO` | Taekwondo | 19, copia del sistema de TAEKWONDO de la org. 1 | de la org. 1 (competición, licencia, 14) |
   | 2 | `KICKBOXING` | Kickboxing | 19, copia del sistema de KICKBOXING de la org. 1 (d579: MARRÓN, `NINGUNO` en intermedios y PUM, PUM sin bloque) | de la org. 1 (competición, licencia, 15) |
   | 3 | `GIMNASIA_ACROBATICA` | Gimnasia acrobática | 19, copia de los `deporte_grado` de TAEKWONDO (d580), `bloque_temario` NULL | d587: sin competición ni licencia, 14 |
   | 4 | `PILATES` | Pilates | sin grados | de la org. 1 |
   | 5 | `DEFENSA_PERSONAL_FEMENINA` | Defensa personal femenina | sin grados | de la org. 1 |
   | 6 | `ACONDICIONAMIENTO` | Acondicionamiento físico | sin grados | de la org. 1 |

   Los grados del molde se copian columna a columna (`codigo`, `nombre`, `orden`, `color_1`, `color_2`, `aplica_a`,
   `requiere_examen`, `meses_minimos_menor`, `meses_minimos_adulto`, `bloque_temario`) del sistema al que apunta la
   disciplina de ese código en la org. 1; `equivalente_adulto_id` se resuelve por código en un segundo `UPDATE` (hoy
   todos NULL). «Defensa personal femenina» en el molde (maqueta, estado 2) frente a «Defensa Personal Femenina» en
   Moiskimdo (V30, D2): Moiskimdo conserva el suyo como nombre visible.
4. `ALTER TABLE disciplina ADD deporte_id BIGINT NULL, ADD grados_sincronizados_en DATETIME NULL` + índice.
5. `ALTER TABLE grado ADD deporte_grado_id BIGINT NULL` + índice.
6. **Relleno en todas las escuelas**: `disciplina.deporte_id` por código; `grado.deporte_grado_id` por (deporte de la
   disciplina que usa su sistema, código); `grados_sincronizados_en = NOW()` en las disciplinas con grados.
7. Únicos `uk_disciplina_organizacion_deporte` y `uk_grado_sistema_deporte_grado` y las cuatro FK
   (`fk_disciplina_deporte`, `fk_grado_deporte_grado`, `fk_deporte_grado_deporte`, `fk_deporte_grado_equivalente`).

Qué no hace: no cambia ningún id ni ninguna columna existente, ni alumnos, grupos, convocatorias, aptos, cargos,
tarifas ni productos. La imagen anterior arranca igual (`ddl-auto=validate` solo mira lo mapeado; las columnas nuevas
son NULL). Vuelta atrás: la imagen anterior, sin tocar la base.

### 4.2 `V32_17__catalogo_deportes_resincronizar.sql` (PR-B)

Repite el paso 6 de V32_16 (sin efecto si ya está al día), por si entre los despliegues de A y B el alta antigua creó
una escuela sin vínculos (patrón V26). Si encuentra un código fuera del molde, para con el mismo error con nombre.

### 4.2 bis `V32_18__tarifa_importe_sin_precio.sql` (PR-B, ampliar, d593)

`tarifa.importe` pasa a admitir NULL (= «sin precio»). No cambia ninguna fila; conserva el tipo `DECIMAL(8,2)`, sin
valor por defecto nuevo; repetible. El alta crea por cada deporte elegido un juego fijo de tarifas por defecto
(desactivadas, importes NULL; las familiares solo con taekwondo) y el servidor rechaza con 400 asignar a un alumno una
tarifa desactivada o sin precio para su rol, solo cuando la tarifa cambia (las inscripciones que ya la tienen no se
tocan; las mensualidades siguen cobrando `alumno_deporte.cuantia_tarifa`). La imagen anterior arranca igual
(`ddl-auto=validate` no mira la nulabilidad) mientras no haya tarifas sin precio. Volver a NOT NULL exige antes dar precio
a las que no lo tienen.

### 4.2 ter `V32_19__cuantia_personalizada.sql` (ampliar, d597)

Fuera del catálogo de deportes, pero toma el número siguiente: `alumno_deporte.cuantia_personalizada` BOOLEAN NOT NULL
DEFAULT FALSE al final de la tabla, rellenada con la regla de D6-27 (TRUE si hay tarifa y cuantía y la cuantía,
redondeada a 2 decimales, no es `calcularImporte(tarifa, rol)`, o la tarifa no tiene importe para ese rol). No cambia
ninguna otra columna ni fila; la imagen anterior arranca igual. Precheck y postcheck:
`precheck-cuantia-personalizada.sql` y `postcheck-cuantia-personalizada.sql`. Moiskimdo no tiene `tarifa_sede`: sus
mensualidades no cambian.

### 4.3 `V32_20__catalogo_deportes_contraccion.sql` (PR-E, contraer)

En un despliegue posterior a V32_18 y con el precheck limpio.

1. Guarda «no en el mismo despliegue que V32_16» (tabla temporal de conexión, como `M/V28:55-71`, con propiedad de
   Flyway para desactivarla en pruebas).
2. Error con nombre si hay disciplinas sin `deporte_id`, códigos distintos del de su deporte, o grados de un sistema
   en uso sin `deporte_grado_id`.
3. `disciplina.deporte_id` y `grado.deporte_grado_id` NOT NULL.
4. En el código de la misma PR: se retira `app.plataforma.plantilla-organizacion-id` (`J/plataforma/AltaEscuelaService.java:102`)
   y lo que quede de la lectura de la plantilla. `disciplina.codigo` y `nombre` se quedan: los usa toda la API.

Vuelta atrás: la copia de `desplegar_migrar`.

## 5. Mapeo de las filas existentes (sin cambiar ningún id)

**Moiskimdo (org. 1).**

| Fila de la escuela | Se enlaza con | Cambia |
|---|---|---|
| `disciplina` TAEKWONDO | `deporte` TAEKWONDO | `deporte_id`, `grados_sincronizados_en` |
| `disciplina` KICKBOXING | `deporte` KICKBOXING | ídem |
| `disciplina` PILATES, DEFENSA_PERSONAL_FEMENINA, ACONDICIONAMIENTO | su `deporte` (sin grados) | `deporte_id` |
| 19 `grado` del sistema de TAEKWONDO (id heredados de la base antigua) | `deporte_grado` de TAEKWONDO con el mismo código | `deporte_grado_id` |
| 19 `grado` del sistema de KICKBOXING | `deporte_grado` de KICKBOXING con el mismo código | `deporte_grado_id` |
| `sistema_grados`, tarifas, productos, categorías, alumnos, grupos | — | nada |

Como el molde de TAEKWONDO y KICKBOXING es una copia exacta de Moiskimdo, sus dos deportes salen «Al día» y sus meses
no muestran «Federación: N». GIMNASIA_ACROBATICA no tiene disciplina en Moiskimdo.

**Otras escuelas** (solo si el precheck las encuentra): las creó el alta con los códigos de la org. 1, así que se
enlazan igual, por código. Si alguna tuviera un código fuera del molde, V32_16 para antes de cambiar nada y se decide
con el propietario. Si sus grados difieren del molde (no debería: el catálogo de la escuela es de solo lectura hoy),
saldrá «Hay cambios» y nada cambia hasta aplicarlo.

## 6. Importador (PR-D)

**Una fila por persona y deporte, agrupadas por persona** (frente a columnas por deporte). Por qué:

- El export de la federación ya es una fila por licencia, y cada deporte lleva su grado, número, fecha de licencia,
  grupo y tarifa: con columnas serían unas cinco por deporte (treinta con el catálogo actual) y la hoja cambiaría cada
  vez que la plataforma añada un deporte.
- La validación, el informe y la hoja con errores (d558.6) ya trabajan por fila y por celda: siguen igual.
- Contra: los datos personales se repiten. Se resuelve con la regla de coincidencia de abajo; en la segunda fila
  pueden ir vacíos.

Cambios:

- Columna nueva `disciplina` (código o nombre visible de una disciplina activa de la escuela; sin distinguir mayúsculas
  ni tildes). Sin columna o con la celda vacía, la única activa (como hoy); con varias activas y la celda vacía, error
  de esa fila. El parámetro `disciplina` del endpoint sigue valiendo como valor por defecto.
- **Persona**: DNI/NIE normalizado si lo hay; si no, nombre + apellidos normalizados + fecha de nacimiento (d582). Las
  filas de una persona: los datos personales (nombre, apellidos, fecha, DNI, sede, correo, teléfonos, dirección, tutor,
  uso de imagen, observaciones) vacíos se toman de su primera fila; si van rellenos y no coinciden, error que cita la
  primera fila. La misma persona dos veces en la misma disciplina, error.
- **Número de federación opcional** (d582): con número, `tieneLicencia = true` y repetidos por (disciplina, número),
  en la hoja y en la escuela (como hoy, `ValidacionFilas.java:101`). Sin número, `tieneLicencia = false`, número
  NULL (nunca inventado), y repetidos por DNI o por nombre + fecha de nacimiento contra los alumnos de la escuela. La
  cabecera `numero_federacion` sigue siendo obligatoria; la celda no.
- **Alumno ya existente** en la escuela con esa disciplina: «ya cargada» (se salta). Con otra disciplina (d589): se le añade la
  inscripción a esa disciplina (y su grado y grupo) sin tocar sus datos personales, y el ensayo lo avisa en esa fila.
- **Grado**: obligatorio solo si la disciplina tiene grados; en una sin grados, la celda vacía (si no, error). Se quita
  el 400 «no tiene sistema de grados» (`ImportacionAlumnosService.java:280-281`). Conversión (d584):
  `ConversionGrados.convertir(texto, menorEnLaDisciplina)` con
  `CatalogoDisciplinasService.esMenorPorAnioNatural(fechaNacimiento, edadAdulto, añoDeLaCarga)`
  (`J/services/CatalogoDisciplinasService.java:138-143`), la misma regla de la app. Los 18 años siguen valiendo solo
  para lo legal (aviso de adulto sin DNI). Si el PUM resultante tiene `aplica_a = NINGUNO` en esa disciplina
  (kickboxing no tiene PUM, V31_20), error de fila: «en esta disciplina no hay PUM».
- **Grupo**: se valida contra la sede y la disciplina de su fila (`grupo.disciplina_id`). **Tarifa**: de esa
  disciplina o general.
- **Escritura**: un alumno por persona con todas sus inscripciones (`deportesInicial` con varias) y todos sus grupos;
  principal, la de su primera fila. Todo o nada, ensayo, auditoría sin nombres: como hoy.
- **Informe**: recuentos de personas e inscripciones; detalle por fila (número de fila, disciplina y número de
  federación si lo hay), sin nombres ni DNI.
- Pantalla de Plataforma (`F/componentes/endpoints/plataforma-importar-alumnos/`): no cambia salvo textos. Si el informe
  necesita columnas nuevas, se para y se pregunta (boceto `fase4-importacion/boceto-importar-alumnos.html`).

## 7. Precheck y postcheck

Ficheros de solo lectura, solo recuentos y sumas (sin nombres de alumnos, DNI ni id sueltos):

- [`precheck-catalogo-deportes.sql`](precheck-catalogo-deportes.sql): antes de la PR-A, antes de la PR-B y antes de la
  PR-E. Da la versión, las comprobaciones que harían parar V32_16 y V32_20, y la **foto de invariantes**.
- [`postcheck-catalogo-deportes.sql`](postcheck-catalogo-deportes.sql): tras la PR-A, la PR-B y la PR-E, y también
  antes de la PR-E (sus consultas de vínculos son las condiciones que harían parar V32_20). Da el molde, los vínculos y
  **la misma foto de invariantes**, que debe salir idéntica a la del precheck.
- Ninguno de los dos se ha ejecutado todavía contra una base: el implementador de la PR-A los lanza contra la copia
  local antes y después de migrar, y corrige lo que haga falta en la misma PR.

Invariantes (consulta 5 de los dos, idéntica byte a byte): por escuela, disciplinas (número, suma de id, activas, sistemas, rallas, edades);
sistemas; grados (número, suma de id, orden, meses, productos y CRC32 de código, nombre, colores, `aplica_a` y bloque);
inscripciones (número, suma de `disciplina_id` y de `grado_id`, activas, aptos, aptos quitados a mano, licencias);
alumnos por grado (consulta 6); grupos y `alumno_grupo`; convocatorias y `alumno_convocatoria` (CRC32 de los grados en
texto); tarifas; productos; categorías; cargos de examen y recompensa (`producto_alumno` con `producto.tipo` EXAMEN o
RECOMPENSA: número, pagados, suma de precios).

Los literales son ASCII (los nombres con tilde se comparan por `HEX`), así que no hace falta
`--default-character-set=utf8mb4`; se deja en el comando por costumbre. Comando, desde `/opt/taemoi`:

`docker exec -i taemoi-mysql-prod sh -c 'mysql -t --default-character-set=utf8mb4 -h 127.0.0.1 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE' < docs/multi-escuela/precheck-catalogo-deportes.sql`

(igual con `postcheck-catalogo-deportes.sql`).

## 8. PR en orden

Orden: A → B → C → E; D puede ir en paralelo con B y C (solo depende del catálogo de la escuela, que ya existe), y
debe estar desplegada antes de la carga real de Sierra Sur (I5). Entre B y E, unos días en producción.

### PR-A · Ampliar (V32_16)

- **Alcance**: §4.1, solo la migración. Las entidades `Deporte` y `DeporteGrado`, los campos nuevos de `Disciplina` y
  `Grado` y sus repositorios pasan a la PR-B: `ddl-auto=validate` no los exige (solo mira lo mapeado) y así la PR-A no
  cambia código Java de main.
- **Ficheros**: `M/V32_16__catalogo_deportes_plataforma.sql`.
- **Tests**: `T/integracion/CatalogoDeportesV32_16MigracionIntegrationTest` (`@Tag("migracion")`): migra a 32.15,
  crea una segunda escuela con la forma del alta, migra a 32.16 y comprueba 6 deportes, 19/19/19 grados, molde igual
  a Moiskimdo, todos los vínculos, ningún id cambiado e invariantes iguales; repetible; para con error con nombre ante
  un código fuera del molde y ante un sistema compartido. `ContratoJsonCatalogoTest` y los dorados, sin cambios. Maven
  completo (`./mvnw -o verify`).
- **Riesgo**: medio (DDL y relleno sobre datos reales, sin cambiar filas existentes).
- **Nivel**: careful: migración sobre la base de Moiskimdo con siembra, relleno en todas las escuelas y FK.
- **Despliegue**: con migración V32_16 → `desplegar_migrar` + postcheck, y `comprobar`.
- **Prueba en la app real**: copia de la base en `taemoi-pruebas`; precheck → arranque con V32_16 → postcheck (foto
  idéntica); recorrer alumnos, ficha con grados de taekwondo y kickboxing, aptos y «Cumple tiempo», material de examen,
  un PDF con cinturón, una convocatoria, Configuración de rayas, y dar de alta una escuela de prueba con el código
  antiguo (queda sin vínculo hasta V32_17).

### PR-B · API (molde, deportes de cada escuela, Configuración, alta) + V32_17 y V32_18

- **Alcance**: §3.3, §4.2 y §4.2 bis.
  - Entidades (llegan de la PR-A): `Deporte` y `DeporteGrado` (sin `@TenantId`) con sus repositorios;
    `Disciplina.deporte`, `Disciplina.gradosSincronizadosEn` y `Grado.deporteGrado` con `@JsonIgnore`.
  - Plataforma (`ROLE_ADMIN_PLATAFORMA`): `GET/POST /api/plataforma/deportes`, `GET/PUT /api/plataforma/deportes/{id}`
    (ficha con sus grados, todo o nada); resumen por escuela (deportes que imparte y si hay cambios: estado 6);
    `GET /api/plataforma/escuelas/{organizacionId}/deportes` (imparte / no imparte, alumnos activos, grupos, grados,
    estado: estado 7); `POST` y `DELETE …/deportes/{deporteId}` (activar; quitar con 409 y recuentos);
    `GET` y `POST …/deportes/{deporteId}/cambios` (revisar y aplicar; el `POST` dice qué se aplicó y qué no).
  - Escuela (`ROLE_ADMIN`): `GET/PUT /api/admin/configuracion/deportes` (nombre visible, rayas, meses con los de la
    federación). `/api/admin/configuracion/rallas` se queda hasta que la pantalla deje de usarlo.
  - Alta: `AltaEscuelaService` y `GET /api/plataforma/plantilla/disciplinas` leen el molde; `CopiaCatalogo` deja de
    copiar lo de cada deporte y activa cada deporte elegido; sigue copiando tarifas y productos sin disciplina
    (desactivados) y las categorías de competición (d588). Además crea por cada deporte elegido su juego fijo de tarifas
    por defecto, desactivadas y sin precio (d593): TAEKWONDO, `ADULTO`, `ADULTO_GRUPO`, `INFANTIL`, `INFANTIL_GRUPO` y las
    familiares `FAMILIAR`, `HERMANOS`, `PADRES_HIJOS`; ACONDICIONAMIENTO, `ACONDICIONAMIENTO_1_DIA`, `_2_DIAS`,
    `_1_DIA_OTRO` y `_2_DIAS_OTRO`; cualquier otro deporte, una con su código. Activar un deporte después no crea
    tarifas (d581).
  - Tarifas (d593): el servidor rechaza con 400 asignar a un alumno una tarifa desactivada o sin precio (importe NULL
    para su rol) en todos los puntos de asignación (alta y ficha, cambio de tarifa, preinscripción, importador), solo si
    la tarifa cambia; el código que lee `tarifa.importe` tolera NULL. El frontend no cambia en la PR-B: las tarifas sin precio nacen
    desactivadas y no salen en las listas; poner precio y activar se hace en la pantalla Escuela › Tarifas de la PR-C
    (boceto aprobado, decisión 596, estados 12-15 del boceto).
  - Molde: la ficha lee y guarda `aplica_a` de cada grado (d586; los cuatro valores, d590) y `edad_adulto`, `permite_competicion` y
    `requiere_licencia` del deporte (d587, validados: edad entre 1 y 99); se copian a la disciplina al activar.
  - Revisar y aplicar: un grado quitado con productos de examen o recompensa en la escuela no se aplica y lo dice (d585).
  - Todo escritor de `disciplina` y `grado` fija los vínculos (incluido `J/config/InicializadorDatos.java`, que siembra
    grados en una base vacía).
  - Auditoría de plataforma en activar, quitar, sincronizar y guardar el molde, sin datos personales.
- **Ficheros**: `J/entities/Deporte.java`, `DeporteGrado.java`, `Disciplina.java`, `Grado.java`;
  `J/repositories/DeporteRepository.java`, `DeporteGradoRepository.java`; `J/plataforma/` (servicio de catálogo de
  plataforma y de deportes por escuela; `AltaEscuelaService`,
  `CopiaCatalogo`, `PlantillaCatalogo*`); `J/controllers/PlataformaController.java` (o uno nuevo de deportes);
  `J/controllers/` configuración de deportes; DTO; `M/V32_17__catalogo_deportes_resincronizar.sql`;
  `M/V32_18__tarifa_importe_sin_precio.sql`; `J/services/impl/TarifasServiceImpl.java`;
  `src-api/src/test/resources/seguridad/matriz-permisos.txt`.
- **Tests**: integración de activar (copia enlazada, sin tarifas ni productos, d581), reactivar, quitar bloqueado y
  permitido (d578), sincronizar con grado nuevo, color cambiado, `aplica_a` cambiado y grado quitado con y sin alumnos (d583) y
  con productos de examen o recompensa sin alumnos (d585), Moiskimdo «Al
  día» y sin cambios tras sincronizar; molde: guardar, retirar grado, «Tiene grados» con escuelas, `aplica_a`, edad adulta, competición y licencia (d586,
  d587) y su copia al activar; Configuración: meses
  y nombre, todo o nada, «Restablecer»; meses cambiados → «Cumple tiempo» y apto con los meses nuevos; nada escrito en
  otra escuela; alta (`AltaEscuela*IntegrationTest`, `PlantillaCatalogoTest`, `OtraEscuela*IntegrationTest` actualizados
  a d581, d588 y d593: tarifas y productos sin disciplina desactivados, categorías de competición copiados y juego de
  tarifas por defecto sin precio); tarifas desactivadas o sin precio rechazadas al asignarlas, no al conservarlas (d593); paridad (`CatalogoParidadIntegrationTest`, `TarifasProductosParidadIntegrationTest`) sin cambios; migración
  V32_17 y V32_18 (`MySqlSmokeIntegrationTest` en 32.18). **Matriz de permisos**: una línea por método y ruta nuevos
  (plataforma: solo SOLO_PLATAFORMA; configuración
  de deportes: solo PROPIETARIO), `MatrizPermisosTest` en verde. Dorados sin cambios. Maven completo.
- **Riesgo**: alto (escribe el catálogo de escuelas reales; los meses mueven el apto automático).
- **Nivel**: careful + revisión Opus: dinero indirecto (cobro de exámenes), aptos de alumnos reales y permisos nuevos.
- **Despliegue**: con migración V32_17 y V32_18 → `desplegar_migrar` + postcheck, y `comprobar`.
- **Prueba en la app real**: en la copia, con la sesión de plataforma y llamadas a la API (las pantallas llegan en C):
  Moiskimdo sale «Al día» en todo; en una escuela de prueba, activar Gimnasia acrobática, quitar un deporte con alumnos
  (bloqueado) y sin ellos; cambiar un color y retirar un grado en el molde y sincronizar; cambiar meses en la
  Configuración de la escuela de prueba y ver «Cumple tiempo»; alta de escuela nueva con sus tarifas por defecto
  desactivadas y sin precio (ninguna asignable hasta darle precio y activarla).

### PR-C · Pantallas del panel nuevo

- **Alcance**: los 11 estados del boceto. Plataforma › Deportes (lista, ficha, editar con barra de cambios, guardado
  con aviso, nuevo deporte = ficha vacía) y Plataforma › Escuelas (lista, deportes de la escuela con Activar, Quitar
  bloqueado y Revisar y aplicar), con entradas en el grupo Plataforma (`F/panel-nuevo/navegacion/menu-panel.ts:170-195`,
  `condicion: 'plataforma'`, `plataformaGuard`); Escuela › Configuración: la sección «Rayas hacia el examen» pasa a
  «Deportes», un bloque plegable por deporte (`F/panel-nuevo/escuela/configuracion/`). «Nueva escuela» lista el molde.
  En la ficha del deporte, el selector «A quién aplica» en cada fila de grado (d586) con Menores, Adultos,
  Ambos y «Nadie (no se usa)» (d590) y, en «Datos», edad adulta,
  competición y licencia federativa (d587); en «Revisar y aplicar», el aviso del grado con productos de examen (d585).
  Carga diferida (lazy); skill `impeccable`; maqueta delante en cada revisión.
- **Pendientes que llegan de la revisión de la PR-B**:
  - (a) Pantalla Escuela › Tarifas con su API (precio, dos precios en Padres e hijos, activar solo con precio, avisos de
    alumnos que conservan su cuota) y entrada «Tarifas» en el menú Escuela (boceto aprobado, decisión 596, estados
    12-15).
  - (b) `PADRES_HIJOS` en la ficha: mandar el rol antes que la tarifa o parar la cadena al primer error
    (`ficha-alumno-base.ts:4035-4074`, `AlumnoDeporteServiceImpl.java:507`).
  - (c) `web-plantilla/comun/tarifas.ts:36` (`?? 0`) y `catalogo.models.ts:62` deben tratar importe null como «sin
    precio»; y el texto «importe de referencia» de `plataforma-nueva-escuela.component.html:149` y `:185`.
- **Ficheros**: `F/app.routes.ts` (rutas hermanas de `/plataformaNuevaEscuela`), componentes nuevos de plataforma,
  `F/servicios/plataforma/`, `F/panel-nuevo/escuela/configuracion/*`, `menu-panel.ts`.
- **Tests**: specs de cada componente (estados vacío, error, 409 de quitar, cambios no aplicables), del servicio y de la
  configuración (incluidos en la lista de `angular.json` que corre Karma); `ng build` y presupuesto del bundle inicial
  (aviso en 1.500.000 bytes), medido en el worktree tras `npm ci`.
- **Riesgo**: medio (pantallas nuevas; Configuración es una pantalla en uso).
- **Nivel**: medium + revisión contra la maqueta: UI pura sobre un boceto aprobado, sin dinero ni migración. Si se
  prefiere en dos PR: C1 plataforma y C2 Configuración.
- **Despliegue**: sin migración → `desplegar`, y `comprobar`.
- **Prueba en la app real**: recorrer los 11 estados en escritorio (1280) y móvil (375) con la copia y una escuela de
  prueba; Configuración como propietario de Moiskimdo (sin «Modificado» salvo el nombre de Defensa personal femenina).

### PR-D · Importador: varios deportes, no federados y regla DAN/PUM

- **Alcance**: §6, con d589: una segunda carga añade la inscripción de otro deporte a un alumno que ya está en la
  escuela, con aviso en el ensayo.
- **Ficheros**: `J/plataforma/importacion/` (`ColumnasHoja`, `ValidacionFilas`, `ConversionGrados`,
  `ContextoEscuela`, `DatosAlumno`, `ImportacionAlumnosService`, `InformeImportacion`, `HojaRevisada`).
- **Tests**: `T/integracion/ImportacionAlumnosIntegrationTest` ampliado: persona con taekwondo y kickboxing en dos
  grupos (un alumno, dos inscripciones); filas con datos personales distintos; no federado sin número (sin licencia, sin
  número) y su repetido por DNI y por nombre + fecha; repetir la carga no duplica; segunda carga con otro deporte añade la
  inscripción al alumno existente (por DNI y por nombre + fecha) y el ensayo lo avisa (d589); DAN de un alumno de 14 en taekwondo
  (adulto: DAN) y de 14 en kickboxing (menor: error, sin PUM); disciplina sin grados con grado relleno; grupo de otra
  disciplina; ensayo sin escritura; todo o nada; nada en otra escuela; cero cargos y cero correos; tests unitarios de
  `ConversionGrados`. Matriz de permisos sin cambios. Maven completo.
- **Riesgo**: alto (datos de alumnos, muchos menores).
- **Nivel**: careful + revisión Opus: datos personales de menores y una carga real todo o nada.
- **Despliegue**: sin migración → `desplegar`, y `comprobar`.
- **Prueba en la app real**: ensayo en la copia local con la hoja de Sierra Sur (I4; la hoja no entra en el repositorio)
  y con una hoja sintética con dos deportes, no federados y DAN cerca de la edad adulta; descargar la hoja con errores.

### PR-E · Contraer (V32_20)

- **Alcance**: §4.3.
- **Ficheros**: `M/V32_20__catalogo_deportes_contraccion.sql`; `AltaEscuelaService` y propiedades sin la plantilla;
  `Disciplina.deporte` y `Grado.deporteGrado` `nullable = false`.
- **Tests**: migración `@Tag("migracion")`: para con error con nombre si falta un vínculo y si va en el mismo
  despliegue que V32_16; aplica con la base limpia. Maven completo.
- **Riesgo**: medio (sin vuelta atrás sin la copia).
- **Nivel**: medium: DDL corto que copia guardas probadas (V28) y que el precheck deja sin sorpresas.
- **Despliegue**: con migración V32_20 → antes, precheck y postcheck limpios (vínculos a 0); `desplegar_migrar` +
  postcheck, y `comprobar`.
- **Prueba en la app real**: en la copia, precheck → arranque con V32_20 → postcheck; alta de una escuela de prueba,
  activar y quitar un deporte, sincronizar.

## 9. Preguntas abiertas

Todas resueltas el 10/12/2026:

1. Grado quitado del molde sin alumnos pero con productos de examen o recompensa: resuelta con d585 (no se aplica).
2. A quién aplica un grado del molde: resuelta con d586 (selector en la fila del grado).
3. Edad adulta, competición y licencia, y los de Gimnasia acrobática: resuelta con d587 (editables en la ficha).
4. Qué sigue copiando el alta de la escuela plantilla: resuelta con d588 (lo que no es de un deporte, desactivado, y
   las categorías de competición).
5. Importar a un alumno que ya está en la escuela con otro deporte: resuelta con d589 (se añade la inscripción, con
   aviso).
