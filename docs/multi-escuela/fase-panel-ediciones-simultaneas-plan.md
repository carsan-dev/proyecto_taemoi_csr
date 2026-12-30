# Panel en tiempo real, pieza 1: ediciones simultáneas sin pisarse

Plan sobre `develop` en `54560b0a` (Flyway 32.21), 13/12/2026. Solo lectura de código: no se ejecutó ningún test.

## Resumen

1. El problema grave no son dos clics en el mismo segundo. Son las **pantallas abiertas hace rato**, que al guardar reenvían datos viejos que la persona no tocó.
2. **Dinero:** en Convocatorias, cambiar la cuantía desde una pantalla vieja puede **anular el cobro** que otra persona acaba de registrar, con aviso de éxito.
3. **Ficha:** cambiar solo la foto, o un solo campo, devuelve teléfono, email, dirección, fecha de baja y permiso de imagen a lo que había al abrirla.
4. **Salud:** si dos personas editan cosas distintas, lo de la primera se borra sin aviso (por ejemplo, una alergia).
5. Caja, cobros, cargos, entregas, solicitudes, preinscripciones, pasar lista, rallas, miembros y contenido web ya están bien protegidos.
6. **Propuesta:** la pantalla envía, junto a lo nuevo, **lo que había leído**. La API aplica solo lo que cambió y responde 409 solo si ese mismo dato lo cambió otro.
7. **Sin migración.** `@Version` no arregla por sí solo los formularios viejos y daría conflictos falsos (reto diario, cobros, turnos).
8. Siete piezas pequeñas. Las cuatro primeras evitan las pérdidas graves y no necesitan boceto; el aviso de conflicto, sí.
9. Pendientes antiguos: 412, 413 y 357 **siguen abiertos**. El test intermitente tiene causa probable clara.
10. Hay cinco decisiones del propietario (§6). La 4 bloquea parte de la pieza 1; la 1 y la 2, la pieza 5; la 3, la pieza 6.

Convenciones: J = `src-api/src/main/java/com/taemoi/project`, F = `src-frontend/src/app`. «Comprobado» quiere decir leído en el código.

## 1. Qué hay hoy

| Mecanismo | Dónde | Nota |
|---|---|---|
| `@Version` | `Cobro:85`, `EntregaCaja:68`, `MovimientoCaja:73`, `Solicitud:118` | La versión no viaja al navegador: protege la transacción, no la pantalla. |
| Versión en el formulario | `J/web/ContenidoWebService.java:168-190` | Único precedente. 409 sin decir quién. En pantalla, «Recargar la página» pierde lo escrito (`F/panel-nuevo/web/contenido/web-contenido-guardar.ts:243-259`). |
| `@DynamicUpdate` (guardar solo las columnas que cambian) | `AlumnoDeporte:43`, `Preinscripcion` | El resto de entidades reescribe **todas** sus columnas. |
| Bloqueo de fila y relectura | `AlumnoBloqueoRepositoryImpl:22-27`, `CobroService:144-154`, y grupos, turnos, sedes, festivos, membresías, cuentas | Bien hecho donde se usa. La ficha del alumno **no** lo usa al editar. |
| 409 por concurrencia | `J/exceptions/GlobalExceptionHandler.java:126-139` | Solo `{mensaje}`, sin código. |
| 409 en el panel | `F/core/interceptors/error.interceptor.ts:114-129` | Aviso general con el texto del servidor, salvo que la pantalla lo trate. `pasar-lista.component.ts:27-32` lo reconoce **comparando el texto**. |

Dos hechos condicionan el diseño:

- La sesión de base de datos dura toda la petición (*open-in-view*, valor por defecto: no hay propiedad que lo cambie). Una ficha puede leerse antes de la transacción y guardarse vieja. Por eso hay que bloquear **y releer**.
- Hay sentencias directas que ningún `@Version` vería: apto nocturno de las 02:30 y rallas (`AlumnoDeporteRepository:55-168`), cambio de sede (`AlumnoRepository:317`), salud (`AlumnoSaludRepository:31`) y mover cargos (`ProductoAlumnoRepository:712`).

## 2. Inventario priorizado

«Personas» = dos pantallas editan lo mismo. «Interna» = otra operación del sistema pisa la edición, o al revés.

