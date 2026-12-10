# Inventario · Catálogo común de deportes (10/12/2026)

Trabajo de solo lectura. Base leída: `origin/develop` = `2f4fdbf0` (con `git show`/`git grep`), porque el
`merge --ff-only` desde `4b5239af` se abortó: `src-frontend/package-lock.json` tiene cambios locales que el merge
pisaría. No se forzó nada ni se tocó el árbol de trabajo. El índice de CodeGraph corresponde a `4b5239af`
(254 commits por detrás; de `src-api` cambian 96 ficheros, entre ellos V32_13 a V32_15); todo lo citado abajo se
ha comprobado en `origin/develop`.

Rutas abreviadas: `M/` = `src-api/src/main/resources/db/migration/`, `J/` = `src-api/src/main/java/com/taemoi/project/`,
`F/` = `src-frontend/src/app/`.

---

## 1. Modelo actual

### Tablas y migraciones

| Tabla | Creada / cambiada | Columnas clave | Únicos, índices y FK | ¿Por organización? |
|---|---|---|---|---|
| `sistema_grados` | V23 (`M/V23:38`) | `organizacion_id`, `nombre`, `plantilla_origen` | `uk_sistema_grados_organizacion_nombre (organizacion_id, nombre)` (`V23:44`); FK a organización | Sí |
| `disciplina` | V23 (`M/V23:51`); V24 (+`producto_licencia_id`, `producto_competidor_id`, `V24:331-332`); V32_8 (+`rallas_activas`, `V32_8:64`) | `codigo` VARCHAR(40), `nombre`, `sistema_grados_id` NULL, `permite_competicion`, `requiere_licencia`, `edad_adulto`, `orden`, `activa` | `uk_disciplina_organizacion_codigo (organizacion_id, codigo)` (`V23:63`); FK a `sistema_grados` (`V23:66`) | Sí |
| `grado` | V1 (`M/V1:54`, enum `tipo_grado`); V19 (+`organizacion_id`); V23 (+catálogo, `V23:121`); V24 (+`producto_examen_id`, `producto_recompensa_id`, `V24:252-253`); V28 (borra `tipo_grado`, `codigo` NOT NULL); V30 (nombres y colores); V31_19/V31_20 (kickboxing de la org. 1) | `sistema_grados_id`, `codigo`, `nombre`, `orden`, `color_1/2`, `aplica_a`, `equivalente_adulto_id`, `requiere_examen`, `meses_minimos_menor/adulto`, `bloque_temario` | `uk_grado_sistema_codigo (sistema_grados_id, codigo)`; FK `fk_grado_sistema_grados` (`V23:187`), `fk_grado_equivalente_adulto` (`V23:204`) | Sí |
| `alumno_deporte` | V1 (`M/V1:142`); V23/V26/V28 | `disciplina_id` NOT NULL (V26), `grado_id` (FK desde V1, `M/V1:166-179`), `tarifa_id`, `medias_rallas` (V32_8) | `uk_alumno_deporte_alumno_disciplina (alumno_id, disciplina_id)` (`V28:373`); `fk_alumno_deporte_disciplina` (`V23:369`) | Sí |
| `grupo` | V1 (`M/V1:277`); V23/V26/V28 | `disciplina_id` NOT NULL, `tipo` (texto libre), `sede_id` | `fk_grupo_disciplina` (`V23:423`) | Sí |
| `turno` | V1 (`M/V1:311`) | `tipo` (texto libre: «Taekwondo», «Kickboxing»…) | — | Sí |
| `convocatoria` | V23/V26/V28 | `disciplina_id` | `fk_convocatoria_disciplina` (`V23:477`) | Sí |
| `alumno_convocatoria` | V1 (`M/V1:240`), V28 | `grado_actual`, `grado_siguiente`: texto VARCHAR(40) con el código (no FK) | — | Sí |
| `plantilla_preinscripcion`, `preinscripcion` | V3, V23/V26/V28 | `disciplina_id` | FK `V23:532`, `V23:586`; `uk_plantilla_organizacion_disciplina_version` (`V28:399`) | Sí |
| `tarifa` | V24 (`M/V24:52-66`) | `disciplina_id` NULL | `uk_tarifa_organizacion_codigo`; `fk_tarifa_disciplina` (`V24:65`) | Sí |
| `producto` | V1; V24 | `disciplina_id` NULL, `grado_id` NULL | `fk_producto_disciplina` (`V24:219`), `fk_producto_grado` (`V24:233`) | Sí |
| `categoria` | V1; V28 | `disciplina_id` | `fk_categoria_disciplina` (`V28:280`) | Sí |
| `organizacion` | V19, V28 | `comportamiento_legado_taemoi` (TRUE en la org. 1, `V28:240`) | — | Global |

