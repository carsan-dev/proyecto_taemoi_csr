# Celebraciones del área de familias: cumpleaños y subidas de cinturón

Plan sobre `develop` en `c9f925b6` (Flyway 32.21), 14/12/2026. Dos PR: esta (API, con migración V32_22) y la de la pantalla.

## Decisiones del propietario

- **Cumpleaños:** se celebra todo el día. El cartel grande sale solo la primera vez que entra cada cuenta.
- **Cinturón:** se celebra toda subida de grado, venga de cerrar una convocatoria, de pagar el cargo del examen o de cambiar el grado a mano en la ficha. Nunca al bajar, al guardar el mismo grado, en altas o importaciones con grado, ni si antes no tenía grado.
- **Lo visto se guarda en el servidor y por cuenta:** la madre y la hija con su propia cuenta lo ven una vez cada una, en cualquier dispositivo.
- **No viajan la fecha de nacimiento ni la edad:** solo si hoy cumple años.
- **Hay carga inicial:** quien subió de grado desde el 30/11/2026 también lo ve. Sustituye a la primera idea, que era no cargar nada anterior al despliegue.
- **Las subidas dudosas no se cargan:** mejor que falte una celebración a que salga una falsa. El propietario puede confirmar las que quiera antes de fusionar.

## Contrato

Sirve para cualquier escuela. Por cuenta vinculada a la ficha (propia o como tutor) en la escuela activa; sin vínculo, 403, también la gestión. Un alumno de baja o anonimizado responde 403, como el resto de rutas de su ficha para la familia (al marcar, 409 si está anonimizado).

`GET /api/auth/user/alumnos/{alumnoId}/celebraciones` → 200

```json
{
  "cumpleanos": { "anio": 2026, "vista": false },
  "ascensos": [ { "id": 12, "deporte": "TAEKWONDO", "gradoAnterior": "NARANJA", "gradoNuevo": "VERDE" } ]
}
```

- `cumpleanos` es `null` si hoy no cumple años. `vista`: si esta cuenta ya vio el cartel de este año.
- `ascensos`: solo los que esta cuenta no ha visto, como mucho uno por deporte activo (el último) y del más antiguo al más nuevo. Lista vacía si no hay.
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

## Carga inicial (V32_22)

Ventana: fecha de grado entre el **30/11/2026**, fija en la migración, y el día en que se ejecuta. Una subida por inscripción activa.

La fecha sola no basta: también cambia al corregirla a mano y la trae puesta un alta. Por eso solo se carga lo que **confirma un cambio hecho por la aplicación**, de un grado inferior al actual:

| Prueba | Qué es |
|---|---|
| `RALLAS` | El registro de rayas puestas a cero, con el grado anterior y el nuevo |
| `CONVOCATORIA` | El cierre de una convocatoria en la que estaba inscrito |
| `CARGO` | Un pase de grado cobrado el mismo día de la fecha de grado |

- **Grado anterior:** el que consta. Si no, el único que lleva al actual según la progresión y su edad. Si hay más de uno, `NULL`.
- **Fuera siempre:** anonimizados, inscripciones inactivas, altas e importaciones y el primer grado de la progresión.
- **Fuera, pero listadas en el precheck:** correcciones hacia abajo, fechas corregidas y las **dudosas**.

**Qué es dudosa.** Toda la que no tiene una de esas tres pruebas. Las más comunes:

- **Cambio a mano sin rayas:** solo queda el envío del formulario, que manda el grado aunque solo se corrija la fecha. No se distingue de una corrección.
- **Pase cobrado de un producto sin grado asignado:** la aplicación lo concede por el nombre. Si es el nombre exacto de otro producto que sí lo tiene, se reconoce; si no, sale como `CARGO_SIN_GRADO`.

**Confirmar alguna.** El bloque lleva una lista cerrada de inscripciones confirmadas por el propietario, vacía por defecto. Se añaden sus `alumno_deporte_id` en la migración y en las tres copias del precheck **antes de fusionar**. Después de desplegar no se puede: la migración ya se ha ejecutado y Flyway rechaza que cambie su texto.

**Lo que no se carga ni se lista.** Una subida hecha dentro de la ventana pero con fecha de grado anterior al 30/11.

El detalle y cada motivo de exclusión están en la cabecera de la migración. `precheck-v32-22.sql` usa exactamente el mismo bloque de consulta, y un test lo comprueba.

## Despliegue

1. **Antes de fusionar:** pasar `precheck-v32-22.sql` en producción. Revisar las que se cargan y las dudosas; si alguna sí subió, añadirla a la lista de confirmadas.
2. **Con migración V32_22 → `desplegar_migrar`**, y después `comprobar`.
3. **Después:** pasar `postcheck-v32-22.sql`. `carga_inicial` debe coincidir con el `CARGAR` del precheck, salvo subidas hechas entre medias.

**Si la migración falla a mitad**, la versión nueva no arranca y Flyway deja V32_22 marcada como fallida. Las tablas pueden haberse creado ya: MySQL no deshace un `CREATE TABLE`. Se resuelve con `flyway repair`, que quita esa marca, y volviendo a migrar: las tablas llevan `IF NOT EXISTS` y la carga se salta lo que ya esté. No hay que borrar nada a mano.

Cómo lanzar ese `repair` en producción está **pendiente de definir** (`docs/operacion/procedimiento-produccion.md`, §5 C: en el servidor no hay CLI de Flyway). Hasta entonces, la salida es restaurar la copia que hace `desplegar_migrar` y volver a la versión anterior.

El código anterior ignora las tablas nuevas, así que volver atrás no necesita tocar la base.

## Las dos PR

1. **API** (esta): migración, escritura de las subidas, las dos rutas y las comprobaciones. No se ve nada en pantalla.
2. **Pantalla**: el cartel del cumpleaños y la celebración del cinturón, según los bocetos aprobados. Las subidas se acumulan desde el despliegue de la primera.

## Pruebas

- `CelebracionesV32_22MigracionIntegrationTest`: carga inicial caso a caso, precheck y postcheck.
- `AscensosDeGradoIntegrationTest`: los tres caminos, qué es subida, correcciones, borrados y cruces con cobros y anonimización.
- `CelebracionesApiIntegrationTest`: contrato, permisos, fechas, cuentas independientes y peticiones simultáneas.