| Prioridad | Qué | Escritura | Cómo guarda | Qué se pierde hoy | Tipo |
|---|---|---|---|---|---|
| **1 Dinero** | Examen en convocatoria | `ConvocatoriaServiceImpl:261-360` | Cuantía y pago siempre juntos, con lo leído (`convocatorias.component.ts:558-578`) | Un cobro se anula, o se registra otro (caso A) | Personas |
| **1 Datos** | Ficha del alumno | `AlumnoServiceImpl:814-959` | Ficha entera leída al abrir (`ficha-alumno-base.ts:4893-4914`) | Contacto, baja, permiso de imagen (caso B) | Personas e interna |
| **1 Datos** | Foto del alumno | El mismo `PUT` | Ficha entera (`ficha-alumno-base.ts:1538-1575`) | Lo mismo, sin haber tocado esos datos | Personas |
| **1 Datos** | Salud | `AlumnoSaludService:107-129` | Todos los campos (`ficha-salud.component.ts:146-155`) | Alergias, lesiones (caso C) | Personas |
| **2 Datos** | Otras escrituras de `Alumno` (§5, pieza 2) | Sin bloqueo, todas las columnas | Copia de la sesión | Vuelven datos de un alumno anonimizado (412) | Interna |
| **2 Dinero** | Cargos al borrar un producto o quitar una disciplina | `ProductoServiceImpl:209-219`, `AlumnoDeporteServiceImpl:313-336` | Todas las columnas, sin bloqueo | Un cobro simultáneo podría quedar con el cargo «sin pagar» | Interna |
| **2 Dinero** | Producto del catálogo | `ProductoServiceImpl:105-126` | Nombre, precio y marca, como se leyeron | Vuelve el precio anterior | Personas |
| **2 Dinero** | Tarifas de la escuela | `TarifasEscuelaService:119-194` | Estado completo de cada tarifa tocada | Vuelve el importe anterior. Solo las edita el propietario y queda en el registro | Personas |
| **3** | Cuenta (recordatorio de racha, 357) | `RecordatorioRachaServiceImpl:140-141` | Todas las columnas, tras enviar correos | Perfil o contraseña cambiados en ese rato. No afecta a Moiskimdo (`:71-73`) | Interna |
| **3** | Grupo | `GrupoServiceImpl:205-245` | Formulario entero, sin bloqueo | Nombre, edades, sede, plazas web | Personas |
| **3** | Turno | `TurnoServiceImpl:232-250` | Día y horas; con bloqueo | El horario anterior | Personas |
| **3** | Evento | `EventoServiceImpl:104-145`, orden en `:211-239` | Formulario entero; reordenar guarda todos los eventos enteros | Texto o fecha del evento | Ambas |
| **3** | Sedes, datos de la escuela, festivos, tutores | `GestionSedesService`, `DatosEscuelaService:60-100`, `FestivoService:295-318`, `TutorService:91-106` | Formulario entero | Datos poco editados | Personas |
| **Fuera** | Inscripción en disciplina (`AlumnoDeporte`) | `AlumnoDeporteServiceImpl` | Un campo por petición, solo columnas cambiadas | Solo el mismo campo: gana el último. El apto nocturno no la pisa | — |
| **Fuera** | Cargo (precio, notas, cobro) | `ProductoAlumnoServiceImpl:988-1073` | Solo lo editado; fila bloqueada y releída; precio con cobro activo → 409 | Solo el mismo campo de un cargo sin cobrar | — |
| **Fuera** | Caja, cobros, entregas, solicitudes | `@Version`, bloqueo y comprobación de estado | — | Nada grave encontrado | — |
| **Fuera** | Preinscripciones, rallas, pasar lista, miembros, perfil, contenido web | Bloqueo y comprobación de estado, o versión | — | Nada grave encontrado | — |
| **Fuera** | Importador | `ImportacionAlumnosService:361-428` | Crea fichas; a quien ya existe solo le añade inscripciones y grupos, sin tocar sus datos | Nada grave encontrado | — |

## 3. Los peores casos

Son secuencias razonadas sobre el código. Cada una lleva el test que la demostraría.

### A. Anular un cobro sin querer (dinero)

1. Ana y Berta abren la misma convocatoria. Un alumno figura sin pagar, 20 €.
2. Ana marca «Pagado». Se crea el cobro activo.
3. Berta, cuya pantalla sigue en «Pendiente», corrige la cuantía a 25 €. Se envía `{cuantiaExamen: 25, pagado: false}` (`convocatorias.component.ts:578`).
4. La API ve «estaba pagado y ahora no» (`ConvocatoriaServiceImpl:303-323`), cambia el precio y **anula el cobro de Ana** (`:325`, `CobroService:265-272`). Berta lee «Datos del alumno actualizados correctamente».

Solo se libra si el cobro ya va en una entrega de caja o tiene devolución. Pasa también al revés: si Ana quitó el pago y la pantalla de Berta aún dice «Pagado», cambiar la cuantía **registra un cobro nuevo**. Además, volver a guardar un examen ya pagado mueve su fecha de pago a hoy (`:323`, `:331`), aunque el cobro conserve la suya.

**Test:** cobrar y enviar después `{25, pagado:false}` con lo leído antes. Hoy da 200 y cobro `ANULADO`. `BloqueosCargoCobradoIntegrationTest:426` (`desmarcarConCuantiaDistinta_200_decision154`) **ya fija ese resultado como correcto**: hay que cambiarlo (decisión 4).

### B. Una foto que deshace la ficha (datos de menores)

1. Ana abre la ficha de un alumno y la deja abierta.
2. Berta cambia el email, da de baja al alumno y retira el permiso para publicar su imagen.
3. Ana sube una foto. Se envía la ficha que leyó al principio (`ficha-alumno-base.ts:1554-1575`).
4. La API copia todo (`AlumnoServiceImpl:821-902`):
   - vuelve el email viejo y, si el alumno tiene una sola cuenta con ese email, **también el email con el que la familia entra** (`:848-867`);
   - se borra la fecha de baja y el alumno sigue inactivo;
   - el permiso de imagen vuelve a «sí» y **se registra un consentimiento nuevo que nadie dio** (`:903-907`).

**Test:** leer la ficha, cambiarla por otra vía y enviar el `PUT` con la foto y lo leído. Hoy vuelven los tres datos.

### C. La alergia que desaparece (salud)

1. Ana y Berta abren los datos de salud, sin alergias.
2. Berta añade una alergia y guarda.
3. Ana responde otra pregunta y guarda. Su pantalla envía `alergias: null`.
4. `AlumnoSaludService:119` sustituye el valor. La alergia se pierde sin aviso.

El bloqueo de la fila (`:108`) pone las dos peticiones en orden, pero no evita el borrado.

**Test:** dos `PUT` seguidos construidos desde la misma lectura.

### D. Alumno anonimizado que recupera sus datos (pendiente 412)

`actualizarAlumno` lee la ficha sin bloquearla (`:816`). Si «eliminar anonimizando» confirma entre esa lectura y el guardado, se reescriben todas las columnas: vuelven nombre y DNI, y `anonimizado_en` queda vacío. La ventana es de milisegundos. El formulario abierto desde antes lo para `AlumnoAnonimizadoInterceptor:48-66`. Es poco probable, pero afecta a un borrado que se promete irreversible.

**Test:** el patrón de `AnonimizarSaludConcurrenciaIntegrationTest:193-211`, llamando a `actualizarAlumno`.

### Estado de los pendientes antiguos