- **Versión de Flyway más alta: V32_15** (`V32_15__aceptacion_clase_prueba.sql`). La última que toca disciplinas es V32_13 (Acondicionamiento).
- **Nada es global hoy**: disciplina, sistema de grados y grado tienen `organizacion_id` y Hibernate los filtra con
  `@TenantId` (`J/entities/EntidadOrganizacion.java`; `Disciplina`, `Grado` y `SistemaGrados` la heredan). Lo único
  parecido a un catálogo común es la **escuela plantilla**: `app.plataforma.plantilla-organizacion-id` (por defecto 1,
  `J/plataforma/AltaEscuelaService.java:102`). El alta de escuela copia de Moiskimdo las disciplinas elegidas con su
  sistema de grados, grados, categorías, tarifas (desactivadas) y productos (`J/plataforma/CopiaCatalogo.java:26-31`,
  `PlantillaCatalogo.java:17-32`; decisión 392).
- **Tipo de grupo**: `grupo.tipo` y `turno.tipo` son texto libre (`J/entities/Grupo.java:39`, `Turno.java:37`). El
  deporte se deduce del texto en `GrupoServiceImpl.java:349-368` y `406-414`, y en el frontend en
  `F/componentes/vistas/area-moiskimdo/logica/proxima-clase.ts:39-45`. P-6 ya decidió (ronda 4, `fase3-e8b-ronda4.md:316`)
  que el tipo de grupo del turno salga del catálogo de disciplinas de la escuela (pieza 8b-3m, sin hacer).

### Entidades y API

- `Disciplina` (`J/entities/Disciplina.java:20-71`): codigo, nombre, sistemaGrados, permiteCompeticion,
  requiereLicencia, edadAdulto, orden, activa, rallasActivas, productoLicencia, productoCompetidor.
- `Grado` (`J/entities/Grado.java:26-96`): el JSON sigue siendo `{id, tipoGrado}`, y `tipoGrado` es el código.
- Repositorios filtrados por escuela: `DisciplinaRepository` (findByCodigo, findByActivaTrue…), `GradoRepository`
  (findBySistemaGradosIdAndCodigo…), `SistemaGradosRepository`.
- Lecturas: `GET /api/catalogo` y `/api/catalogo/publico` (`J/controllers/CatalogoController.java:29-54`), y
  `GET /api/grados` y `/api/grados/disponibles/{fecha}` (`GradoController.java:22-56`).
- La única escritura de la escuela es el interruptor de rallas por disciplina, `PUT /api/admin/configuracion/rallas`
  con `ROLE_ADMIN` (`ConfiguracionRallasController.java:24-47`).
- Disciplinas de la plantilla en plataforma: `GET /api/plataforma/plantilla/disciplinas` (`PlataformaController.java:105`).

## 2. Quién referencia disciplina y grados

Recuento en `origin/develop`, por fichero:

| Grupo | Nº | Ficheros más relevantes |
|---|---|---|
| API · entidades | 13 | AlumnoDeporte, Categoria, Convocatoria, Disciplina, Grado, Grupo, PlantillaPreinscripcion, Preinscripcion, Producto, ReglaRallas, SistemaGrados, Tarifa, AplicaGrado |
| API · repositorios | 4 | Disciplina-, Grado-, SistemaGrados-, AlumnoDeporteRepository |
| API · servicios | 27 | ProgresionGradosServiceImpl (33 referencias), AlumnoServiceImpl (30), PDFServiceImpl (57), ProductosCatalogoServiceImpl (24), AlumnoDeporteServiceImpl (23), CatalogoServiceImpl (21), ProfesorService (17), CatalogoDisciplinasServiceImpl, RallasService, MaterialExamen*, AptoExamenPorTiempoService, FiltroCumpleTiempo, Tesoreria, Preinscripcion… |
| API · controladores | 5 | Catalogo, Grado, ConfiguracionRallas, Alumno, Convocatoria, PDF |
| API · DTO | 5 (+9 en response) | CatalogoDTO, CatalogoPublicoDTO, AlumnoDTO, AlumnoDeporteDTO, AlumnoDeporteCreacionDTO, ProfesorDTOs, RallasDTOs… |
| API · plataforma e importador | 5 | AltaEscuelaService, CopiaCatalogo (29), PlantillaCatalogo, PlantillaCatalogoLector, ImportacionAlumnosService |
| API · web pública | 2 | ContenidoWebService, WebPublicaService (+ WebPublicaConsultas) |
| API · config y utilidades | 3 | InicializadorDatos (siembra grados si no hay: `:118`, `:198`, `:324`), ColoresGrado, FechaUtils |
| **Total API main** | **64** | |
| Tests Java | 121 | 97 de integración; paridad: `CatalogoParidadIntegrationTest`, `TarifasProductosParidadIntegrationTest`; otras escuelas: `OtraEscuelaCatalogoPropioIntegrationTest`, `OtraEscuelaTarifasProductosIntegrationTest`; alta: `AltaEscuela{,Carreras,Deshecha}IntegrationTest`, `PlantillaCatalogoTest`; `ImportacionAlumnosIntegrationTest`; `ContratoJsonCatalogoTest`; `CatalogoTaemoiEnMemoria` |
| JSON dorados | 11 | `dorado/r2/`: admin_alumno_con_usuario, admin_alumno_entidad, alumno_completo, alumno_deportes, alumno_ficha, alumnos_pagina, alumnos_pagina_inactivos, alumnos_sin_paginar, grupo_ficha, grupo_turnos, turno_ficha |
| Seguridad | 1 | `matriz-permisos.txt`: `/api/catalogo` (`:210-213`), `/api/grados` (`:279-282`), `/api/plataforma/**` (`:401-407`, perfil SOLO_PLATAFORMA en `:9`) |
| Frontend (no spec, .ts/.html) | ~217 | panel nuevo 83; escaparate de Moiskimdo (web pública) 38; área de familias 27; web por plantilla 18; interfaces 12; features/catalogo 11; servicios 8; vista-principal-user 6; panel viejo y plataforma ~10 |
| Frontend specs | ~140 | |

### Códigos fijos que un deporte nuevo (FREESTYLE) no cubre

No rompen la migración, pero un deporte nuevo no aparecería en estos sitios:

- API: `GrupoServiceImpl.java:349-368, 406-414` (lista fija de 5 tipos); `GradoService.java:10`
  (`DISCIPLINA_POR_DEFECTO = "TAEKWONDO"`); `MaterialExamenGestionService.java:192`; `ProductosCatalogoServiceImpl.java:394`;
  `PDFServiceImpl.java:3377-3383`; `TesoreriaServiceImpl.java:1440-1443`; `CatalogoLegadoTaemoi.java:45-48` (solo la org. 1).
- Frontend: `proxima-clase.ts:12` (tipo `CodigoDeporteArea` con 4 códigos) y `:39-45`; `mis-grupos.component.ts:57`;
  `material-examen.component.ts:102`; `material-examen-vista.ts:132`; `material-bloque.component.ts:163`;
  `escuela/configuracion/configuracion.component.ts:223`; `features/catalogo/legado-taemoi.ts:44-155` (solo legado).
- El resto del frontend ya lee el catálogo (36 ficheros usan `CatalogoService`).

### Seguridad

- «Propietario de la plataforma» = `ROLE_ADMIN_PLATAFORMA`. Sale de `usuario.es_admin_plataforma`, puesto por SQL
  (`J/plataforma/AutoridadPlataforma.java:3-13`). No es un rol de membresía. Lo exigen `@PreAuthorize` en
  `PlataformaController.java:46` y la regla `/api/plataforma/**`.
- Frontend: `plataformaGuard`, y en el menú, `condicion: 'plataforma'`, grupo «Plataforma» (`F/panel-nuevo/navegacion/menu-panel.ts:170-195`).
- Propietario de la escuela = `ROLE_ADMIN` (lo usa Configuración de rallas).

## 3. Datos esperables en producción (según las migraciones)

Moiskimdo (org. 1):

