# Celebraciones del área de familias: cumpleaños y subidas de cinturón

Plan sobre `develop` en `c9f925b6` (Flyway 32.21), 14/12/2026. Dos PR: esta (API, con migración V32_22) y la de la pantalla.

## Decisiones del propietario

- **Cumpleaños:** se celebra todo el día. El cartel grande sale solo la primera vez que entra cada cuenta.
- **Cinturón:** se celebra toda subida de grado, venga de cerrar una convocatoria, de pagar el cargo del examen o de cambiar el grado a mano en la ficha. Nunca al bajar, al guardar el mismo grado, en altas o importaciones con grado, ni si antes no tenía grado.
- **Lo visto se guarda en el servidor y por cuenta:** la madre y la hija con su propia cuenta lo ven una vez cada una, en cualquier dispositivo.
- **No viajan la fecha de nacimiento ni la edad:** solo si hoy cumple años.
- **Hay carga inicial:** quien subió de grado desde el 30/11/2026 también lo ve. Sustituye a la primera idea, que era no cargar nada anterior al despliegue.
- **Las subidas dudosas no se cargan:** mejor que falte una celebración a que salga una falsa. El propietario puede confirmar las que quiera antes de la carga.

## Contrato

Sirve para cualquier escuela. Por cuenta vinculada a la ficha (propia o como tutor) en la escuela activa; sin vínculo, 403, también la gestión. Un alumno de baja o anonimizado responde 403, como el resto de rutas de su ficha para la familia (al marcar, 409 si está anonimizado).

`GET /api/auth/user/alumnos/{alumnoId}/celebraciones` → 200

```json
{
  "cumpleanos": { "anio": 2026, "vista": false },
  "ascensos": [ { "id": 12, "deporte": "TAEKWONDO", "gradoAnterior": "NARANJA", "gradoNuevo": "VERDE", "vista": false } ]
}
```

- `cumpleanos` es `null` si hoy no cumple años. `vista`: si esta cuenta ya vio el cartel de este año.
- `ascensos`: como mucho uno por deporte activo (el último hasta el grado actual) y del más antiguo al más nuevo. Lista vacía si no hay. Salen los que esta cuenta no ha visto, sin límite de antigüedad, y además los que ya vio durante 7 días para el botón «Ver otra vez» (decisión del propietario del 15/12/2026).
- `vista` (en cada subida): si esta cuenta ya la vio.
- **Ventana de «Ver otra vez»:** el día de la subida y los 6 siguientes, en días de Madrid con el reloj de la aplicación (subida el 8, sale hasta el 14 a las 23:59:59; el 15 ya no). Cuenta el día, no la hora, como el cumpleaños. Usa el `momento` de `ascenso_grado`, también en la carga inicial. Que la última de un deporte esté vista y dentro de la ventana no hace salir una anterior.
- `gradoAnterior` **puede ser `null`**: solo en la carga inicial, cuando no consta. La pantalla debe poder celebrar sin él. (También si se borra ese grado del catálogo.)

`POST /api/auth/user/alumnos/{alumnoId}/celebraciones/vistas` → 204, sin cuerpo

```json
{ "tipo": "CUMPLEANOS", "clave": 2026 }
{ "tipo": "CINTURON", "clave": 12 }
```

- Repetirla, también con dos dispositivos a la vez, da 204 y deja una sola fila.
- 400 si faltan datos, el tipo no existe, hoy no es su cumpleaños o el año no es el actual. 404 si la subida no es de ese alumno.
- Si la pantalla sigue abierta pasada la medianoche, marcar el cumpleaños dará 400: puede ignorarse.

**Sobre la ruta:** el resto de rutas de un alumno en el área cuelga de `/api/alumnos/{alumnoId}/…`. Esta va en `/api/auth/user/alumnos/…`, junto a la lista de alumnos de la cuenta, porque lo visto es de la cuenta.

## Reglas