| Pendiente | Estado | Detalle |
|---|---|---|
| 412 | **Abierto** | Solo salud, anonimizar y cambio de sede bloquean la ficha. |
| 413 | **Abierto** | Anonimizar bloquea alumno → cargo (`AlumnoServiceImpl:2016`, `:2033`). Cambio de sede, cargo → alumno (`CambioSedeAlumnoService:116-119`). El cobro bloquea el cargo y, al insertarse, su clave ajena bloquea al alumno (`V31_5`, `fk_cobro_alumno`). Si se cruzan, MySQL cancela una de las dos y sale el 409 de «vuelve a intentarlo». No corrompe datos. |
| 357 | **Abierto** | Incluye la columna de la contraseña. Afecta a las escuelas nuevas, no a Moiskimdo. |
| Test intermitente | **Causa probable, sin reproducir** | `AnonimizarSaludConcurrenciaIntegrationTest:347-365` consulta sin pausa `information_schema.innodb_trx`. `RallasIntegrationTest:1527-1531` ya explica que esa tabla es una caché que no se refresca si se lee cada menos de 0,1 s, y usa `performance_schema.data_lock_waits`. Es un fallo del test, no de la aplicación. |

## 4. Diseño

### Recomendado: enviar también lo leído

La petición conserva su forma y añade una copia de lo que la pantalla leyó. La API, en una sola transacción:

1. bloquea la fila y la relee;
2. calcula qué cambió la persona: nuevo distinto de leído;
3. deja intacto todo lo demás;
4. si un dato cambiado ya no vale lo leído **ni** lo nuevo, responde 409 y no guarda nada.

Si el valor actual ya es el nuevo, no hay conflicto: es un reintento, o las dos personas escribieron lo mismo.

| A favor | En contra |
|---|---|
| Arregla los formularios viejos, que son el caso real | Cada pantalla debe enviar lo leído |
| Dos personas con campos distintos conservan ambos cambios | Hay que comparar valores normalizados (NIF, teléfono, email, fechas, textos vacíos) |
| Sin migración ni conflictos falsos por tareas internas | No avisa si cambió un dato relacionado que la persona no tocó |
| Funciona con el SQL directo y con las tablas hijas | |

### Alternativa: `@Version` y versión en el formulario

Es la letra de la decisión 14 de `modelo-datos.md` y lo que ya hace el contenido web.

| A favor | En contra |
|---|---|
| Mecanismo conocido, con un precedente propio | Migración por tabla |
| Detecta cualquier cambio de la fila | Conflicto aunque cada persona toque un dato distinto |
| | En `Alumno`, conflictos falsos por reto diario, derecho a examen y turnos, salvo excluirlos uno a uno |
| | El SQL directo no sube la versión; los guardados internos podrían fallar con 409 |
| | Solo con la anotación, sin enviar la versión, los casos A, B y C seguirían igual |

Solo «guardar los campos cambiados», sin comparar, evita B y C. Pero el mismo campo editado por dos personas seguiría perdiéndose sin aviso.

La recomendación cumple el objetivo de la decisión 14 (409 en lugar de pisar) con otro mecanismo. Si se acepta, conviene anotarlo en `modelo-datos.md`.

### Detalles técnicos

- **Ficha:** la petición lleva ya dos partes (`alumnoEditado` y `file`). Lo leído va en una **tercera parte, `alumnoLeido`**. No sirve meterlo dentro del JSON: `AlumnoController:669-670` crea un `ObjectMapper` propio, que rechaza campos desconocidos. Sin rutas nuevas no cambian la matriz de permisos ni la auditoría, que hoy omite ese cuerpo por ser `multipart`.
- **Foto:** el mismo `PUT`, con `alumnoEditado` igual a `alumnoLeido`. Nada cambia salvo la foto.
- **Convocatorias y salud:** un objeto `antes` opcional en el JSON. Salud debe **conservar su ruta**: la auditoría omite el cuerpo por esa ruta (`AuditoriaRequestFilter:49`).
- **Bloques que se comparan juntos:** nombre y NIF del responsable legal; tipos y detalle de discapacidad; cada respuesta de salud con su texto.
- **Reglas con efectos** (email de acceso, consentimiento, permiso para cambiar el email): solo se ejecutan si ese dato está entre lo cambiado.
- **Respuesta 409:** `{mensaje, codigo: "EDICION_SIMULTANEA", campos: ["telefono"]}`. `mensaje` se mantiene para las pantallas actuales. **Nunca lleva valores**: la pantalla los relee por su ruta normal, con sus permisos y, en salud, con su registro de acceso.
- **Pantallas viejas durante el despliegue:** si falta lo leído, la API actúa como hoy. La protección llega al recargar la página. La última pieza retira ese camino.
- **Dentro de la API:** `@DynamicUpdate` en `Alumno`, `ProductoAlumno`, `AlumnoConvocatoria`, `Usuario`, `Evento` y `Grupo`. No sustituye al bloqueo con relectura.

### Qué ve la persona (comportamiento, sin dibujo)

- Si nadie tocó el mismo dato: guarda como siempre, sin avisos.
- Si alguien tocó el mismo dato: no se guarda nada y **lo escrito sigue en la pantalla**. Se dice qué dato cambió y cuánto vale ahora. La persona elige dejar lo actual o guardar lo suyo.
- Texto orientativo: «Otra persona ha cambiado el teléfono mientras editabas».
- Necesita **boceto aprobado** (pieza 5). Hasta entonces se usa el aviso de error actual con el mensaje del servidor, sin borrar lo escrito.
- **Excepción, a propósito:** en convocatorias, el campo de cuantía vuelve a lo guardado tras un error. Si no, se vería un importe falso junto a «Pagado».

### Preparado para la pieza 2 (avisos)

Solo `codigo` en el 409 y la función que separa «lo que cambió la persona» de «lo que había». Servirá para refrescar una pantalla abierta sin borrar lo que se está escribiendo. Nada más.

## 5. Piezas

Ninguna lleva migración Flyway, así que todas se despliegan igual: **sin migración → `desplegar`**, seguido de `comprobar`, con la CI de `develop` en verde. No necesitan comprobación previa ni posterior en la base. Si se eligiera `@Version`, la primera migración libre es **V32_22**.