- **5 disciplinas**: TAEKWONDO (orden 1, sistema Taekwondo, competición y licencia, adulto a los 14), KICKBOXING (2,
  sistema Kickboxing, competición y licencia, adulto a los 15), PILATES (3, sin grados), DEFENSA_PERSONAL_FEMENINA (4,
  sin grados, «Defensa Personal Femenina» desde V30) y ACONDICIONAMIENTO (5, «Acondicionamiento físico», V32_13).
- **2 sistemas de grados** (`plantilla_origen` TAEKWONDO / KICKBOXING).
- **38 grados**: los 19 de taekwondo conservan los id de la base heredada; los 19 de kickboxing son una copia, con
  ROJO→«MARRÓN» (#8B4513), AZUL_ROJO→«AZUL-MARRÓN», PUM→«MARRÓN-NEGRO nº PUM», con `aplica_a = NINGUNO` en los
  intermedios y los PUM, y sin bloque de temario en los PUM (V31_20).
- `rallas_activas` puede estar encendido en alguna, porque lo cambia el propietario desde Configuración.

Otras organizaciones: ninguna migración crea otra organización. Si existen en producción, las creó el alta de escuela
(F4-2), con copia de disciplinas y grados de la org. 1 (mismos códigos y forma). El roadmap da el alta de Sierra Sur
como «pendiente» (`roadmap.md:51`). **Hay que confirmarlo con el precheck**: no se ha consultado producción.

## 4. Modelo destino propuesto

**Recomendado: catálogo de plataforma como molde + copia vinculada en cada escuela.** Es la generalización de lo que ya
hace el alta (escuela plantilla → copia), con un molde propio en lugar de Moiskimdo.

- **Plataforma (tablas nuevas, sin `organizacion_id` ni `@TenantId`)**:
  - `deporte`: id, `codigo` UNIQUE global, nombre, permite_competicion, requiere_licencia, edad_adulto, orden, activo.
  - `deporte_grado`: id, `deporte_id`, codigo, nombre, orden, color_1/2, aplica_a, requiere_examen,
    meses_minimos_menor/adulto (valor por defecto), bloque_temario (por defecto); UNIQUE (deporte_id, codigo).
  - Opcional: un sistema de grados por deporte, sin tabla intermedia.
- **Escuela (lo que hay hoy, más el vínculo)**:
  - `disciplina` = «deporte que imparte la escuela»: + `deporte_id` (FK a `deporte`), y su `activa` es el
    interruptor «lo imparte».
  - Conserva su copia de codigo, nombre visible, edad adulta, orden, rallas, productos de licencia y competidor.
  - `sistema_grados` y `grado` siguen por escuela: + `grado.deporte_grado_id` (vínculo de origen). Así se quedan en la
    escuela los meses, el temario, los productos de examen y recompensa y el apto.
  - Tarifas, productos, categorías, grupos y plantillas de preinscripción: siguen por escuela.
- **Por qué**:
  - Ningún id cambia y los 64 ficheros de la API que resuelven por `codigo` dentro de la escuela no cambian.
  - Moiskimdo no nota nada: solo gana dos columnas que no lee.
  - La alternativa (grados compartidos, `alumno_deporte.grado_id` apuntando a un grado global) obliga a sacar de
    `grado` los productos, meses y temario, quitar `@TenantId` de `Grado`, y tocar progresión, apto, PDF, productos,
    material y los 11 dorados.
- Choca en parte con la decisión 1 de `modelo-datos.md` («toda tabla de negocio lleva `organizacion_id`»). Son tablas
  globales, como `usuario` y `organizacion`.

### Dudas para el propietario (recomendada primero)

1. **Modelo.** (a) Copia vinculada al activar. Pro: cero riesgo para Moiskimdo y sin tocar la lógica de grados.
   Contra: si la plataforma cambia los grados, la escuela no se entera sola. (b) Grados compartidos en vivo. Pro: una
   sola verdad. Contra: rehacer progresión, apto, productos y PDF sobre datos reales.
2. **Cambios posteriores en los grados de un deporte.** (a) No se propagan; más adelante, una acción «aplicar a las
   escuelas» que solo añade grados nuevos. Pro: nadie ve cambiar su cinturón. Contra: hay que lanzarla. (b) Propagar
   al momento. Pro: automático. Contra: puede cambiar nombres o colores a alumnos reales sin aviso.
3. **Qué puede cambiar cada escuela.** (a) Su nombre visible, la edad adulta, los meses mínimos, el temario, las
   rallas y los productos; la lista de grados, su orden y sus colores, solo la plataforma. Pro: mantiene lo que
   Moiskimdo ya tiene. Contra: dos sitios con datos parecidos. (b) Nada, todo de la plataforma. Pro: simple. Contra:
   Moiskimdo pierde lo suyo (p. ej. «Defensa Personal Femenina», los meses propios).
4. **Quién marca los deportes que imparte la escuela.** (a) El propietario de la escuela, en Configuración, y el
   superadmin en el alta. Pro: autonomía, que es lo decidido el 08/12. Contra: una pantalla de escuela más. (b) Solo
   el superadmin. Pro: control. Contra: cada cambio pasa por la plataforma.
5. **Dejar de impartir un deporte con alumnos o grupos activos.** (a) Bloquear con un aviso que dice cuántos hay.
   Pro: nada queda huérfano. Contra: primero hay que darlos de baja. (b) Permitir (`activa = false` lo oculta). Pro:
   rápido. Contra: inscripciones invisibles.
6. **Grados de kickboxing y freestyle, y tarifas al activar.**
   - Kickboxing: (a) sembrarlo tal como está en Moiskimdo (19 grados, con los NINGUNO). Pro: cero riesgo. Contra: las
     escuelas nuevas heredan la «copia de taekwondo». (b) Un kickboxing limpio. Pro: correcto. Contra: Moiskimdo queda
     distinto del molde.
   - Freestyle: ¿tiene grados? Sin grados, el importador lo rechaza hoy (`ImportacionAlumnosService.java:280-281`).
   - Tarifas y productos: (a) se siguen copiando de la plantilla como en la decisión 392. Pro: no cambia nada. Contra:
     los productos de examen llegan con los precios de Moiskimdo. (b) La escuela pone los suyos. Pro: limpio. Contra:
     sin productos de examen no hay cobro de examen hasta crearlos.

## 5. Migración en tres pasos

Versiones sugeridas (V32_15 es la más alta; antes del PR hay que comprobar que nadie ha cogido estos números).

### Paso 1 · Ampliar: `V32_16__catalogo_deportes_plataforma.sql`

Despliegue con `desplegar_migrar`. Solo amplía y es repetible (guardas en `information_schema` y `NOT EXISTS`, patrón V23/V32_8).

1. `CREATE TABLE deporte` y `deporte_grado` (InnoDB, utf8mb4).
2. Siembra desde la org. 1: un `deporte` por cada `disciplina` de la org. 1 (mismo codigo, nombre, flags, edad y
   orden: 5 filas) y un `deporte_grado` por cada grado de su sistema (19 + 19). Códigos comparados en binario
   (`CAST(CONVERT(x USING utf8mb4) AS BINARY)`, patrón V31_19).
3. `ALTER TABLE disciplina ADD deporte_id BIGINT NULL` + índice + FK (con `foreign_key_checks = 0` tras rellenar, como V23).
4. `ALTER TABLE grado ADD deporte_grado_id BIGINT NULL` + índice + FK.
5. Relleno en TODAS las organizaciones: `disciplina.deporte_id` por código; `grado.deporte_grado_id` por (deporte de la
   disciplina que usa su sistema, código).
6. Si otra escuela tiene una disciplina con un código que no está en el molde, se crea su `deporte` a partir de ella
   (o se para con un error con nombre, como V26; a decidir).

Qué no hace: no cambia ningún id, columna existente, alumno, grupo, convocatoria, apto, cobro, tarifa ni producto. La
imagen anterior arranca igual (`ddl-auto=validate` solo mira lo mapeado). Vuelta atrás: volver a la imagen anterior,
sin tocar la base.

### Paso 2 · Cambiar el código (sin migración, o `V32_17` de resincronización)

- Entidades `Deporte` y `DeporteGrado` sin `@TenantId`.
- API de plataforma `/api/plataforma/deportes` (CRUD de deportes y grados, `ROLE_ADMIN_PLATAFORMA`).
- `AltaEscuelaService`/`PlantillaCatalogo`: la lista y la copia de grados salen de `deporte` (y se fija
  `deporte_id`); tarifas y productos según la duda 6.
- Escritura de escuela `/api/admin/configuracion/deportes` (`ROLE_ADMIN`): activar copia deporte y grados si no
  existe la disciplina, o la reactiva; desactivar según la duda 5.
- Todo escritor de `disciplina` y `grado` fija los vínculos.
- Importador multidisciplina (punto 7).
- `V32_17` repite el relleno del paso 1, por si entre despliegues se dio de alta una escuela con el código anterior
  (patrón V26).
- Si no se tocan las respuestas de `/api/catalogo`, los dorados y la paridad no cambian. Hay que pasar el
  `verify` completo.

### Paso 3 · Contraer: `V32_19` (antes `V32_18`; V32_18 es la de `tarifa.importe` sin precio, d593), en un despliegue posterior y con el precheck limpio

- `disciplina.deporte_id` NOT NULL.
- `UNIQUE (organizacion_id, deporte_id)`.
- Comprobación previa que para con un error con nombre si alguna disciplina no tiene deporte o su código no coincide
  (patrón V28).
- Se retira `app.plataforma.plantilla-organizacion-id` del código.
- No se borra `disciplina.codigo`/`nombre`: los usa toda la API.
- Vuelta atrás: restaurar la copia de seguridad.

### Postcheck (después de V32_16; con `--default-character-set=utf8mb4` y `-t`)

```sql
-- 0. Precheck (antes): foto para comparar
SELECT o.id, COUNT(DISTINCT d.id) disciplinas, COUNT(DISTINCT s.id) sistemas, COUNT(DISTINCT g.id) grados
  FROM organizacion o LEFT JOIN disciplina d ON d.organizacion_id=o.id
  LEFT JOIN sistema_grados s ON s.organizacion_id=o.id LEFT JOIN grado g ON g.organizacion_id=o.id GROUP BY o.id;
SELECT 'alumno_deporte', COUNT(*), SUM(disciplina_id), SUM(COALESCE(grado_id,0)) FROM alumno_deporte
UNION ALL SELECT 'grupo', COUNT(*), SUM(disciplina_id), 0 FROM grupo
UNION ALL SELECT 'convocatoria', COUNT(*), SUM(disciplina_id), 0 FROM convocatoria
UNION ALL SELECT 'producto', COUNT(*), SUM(COALESCE(disciplina_id,0)), SUM(COALESCE(grado_id,0)) FROM producto
UNION ALL SELECT 'tarifa', COUNT(*), SUM(COALESCE(disciplina_id,0)), 0 FROM tarifa
UNION ALL SELECT 'disciplina', COUNT(*), MAX(id), 0 FROM disciplina
UNION ALL SELECT 'grado', COUNT(*), MAX(id), 0 FROM grado;
-- 1. Catálogo de plataforma: 5 deportes; 38 grados (19 TAEKWONDO, 19 KICKBOXING)
SELECT p.codigo, p.nombre, COUNT(dg.id) grados FROM deporte p LEFT JOIN deporte_grado dg ON dg.deporte_id=p.id GROUP BY p.id ORDER BY p.orden;
-- 2. Disciplinas sin deporte (0) y con código distinto (0)
SELECT COUNT(*) FROM disciplina WHERE deporte_id IS NULL;
SELECT COUNT(*) FROM disciplina d JOIN deporte p ON p.id=d.deporte_id
 WHERE CAST(CONVERT(d.codigo USING utf8mb4) AS BINARY) <> CAST(CONVERT(p.codigo USING utf8mb4) AS BINARY);
-- 3. Grados de un sistema en uso sin vínculo (0)
SELECT COUNT(*) FROM grado g JOIN disciplina d ON d.sistema_grados_id=g.sistema_grados_id WHERE g.deporte_grado_id IS NULL;
-- 4. Repetir la consulta del paso 0: las cifras deben ser IDÉNTICAS.
```

### Entregas y PR, en orden

1. Boceto de las dos pantallas y respuestas a las dudas (aprobación del propietario).
2. **PR-A** ampliar (V32_16 + entidades + tests de migración `@Tag("migracion")`) → `desplegar_migrar` + postcheck.
3. **PR-B** API de plataforma y de escuela + alta desde `deporte` (+ V32_17) → `desplegar_migrar`.
4. **PR-C** pantallas del panel nuevo (lazy, con impeccable y el boceto aprobado), sin migración.
5. **PR-D** importador multidisciplina (antes de importar Sierra Sur).
6. **PR-E** contraer (V32_19), en un despliegue posterior, con precheck.

PR-B y PR-C pueden ir juntas si el diff es pequeño.

## 6. Pantallas (contenido, sin diseño)

- **Plataforma › Deportes** (nueva). Ruta hermana de `/plataformaNuevaEscuela` (p. ej. `/plataformaDeportes`),
  `plataformaGuard` + `estilosPanelGuard`, menú del grupo «Plataforma» con `condicion: 'plataforma'`.
  - Lista: nombre, código, con o sin grados, nº de escuelas que lo imparten, activo.
  - Alta y edición: nombre, código (fijo una vez creado), competición, licencia, edad adulta, orden, activo.
  - Grados del deporte: lista ordenada (código, nombre, colores 1 y 2, a quién aplica, requiere examen, meses por
    defecto para menor y adulto); añadir, reordenar y desactivar (no borrar si alguna escuela lo usa).
- **Escuela › Deportes que imparte** (nueva). En el panel nuevo, sección Escuela, junto a Configuración
  (`/configuracion-sistema`, hoy `adminOnly` y `ROLE_ADMIN`).
  - Contenido: los deportes activos de la plataforma, con el interruptor «Lo imparte», el nombre visible de la escuela
    y el nº de alumnos y grupos.
  - Al desactivar, aviso o bloqueo (duda 5).
  - Puede absorber el interruptor de rallas que hoy está en Configuración.
- **Ajustes en lo que ya existe**:
  - «Nueva escuela» (`plataformaNuevaEscuela`): la lista sale del catálogo de la plataforma.
  - «Importar alumnos»: la disciplina va por fila (punto 7).
  - 8b-3m P-6: el tipo de grupo sale de las disciplinas activas de la escuela.

## 7. Impacto en el importador

Hoy:

- Una carga = una disciplina. Se puede pasar el parámetro `disciplina`; sin él, se usa la única activa de la escuela
  y, si hay varias, da 400 (`ImportacionAlumnosService.java:261-283`). **El frontend no lo envía**
  (`servicios/plataforma/importacion-alumnos.service.ts:40`): con taekwondo, kickboxing y freestyle activos, el ensayo
  de Sierra Sur falla.
- Exige que la disciplina tenga sistema de grados (`:280-281`).
- Cada fila crea un alumno con una sola inscripción (`escribir`, `deportesInicial = List.of(deporte)`).
- No duplica por licencia de esa disciplina (`ValidacionFilas.java:101-102`), y el DNI repetido en la escuela es un
  error (`:119-120`). Una segunda carga de kickboxing para un alumno de taekwondo da error por el DNI o, si es un
  menor sin DNI, **duplica el alumno**.
- `numero_federacion` y `grado` son obligatorios (`ColumnasHoja.java:47`): un alumno solo de kickboxing o freestyle,
  sin licencia federativa, no entra.
- La conversión de grados es la de la federación de taekwondo (d558.3, `ConversionGrados`).
- El grupo es una sola celda y no se comprueba que sea de la disciplina (`ValidacionFilas.java:287-302`).

Propuesta (PR-D):

- Columna nueva `disciplina` (vacía = la única activa, como hoy).
- Una fila por alumno y disciplina; las filas de la misma persona (mismo número de federación, o DNI, o nombre +
  nacimiento) se agrupan en un alumno con varias `AlumnoDeporte`, cada una con su grado, licencia, tarifa y grupo.
- El grupo se valida contra la disciplina de su fila.
- Licencia y grado obligatorios solo si la disciplina tiene grados o requiere licencia.
- Todo o nada, como hoy.
- Ajustes en la hoja con errores, en el informe y en el boceto `fase4-importacion/boceto-importar-alumnos.html`.

## Fuentes de decisiones previas

- `docs/multi-escuela/roadmap.md:30` (punto 4, 08/12) y `continuacion-2026-12-08.md` / `-09.md` (Casariche con
  freestyle y kickboxing).
- `modelo-datos.md` decisiones 1, 3, 4, 11 y tabla de catálogo (`:139-168`).
- `fase4-importacion-plan.md` §2 (copia de plantilla) y §3 (d556, d558.1-6).
- Decisión 392 (copia del catálogo en el alta, `PlantillaCatalogo.java:17`).
- P-6 / decisión 285 (`fase3-e8b-ronda4.md:316`, `fase3-e8b-plan.md:2448`).
- V30 (decisiones D2-D5 del 14/10, `catalogo-frontend.md` §5).