| Caso | Qué pasa |
|---|---|
| Qué es una subida | El grado nuevo tiene `orden` mayor que el anterior dentro del mismo sistema de grados |
| Medios cinturones y paso de menor a adulto | Cuentan: decide el `orden`, no el grupo de edad |
| PUM → DAN en taekwondo | Cuenta: los DAN van después. DAN → PUM, no |
| Saltarse cinturones | Una sola subida, del que tenía al nuevo |
| Corrección a un grado intermedio (A→C y luego B) | La subida pasa a ser A→B, con el mismo id: quien ya la vio no la ve otra vez |
| Bajar a un grado intermedio pasados 30 días | No es corregir aquella subida: se queda como estaba |
| Cualquier otra bajada | No borra nada. Al leer solo vale la última subida hasta el grado **actual** |
| Dos subidas seguidas sin entrar | Solo se celebra la última |
| Repetir la misma subida a la vez | Se guarda una: se bloquea la inscripción y se lee su grado confirmado |
| El cambio de grado se deshace | La subida también: va en la misma transacción |
| Disciplina inactiva | No se celebra |
| 29 de febrero | El 28 en los años no bisiestos, con la misma regla que los permisos de sesión |
| Día | El de Madrid, con el reloj de la aplicación |

Único punto de escritura: `AlumnoDeporteServiceImpl#actualizarGradoPorCodigo`, por donde pasan los tres caminos. Las altas, las preinscripciones y la importación ponen el grado por otro lado.

## Datos y borrados

- `ascenso_grado` apunta a la inscripción (`alumno_deporte`), no al alumno. Cae al quitar el deporte o eliminar al alumno.
- `celebracion_vista` es única por cuenta, alumno, tipo y clave. Cae con la cuenta, el alumno o la subida.
- Al **anonimizar** se borran las dos: las inscripciones del alumno se conservan, así que no caerían solas. Una subida que llegue a la vez no vuelve a dejar rastro.

**Bloqueos.** Se respeta el orden común y las tablas nuevas van al final: cargos → inscripciones → cobros → disciplinas → alumno → subida → vista. Cambiar el grado bloquea ahora la inscripción antes de escribirla. Marcar como visto bloquea primero al alumno y luego la subida.

## Carga inicial

**No va en la migración.** V32_22 solo crea las dos tablas. La carga reconstruye subidas a partir de registros antiguos, con casos raros difíciles de prever, y un fallo dentro de Flyway dejaría la API parada sin forma de repararlo en el servidor (no hay CLI de Flyway). Fuera, si falla no queda nada a medias y la aplicación sigue. Además, el propietario decide las dudosas con la lista delante.

Dos ficheros con las mismas reglas, palabra por palabra (lo comprueba un test):

- `carga-ascensos-lista.sql`: solo lectura. **A)** confirmadas, **B)** dudosas con su motivo y **C)** totales y exclusiones. Cada apartado lleva su título, y A y B dicen cuántas filas tienen, también si son 0.
- `carga-ascensos.sql`: escribe las confirmadas, más las de la lista `confirmada` y menos las de la lista `descartada`. Todo en una transacción. Se puede repetir.

**Ventana.** Una subida por inscripción activa, si se cumple una de estas dos:

- Su fecha de grado es del **30/11/2026** o posterior.
- Desde ese día hay un registro que la deja en su grado actual: las rayas puestas a cero al cambiar el grado, o el envío del grado desde la ficha. Hace falta porque el diálogo «Actualizar grado» guardaba el grado nuevo con la fecha del anterior.

**Confirmadas.** Solo las que prueba **un cambio hecho por la aplicación**, de un grado inferior al actual:

| Prueba | Qué es |
|---|---|
| `RALLAS` | El registro de rayas puestas a cero, con el grado anterior y el nuevo |
| `CONVOCATORIA` | El primer cierre de una convocatoria en la que estaba inscrito |
| `CARGO` | Un pase de grado asignado desde el 20/10/2026 y cobrado el mismo día de la fecha de grado |

- **Grado anterior:** el que consta. Si no, el único que lleva al actual según la progresión y su edad. Si hay más de uno, `NULL`.
- **Momento:** el del registro que la prueba. Si no hay, la fecha de grado.

**Dudosas.** No se cargan si el propietario no las confirma. Todos los motivos están en la cabecera de la lista. Los más comunes:

- **`FICHA_FECHA_ANTIGUA` y `SOLO_FICHA`:** cambio a mano sin rayas. Solo queda el envío de la ficha, que manda el grado aunque solo se corrija la fecha.
- **`CARGO_ANTIGUO`:** pagó un pase asignado antes del 20/10/2026. Los cobros se guardan desde el 19/10/2026 (V31_5). Uno anterior que se deshace y se vuelve a cobrar parece nuevo, y pone la fecha de grado de hoy sin cambiar el grado. También puede ser una deuda de un grado que ya tenía.
- **`CARGO_SIN_GRADO`:** pagó un producto que parece un pase y no dice qué grado concede.
- **`FECHA_CORREGIDA` y `NO_SUBE`:** casi seguro no son subidas. Salen al final.