Los tests de concurrencia usan MySQL real, con dos transacciones en hilos distintos. Cada pieza: `./mvnw -o verify` completo y, si toca el panel, Karma completo y prueba en la aplicación real.

| N.º | Pieza | Riesgo | Depende de |
|---|---|---|---|
| 1 | Convocatorias: no anular ni registrar cobros sin querer | Medio (dinero) | Decisión 4 |
| 2 | Escrituras internas que no pisan (412, 357, cargos) | Medio | — |
| 3 | Orden de bloqueos (413) y test intermitente | Medio | 2 |
| 4 | Ficha, foto y salud: guardar solo lo cambiado | Alto (datos de menores) | 2 |
| 5 | Aviso de conflicto que no pierde lo escrito | Bajo | 4, decisiones 1 y 2, boceto |
| 6 | Productos y tarifas | Medio (dinero) | 4, decisión 3 |
| 7 | Retirar el camino antiguo | Bajo | 1, 4 y 6, unas semanas después |

### Pieza 1. Convocatorias (API y panel)

- `antes: {cuantiaExamen, pagado}` en el `PUT`. Se compara con la fila ya bloqueada. El panel lo envía y relee la lista al recibir 409 (ya lo hace).
- Sin `antes` (pantalla vieja): si el examen está pagado y la petición quita el pago **y** cambia la cuantía, 409. El panel solo envía eso con datos viejos. El caso inverso, sin `antes`, no se puede distinguir de un cobro normal y queda como hoy hasta recargar.
- Si ya estaba pagado y nada cambia, no se mueve la fecha de pago.
- Tests: caso A y su inverso; reintento de la misma petición; dos pagos a la vez → un solo cobro; `pagarConCuantiaNueva_200` sigue en verde; cambia `desmarcarConCuantiaDistinta_200_decision154`.
- Bloquear la inscripción en el `PUT` abrió dos carreras, ya cerradas con un orden común, cargo → inscripción → cobro (`CarrerasConvocatoriaIntegrationTest`):
  - Borrar la convocatoria mientras se cobra dejaba un cobro activo sin cargo. Ahora el borrado va en una sola transacción y bloquea primero todos los cargos, por id.
    - Desde el 30/12/2026 (decisión del propietario), una convocatoria con exámenes pagados no se elimina: 409 con el número de pagados, sin borrar ni anular nada. Cuenta como pagado el examen con el cargo pagado o con un cobro activo, también si ese cobro se confirma mientras el borrado espera. No cuenta el ya devuelto (su cobro activo tiene una devolución activa): ese dinero ya salió, y al eliminar siguen activos el cobro y su devolución, sin cargo. Si esa devolución se anula mientras se elimina, también 409 y se deshace todo. Una inscripción antigua marcada como pagada pero sin cargo no cuenta: no tiene cobro ni cambia la caja.
  - La tesorería copiaba el cargo a la inscripción después de confirmar y pisaba un cobro hecho entre medias. Ahora lo copia en la misma transacción, también al cobrar o deshacer el profesor y al aceptar solicitudes.
- Si la persona cambia la cuantía de un examen que leyó sin pagar y otra ya lo cobró, el 409 lo dice (`EDICION_SIMULTANEA`, `campos: ["pagado"]`) y no propone revertir ese cobro. Quien ya lo veía pagado recibe el aviso de siempre. Si además cambió la cuantía, manda el aviso del pago: volver a intentarlo no puede salir bien.
- **Quitar a un inscrito no lo quitaba** (fallo ya presente en producción, arreglado aquí). Respondía 204 y borraba el cargo, pero la inscripción seguía, sin cargo; al marcarla «Pagado» quedaba pagada sin cobro. Pasaba igual con un examen devuelto.
  - Causa: bloquear el cargo lo relee, y esa relectura carga alumno → disciplinas → convocatorias. `AlumnoDeporte.convocatorias` propaga la persistencia, así que Hibernate cancelaba el borrado de la inscripción al guardar. En la segunda petición ya no había cargo que releer, y sí se borraba. Los tests no lo veían porque creaban la inscripción sin `alumno_deporte_id`, que la aplicación siempre rellena.
  - Arreglo: borrar la inscripción con una sentencia por id, que no depende de lo que haya en la sesión, y responder 204 solo si se borró la fila (`AlumnoConvocatoriaRepository.borrarPorId`, `QuitarDeConvocatoriaIntegrationTest`).
  - Lo que haya quedado en producción se cuenta con `postcheck-convocatorias-sin-cobro.sql`, de solo lectura.

### Pieza 2. Escrituras internas (solo API)

Se hace en dos PR (13/12/2026): **2a**, el dinero (cargos, cobros e inscripciones), y **2b**, la ficha y lo demás.

**2a, hecha el 13/12/2026.** Sin migración. Orden de bloqueos: cargos por id ascendente, uno a uno → inscripciones → disciplinas del alumno → alumno. Con todo bloqueado se vuelve a leer la lista; si apareció algo nuevo, 409 y se deshace.

- **Eliminar una disciplina.** Decisión del propietario (13/12/2026): la misma regla que al quitar a un alumno de una convocatoria, con cada examen de esa disciplina, también los pasados.
  - Algún examen pagado y no devuelto: 409 y no cambia nada. «Esta disciplina tiene un examen pagado y no se ha eliminado. Puedes desactivarla, o devolver o revertir antes el cobro.»
  - Sin pagar: se borran la inscripción y su cargo.
  - Pagado y devuelto: se borra la inscripción y se conservan el cargo, el cobro y la devolución.
  - Los demás cargos se conservan, pagados o no, y solo dejan de apuntar a la disciplina.
  - Dos personas a la vez ya no pueden dejar al alumno sin ninguna disciplina.
- **Eliminar a un alumno.** La regla 287 se comprueba con los cargos ya bloqueados. Si el cobro llega primero, 409 y no se borra nada; si llega después, falla sin dejar nada.
- **Borrar un producto.** Una sola sentencia quita el producto de sus cargos. Un cobro a la vez conserva el pago.
- **Inscribir dos veces.** 409 «El alumno ya está inscrito en esta convocatoria.», también con dos peticiones a la vez. Las inscripciones dobles que ya existan se cuentan con `postcheck-inscripciones-dobles.sql`, de solo lectura.
- `@DynamicUpdate` en `ProductoAlumno` y `AlumnoConvocatoria`.
- Queda para la pieza 3: anonimizar bloquea al revés (alumno → cargos). Si coincide con eliminar al mismo alumno, quien elimina recibe un 409 y el alumno queda anonimizado, sin nada a medias; antes se eliminaba.

**2b, hecha el 13/12/2026.** Sin migración. Todo lo de la lista siguiente que no está marcado como 2a.

- **Escribir en la ficha.** Cada operación empieza bloqueando al alumno, releyéndolo y comprobando que no está anonimizado (`FichaBloqueada`). Si alguien lo eliminó anonimizando justo antes, 409 «Este alumno está eliminado (anonimizado) y no se puede modificar.» y no vuelve ningún dato ni vínculo. También al añadir, editar o borrar un tutor, al añadir una disciplina y al entrar una familia con Google por primera vez (la cuenta tampoco se crea).
- **Editar sigue pisando otros campos.** El servidor ya no mezcla su propia copia vieja, pero el PUT envía la ficha entera: si se abrió antes de que otra persona guardara, vuelve a escribir los datos viejos. Por ejemplo, editar una ficha abierta antes de la baja deja la fecha de baja vacía con el alumno inactivo (6 de 20 cruces). Se resuelve en la pieza 4, enviando lo leído.
- **Disciplinas y alumno.** Baja, alta, activar una disciplina y finalizar una preinscripción bloquean antes las disciplinas del alumno, el orden de la 2a.
- **Baja y alta.** Enteras o nada. La promoción de la lista de espera sigue yendo después, aparte.
- **Foto.** Se procesa antes de bloquear. Si la edición se rechaza, se borra el fichero nuevo.
- **Derecho a examen.** Una sentencia escribe solo esa columna y solo si el alumno no está anonimizado. Cobrar y revertir el examen de un anonimizado sigue funcionando y no toca su ficha.
- **Racha.** Solo se guarda la fecha, en su propia transacción: la cuenta no queda bloqueada mientras salen los demás correos (pendiente 357).
- **Releer sin bloquear de más.** Releer al alumno bloqueaba también sus disciplinas y filas del catálogo (disciplinas y categorías). Ya no; afecta también a guardar la salud y a anonimizar.
- **Releer con filas borradas por otra persona.** Releer la ficha vuelve a leer en cascada su foto, sus documentos, sus disciplinas y las inscripciones de estas. Si otra persona borraba una inscripción mientras tanto, baja, alta, activar y finalizar daban 500. Ahora todo eso sale de la sesión antes de releer y se carga de cero; la ficha sigue siendo la misma instancia.
- Queda para la pieza 3: anonimizar debe bloquear **cargos → disciplinas → alumno**. Hoy bloquea al alumno primero, así que si coincide con una baja, un alta, activar una disciplina o finalizar su preinscripción, una de las dos recibe un 409 y no queda nada a medias.
- Queda para la pieza 3: añadir a un grupo bloquea alumno → turnos y finalizar una preinscripción, turnos → alumno. Ya pasaba antes de la 2b: una de las dos recibe un 409.

- `@DynamicUpdate` en las seis entidades de §4 (dos, en la 2a).
- Bloquear, releer y comprobar que no está anonimizado en las escrituras que cambian columnas de `Alumno`: `AlumnoServiceImpl:816, 980, 995, 1081, 2113, 2139, 3021`, `AlumnoDeporteServiceImpl:300`, `ConsentimientoService:126`, `DniCompartidoService:196-203` y `PreinscripcionService:186`.
- Lo mismo en las que solo cambian relaciones: documentos (`AlumnoServiceImpl:789, 1015`), turnos (`:2203-2256`) y grupos (`GrupoServiceImpl:288, 330, 424`). No reescriben la ficha, porque Hibernate solo actualiza la fila si cambia una columna, pero podrían volver a vincular a un alumno recién anonimizado.
- Derecho a examen (`ConvocatoriaServiceImpl:211, 255, 357`; `ProductoAlumnoServiceImpl:486, 970, 1259`): escribir solo esa columna y solo si no está anonimizado. Cierra la nota del roadmap «cobrar o revertir el examen de un anonimizado vuelve a guardar su ficha».
- Dar de baja y de alta, cada una en una sola transacción (hoy no lo están: `:2112`, `:2138`).
- Racha: guardar solo la fecha del recordatorio, con una sentencia propia.
- (2a) Borrar un producto y quitar una disciplina: desvincular los cargos sin reescribir el resto del cargo.
- (2a) **Dos cruces con un cobro, ya presentes en producción** (añadidos por el propietario el 13/12/2026). Se arreglan como el borrado de convocatorias de la pieza 1: bloquear primero los cargos por id ascendente, releerlos y comprobar después.
  - Quitar una disciplina mientras se cobra un cargo suyo: el cargo queda sin pagar con su cobro ACTIVO (40 de 40 cruces forzados). Resultado esperado: el cargo conserva el pago y su cobro.
  - Eliminar a un alumno mientras se le cobra (`AlumnoServiceImpl:1859`): se elimina aunque acabe de pagar y el cobro queda ANULADO, saltándose la regla 287 (con pagos, 409). Además, desde la pieza 1 el cobro recibe a menudo un 409 por interbloqueo. Resultado esperado: si el cobro llega primero, no se elimina (409); si llega después, el cobro falla sin dejar nada.