**Excluidas siempre,** también si se confirman: anonimizados, inactivas, altas e importaciones sin cambios posteriores, el primer grado, las que ya tienen una subida guardada y, con fecha de grado antigua, las que consta que ya tenían el grado enviado (`MISMO_GRADO`).

## Despliegue

1. **Con migración V32_22 → `desplegar_migrar`**, y después `comprobar`.
2. **Postcheck:** `postcheck-v32-22.sql`. Comprueba las tablas y sus claves; `cargadas` debe ser 0.
3. **Lista:** `carga-ascensos-lista.sql`. Solo lectura.
4. **El propietario revisa:** qué dudosas (B) sí subieron y qué confirmadas (A) no. El id que vale es el de la primera columna, `alumno_deporte_id`.
5. **Carga:** `carga-ascensos.sql` con esos ids. Al final dice qué ha insertado, qué ha pasado con cada id de las listas y los totales.

Los pasos 2 y 3 se pasan con el mismo comando, cambiando el fichero, desde `/opt/taemoi`:

```bash
docker exec -i taemoi-mysql-prod sh -c 'mysql -t -h 127.0.0.1 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE' < docs/multi-escuela/carga-ascensos-lista.sql
```

El paso 5, sin ids, es ese comando con `carga-ascensos.sql`. Con ids, las listas se rellenan al vuelo, sin cambiar el fichero del servidor (aquí, 12 y 15 confirmadas y 18 descartada):

```bash
sed -e "s/^SET @confirmada = .*/SET @confirmada = '[12, 15]';/" -e "s/^SET @descartada = .*/SET @descartada = '[18]';/" docs/multi-escuela/carga-ascensos.sql | docker exec -i taemoi-mysql-prod sh -c 'mysql -t -h 127.0.0.1 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE'
```

**Las subidas nuevas no esperan a la carga:** la aplicación las guarda desde el despliegue. La carga no toca las inscripciones que ya tienen una.

**Si la carga falla,** no queda nada: el cliente para en el primer error y la transacción se deshace. Se corrige y se vuelve a pasar.

### Deshacer una carga errónea

Las filas de la carga llevan `carga_inicial = TRUE`; las de la aplicación, no. Lo que las familias hayan marcado como visto de esas subidas cae con ellas.

Los dos comandos se pegan enteros, desde cualquier carpeta del servidor. `borradas` dice cuántas subidas ha quitado.

Unas pocas, por su `alumno_deporte_id` (cambia 12 y 15 por los tuyos):

```bash
echo "DELETE FROM ascenso_grado WHERE carga_inicial = TRUE AND alumno_deporte_id IN (12, 15); SELECT ROW_COUNT() AS borradas;" | docker exec -i taemoi-mysql-prod sh -c 'mysql -t -h 127.0.0.1 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE'
```

Todas:

```bash
echo "DELETE FROM ascenso_grado WHERE carga_inicial = TRUE; SELECT ROW_COUNT() AS borradas;" | docker exec -i taemoi-mysql-prod sh -c 'mysql -t -h 127.0.0.1 -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE'
```

Si después se repite la carga, las borradas van en `descartada`; si no, vuelven a entrar.

**Volver a la versión anterior** no necesita tocar la base: el código anterior ignora las tablas nuevas.

## Las dos PR

1. **API** (esta): migración, escritura de las subidas, las dos rutas y las comprobaciones. No se ve nada en pantalla.
2. **Pantalla**: el cartel del cumpleaños y la celebración del cinturón, según los bocetos aprobados. Las subidas se acumulan desde el despliegue de la primera.

## Pruebas

- `CelebracionesV32_22MigracionIntegrationTest`: solo la estructura, y el postcheck.
- `CargaAscensosIntegrationTest`: la lista y la carga caso a caso, con el cliente `mysql` del servidor. Listas, repetición, errores, cruce con la aplicación y deshacer.
- `AscensosDeGradoIntegrationTest`: los tres caminos, qué es subida, correcciones, borrados y cruces con cobros y anonimización.
- `CelebracionesApiIntegrationTest`: contrato, permisos, fechas, cuentas independientes y peticiones simultáneas.