- (2a) **Quitar una disciplina a un alumno con un examen pagado** borra la inscripción y deja el cargo y su cobro sueltos, sin que coincida nadie más. Decidido el 13/12/2026 (arriba).
- (2a) **Inscribir dos veces al mismo alumno en la misma convocatoria** crea dos filas, y luego quitarlo da 500. Responder 409 al inscribir.
- Tests: caso D; anonimizar mientras se da de baja; cambiar el perfil durante el recordatorio; cobrar mientras se borra el producto, se quita la disciplina o se elimina al alumno.

### Pieza 3. Orden de bloqueos y test (solo API)

**Hecha el 14/12/2026.** Sin migración. Orden común: **cargos (por id) → inscripciones → cobros → disciplinas (por id) → alumno**.

- **Anonimizar.** Bloquea lo mismo y en el mismo orden que eliminar (`AlumnoServiceImpl.bloquearConLoSuyo`) y vuelve a leer la lista: si apareció un cargo, 409 y no cambia nada.
  - Bloquea todos sus cargos, no solo los pendientes. Si un pago se revierte a la vez, ese cargo también se cancela.
  - Pasa a READ COMMITTED: ahora lee los ids antes de bloquear, y con REPEATABLE READ la segunda lectura no vería lo nuevo.
- **Varios cargos a la vez.** `bloquearPorIdsEnOrden` los bloquea uno a uno, por clave primaria. Con `IN` bloqueaba antes `idx_producto_alumno_organizacion`. Con 200 cargos pasa de unos 3 ms a unos 190 ms, y borrar esa convocatoria, de unos 0,45 s a 0,66 s (medido en local).
- **Inscribir y pase de grado.** Después de la disciplina bloquean al alumno y comprueban que no está anonimizado. Antes lo evitaba el propio interbloqueo: sin él, quedaba un cargo pendiente en un alumno ya anonimizado. Los pases de gestión (`pase-examen` y `pase-recompensa`) responden 409 a ese alumno, como la inscripción; antes el controlador lo convertía en 500.
- **Entrar con Google.** Vincula a todos los hijos por id, activos o no. El nombre y la escuela siguen saliendo del primer activo.
- **Test intermitente.** `information_schema.innodb_trx` es una caché que no se renueva si se lee cada menos de 0,1 s, y el test la leía sin pausa: si la primera lectura llegaba antes que la espera, ya no la veía nunca (7.000 lecturas en 5 s sin verla). Ahora usa `performance_schema.data_lock_waits`.

Interbloqueos medidos con `OrdenDeBloqueosIntegrationTest`: 10 vueltas con cada orden de llegada forzado y 40 a la vez. Si llegaba primero la otra operación no había ninguno; la columna «forzado» es anonimizar o eliminar primero.

| Cruce | Antes: forzado / a la vez | Ahora |
|---|---|---|
| Anonimizar con cambio de sede, cobrar un cargo, cobrar un examen, baja, activar una disciplina o finalizar una preinscripción | 10 de 10 / 40 de 40 en cada uno | 0 |
| Anonimizar con borrar la convocatoria o añadir un tutor | 0 / 0 | 0 |
| Anonimizar con inscribir en otra convocatoria | 10 de 10 / 10 de 10 | 0; si la inscripción llega antes, 409 a quien anonimiza |
| Eliminar con cambio de sede | 10 de 10 / 40 de 40 | 0 |
| Eliminar con borrar la convocatoria | 10 de 10 / 0 de 40 | 0 |

Arreglado después, el 14/12/2026 (sin migración; `CargosDelAlumnoIntegrationTest`, mismas vueltas). Ya pasaba antes:

- **Quitar una raya desde las 10 medias** bloqueaba la disciplina antes que los cargos. Ahora sigue el orden común: lee los ids, bloquea cargos, inscripciones y disciplina, y vuelve a leer. Si apareció otro pendiente, 409 «Algo ha cambiado mientras tanto» y no cambia nada. Con menos de 10 medias no bloquea nada más que antes. Ya no hay interbloqueos con anonimizar o eliminar, ni 500 al borrar la convocatoria a la vez.
- **Crear un cargo a un solo alumno** (asignar un producto, también en una disciplina o ya pagado; reservar plaza; mensualidad y licencia individuales; renovar la licencia; venta y encargo del profesor). Bloquea la disciplina del cargo, si la lleva, y al alumno antes de guardarlo. Si lo anonimizaron mientras tanto, 409 y no hay cargo; antes quedaba vivo.
- **La sede del cargo nuevo** es la confirmada tras bloquear al alumno, también al inscribir en una convocatoria y en el pase de grado. Antes, si el alumno cambiaba de sede a la vez, el cargo quedaba en la antigua.

**ES-3b, hecha el 22/12/2026.** Sin migración. Las cuatro generaciones masivas de cargos (mensualidades de todos, de un deporte y multi-deporte, y licencias) siguen creando cada cargo en su transacción, pero ahora bloquean la disciplina y al alumno, como el cargo de un solo alumno, y deciden con lo confirmado tras bloquear (`ProductoAlumnoServiceImpl.guardarCargoDeLote`). Medido con `GeneracionesMasivasIntegrationTest`: 10 vueltas con cada orden forzado y 40 a la vez, en cada una de las cuatro.

| Mientras se genera, otra persona… | Antes | Ahora |
|---|---|---|
| Anonimiza al alumno | Cargos pendientes en un anonimizado (10 de 10 / 40 de 40) y, si llega después, interbloqueo | Se salta |
| Lo cambia de sede | Cargo en la sede antigua y con su importe (10 de 10) | Sede e importe de la nueva |
| Lo elimina | 500 y los alumnos siguientes, sin cargo (10 de 10 / 40 de 40) | Se salta y sigue |
| Le da de baja | Cargos a un alumno ya de baja (10 de 10); si la baja llega después, interbloqueo y 409 | Se salta |
| Le asigna un producto en su disciplina o le da un pase | Interbloqueo si llega después (10 de 10): 409 a esa persona | Los dos |
| Lanza otra generación igual | Cargos duplicados (10 de 10 / 40 de 40) | Una vez cada uno |
| Le crea antes el mismo cargo a mano | Duplicado, o 500 | Una vez |

- Importes, conceptos, fechas y respuesta no cambian. Los cargos existentes se leen sin cargar las entidades, y la lista de disciplinas, con su alumno en una sola sentencia.
- **404 y 409 en las altas individuales.** Mensualidad, mensualidad de una disciplina y licencia respondían 500 a un alumno eliminado a la vez y a un conflicto de concurrencia. La multi-deporte, 500 al conflicto.

Arreglado después, en la rama `fix/alta-cargo-tras-bloquear`:

- **El alta individual** comprobaba si el cargo ya existe solo antes de bloquear: si otra persona o una generación lo creaba justo en medio, salía dos veces. Ahora lo vuelve a comprobar tras bloquear y responde el 409 de siempre (mensualidades, licencias y reservas); la tarifa de competidor repetida se omite, sin 409. Con «forzar», licencias y reservas crean otro, como antes, y las mensualidades solo completan lo que falta: forzando dos a la vez antes también se duplicaban, y ahora no.
- **El importe del alta individual** se calculaba con la sede de antes de bloquear: con un cambio de sede a la vez, el cargo iba a la sede nueva con el importe de la antigua, si había tarifas por sede. Ahora sale de la sede confirmada.

Queda pendiente, ya pasaba antes:

- **Añadir a un grupo** bloquea alumno → turnos, y finalizar una preinscripción, turnos → alumno.

Resuelto el 30/12/2026, en la rama `fix/renovar-licencia-repetida`:

- **«Renovar licencia»** no comprobaba si el cargo ya existía, y nace pagado: un doble clic creaba dos cargos y dos cobros. Ahora se admite una renovación por alumno y año natural, sea cual sea el mes o la disciplina y contando las canceladas; la segunda recibe un 409.

### Pieza 4. Ficha, foto y salud (API y panel)

- API: `alumnoLeido` opcional en la ficha y `antes` opcional en salud; comparación por campos y 409 con código.
- Panel: enviar lo leído en los tres envíos de la ficha (`:1032`, `:1542`, `:4919`) y en salud. Lo leído y lo nuevo se construyen con **la misma función**, para que el formato de fechas no invente cambios.
- API y panel: «Guardar observaciones» (`PUT /api/alumnos/{id}/observaciones`) va aparte de la ficha y también pisaba. Lleva `antes: {observaciones}`, opcional; si otra persona las cambió, 409 con su motivo y lo escrito sigue en la pantalla. Sin `antes`, como hasta ahora.
- Panel: enseñar el mensaje del servidor. Hoy `:4929-4931` muestra siempre «Error al actualizar la información».
- Panel: lo mismo con el motivo del 409, que hoy se cambia por un texto genérico al inscribir desde Convocatorias (`convocatorias.component.ts:762`) y al eliminar a un alumno (`ficha-alumno-base.ts:2766`: lee `message` y la API manda `mensaje`).
- API: al cambiar la foto, la anterior se borra del disco antes de confirmar. Si luego falla, la ficha queda como estaba pero sin fichero, y el nuevo queda huérfano. Borrar la anterior solo después de confirmar, y la nueva si no se confirma.
- Tests de la API: casos B y C; campos distintos → se guardan ambos; mismo campo → 409 y nada guardado; permiso de imagen sin tocar → ningún consentimiento nuevo; email sin tocar → la cuenta no cambia; petición sin lo leído → como hoy.
- Tests del panel: cambiar la foto no marca ningún campo como cambiado; con 409, lo escrito sigue ahí.
- Si el diff pasa de lo revisable, dos PR: ficha con foto, y salud.

### Pieza 5. Aviso de conflicto (panel)

- Boceto aprobado antes de programar, con la skill `impeccable`. Código en carga aparte (lazy), por el límite del bundle inicial.
- Reconocer el conflicto por `codigo`, no por el texto. Pasar lista puede adoptarlo después.
- **Boceto:** propuesta A, la ventana, aprobada por el propietario el 30/12/2026 (`boceto-aviso-conflicto.html`).
- **Hecha el 30/12/2026:** producto, tarifas, y observaciones, datos y salud de la ficha. Salud compara cuatro bloques y cada relectura deja registro de acceso, como abrir la ficha.
- Convocatorias y foto quedan fuera a propósito: convocatorias ya avisa, devuelve la cuantía a lo guardado y relee, y un examen cobrado no cambia de cuantía; la foto se queda con la última subida.
- Reglas:
  - Tras el 409 se relee y solo se pregunta por lo que cambiaron las dos personas a valores distintos; nada viene elegido.
  - Se envía lo que hay ahora, más lo mío sin conflicto y lo mío elegido, con lo de ahora completo en `antes`. Lo que no se tocó nunca se repone.
  - Cerrar la ventana conserva lo escrito, y guardar otra vez vuelve a preguntar. Una respuesta que llega tarde solo avisa.

### Pieza 6. Productos y tarifas (API y panel)

- La misma comparación para nombre, precio y marca del producto, y para importe y activa de la tarifa.
- `ProductoServiceImpl:105` recibe la propia entidad: necesita un objeto de petición, sin cambiar el JSON actual.
- Tests: un precio viejo no pisa el nuevo; editar el nombre desde una pantalla vieja conserva el precio nuevo.
- **API, hecha el 30/12/2026**. Sin migración.
  - `PUT /api/productos/{id}` admite `antes: {concepto, precio, vendibleProfesor}`, y cada tarifa de `PUT /api/admin/tarifas`, `antes: {importe, importePadre, importeHijo, activa}`. Sin `antes`, como hasta ahora.
  - Producto: se bloquea y se relee antes de comparar. Las reglas del nombre y del precio solo valen para lo que la persona cambia. Borrarlo bloquea primero sus cargos y después el producto; editarlo, solo el producto.
  - Tarifas: se bloquean por id y se releen. Un conflicto en una no guarda ninguna. «Activa solo con precio» se comprueba sobre lo que queda: si otra persona quitó el precio, activarla da 400. El registro apunta solo lo que cambia, desde el valor actual.
  - El 409 nombra el producto o la tarifa, sin importes.
  - Marcar «Lo puede vender el profesor» desde la lista, uno o en bloque, sigue sin bloquear ni comparar, pero solo escribe la marca (`@DynamicUpdate` en `Producto`): no repone un precio ni un nombre anterior.
  - Las tarifas por sede (`POST /api/tarifas-sede`) quedan fuera: solo se crean o se borran, y una repetida ya da 409.
- **Panel, hecho el 30/12/2026:** el formulario de producto y Escuela › Tarifas ya envían `antes` con lo que devolvió la API; tras guardar, lo leído pasa a ser la respuesta.
- Grupos, turnos, eventos, sedes, datos de la escuela, festivos y tutores quedan fuera por ahora: se editan poco y el daño se ve y se corrige. Con la misma función, cada uno sería una PR pequeña.

### Pieza 7. Retirar el camino antiguo (API)

- Sin lo leído → 409 «La página está desactualizada. Recárgala». Solo cuando el panel publicado lleve semanas enviándolo.
- Antes, comprobar que ningún test ni herramienta llame sin ese dato.

### Coste si se eligiera `@Version`

Sería `ADD COLUMN version BIGINT NOT NULL DEFAULT 0` en cada tabla. Producción usa `mysql:8.0`, que suele añadir columnas así sin copiar la tabla (`ALGORITHM=INSTANT`), y estas tablas son pequeñas. No se ha medido. Iría por `desplegar_migrar`, con copia de seguridad y una consulta posterior que compruebe la columna en todas las tablas.

## 6. Decisiones del propietario

1. **Si dos personas cambian el mismo dato, ¿qué hace la pantalla?**
   - **Recomendado: avisar, conservar lo escrito y dejar elegir.** A favor: nadie pierde trabajo. En contra: necesita un boceto.
   - Avisar y recargar. A favor: más simple. En contra: se pierde lo escrito.
2. **¿El aviso dice quién hizo el cambio?**
   - **Recomendado: no, «otra persona».** A favor: igual que en la web, sin señalar a nadie. En contra: hay que preguntar en el equipo.
   - Sí, con nombre. A favor: se aclara antes. En contra: hay que guardar quién tocó cada dato.
3. **¿Qué pantallas entran en esta fase, además de convocatorias, ficha y salud?**
   - **Recomendado: productos y tarifas.** A favor: cubre el dinero. En contra: grupos, eventos y sedes siguen como hoy.
   - Todas. A favor: todo se comporta igual. En contra: varias PR más para casos raros.
4. **Examen ya pagado: ¿se puede quitar el pago y cambiar la cuantía en un solo paso?** Hoy el sistema lo admite, aunque la pantalla no lo ofrece.
   - **Decidido el 13/12/2026: prohibido.** 409 sin cambiar nada, con y sin lo leído: primero se quita el pago y después se cambia la cuantía. Sustituye en eso a la decisión 154.
   - **Recomendado: no; primero se quita el pago y luego se cambia la cuantía.** A favor: nadie anula un cobro sin querer. En contra: son dos pasos.
   - Sí, como hoy. A favor: no cambia nada. En contra: las pantallas viejas siguen pudiendo anular cobros.
5. **El contenido de la web pierde lo escrito al recargar tras un conflicto. ¿Se cambia ahora?**
   - **Recomendado: más adelante.** A favor: avisa y lo edita poca gente. En contra: ahí se puede repetir trabajo.
   - Ahora. A favor: mismo trato en todo el panel. En contra: es el editor más complejo.

### Más adelante

- Añadir 200 alumnos a un grupo pasa de 0,3 s a unos 4 s (bloquea las fichas una a una; con 20, 0,5 s).
- Dar de baja y añadir después una disciplina deja al alumno inactivo con una disciplina activa (ya pasaba).
- Quitar la foto a un alumno sin foto da 500 (ya pasaba).
- Un segundo responsable legal deja a los dos marcados (ya pasaba).

## 7. Riesgos

- **Cambios inventados por el formato.** Si lo leído y lo nuevo se normalizan distinto, habría 409 falsos. Se evita con una sola función y tests de fechas, NIF, teléfonos y vacíos.
- **Más bloqueos sobre el alumno.** Pueden aparecer esperas o cruces nuevos. La pieza 3 debe ir justo después de la 2, y ninguna escritura de ficha debe bloquear cargos después del alumno.
- **`releerBloqueado` descarta cambios sin guardar** de la ficha en esa petición. Tiene que ser lo primero que haga cada método.
- **Subida de foto con la fila bloqueada.** El bloqueo dura lo que tarde en guardarse la imagen. Conviene procesarla antes de bloquear.
- **Actualizaciones que no cambian ninguna fila.** Un Javadoc (`UsuarioRepository:120`) habla de `useAffectedRows=true`. Si la conexión real lo usa, guardar un valor idéntico puede contar cero filas y Hibernate lo trataría como conflicto. Por eso el derecho a examen va con sentencia propia y las fichas se releen antes.
- **Entidades desvinculadas.** Tras un reintento de cobro (`CobroService:111-114`) la sesión se vacía, y guardar una copia vieja podría escribir más columnas. Releer antes de guardar.

## 8. Qué no se ha comprobado

- Ningún caso se ha ejecutado: ni los de §3, ni la causa del test intermitente.
- El cobro simultáneo al borrar un producto o quitar una disciplina es una deducción; falta el test.
- La configuración real de producción: valor de `useAffectedRows`, aislamiento por defecto y tamaño de las tablas.
- Con qué frecuencia pasa hoy. Se podría estimar con la auditoría, pero exige una consulta en producción autorizada.
- No se leyó entero el cuerpo de todos los servicios de prioridad 3, ni todos los formularios de eventos, sedes y festivos.
- Las referencias a las decisiones 357, 412, 413, 522 y 530 vienen de los prompts de continuación, el encargo y los comentarios del código. Su texto no está en `roadmap.md`.
