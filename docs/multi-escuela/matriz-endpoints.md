# Matriz de permisos por endpoint

Red de seguridad de **caracterización**: fija qué rol puede llamar a cada endpoint HOY, para que los cambios de
la fase 3 (autoridades nuevas que fallan cerradas para responsable de sede y profesor, ver
`fase3-sedes-permisos.md` §3-§4) no abran ni cierren nada sin que se vea en la revisión.

- Registro: `src-api/src/test/resources/seguridad/matriz-permisos.txt` (610 líneas; 198 son HEAD, ver más abajo).
- Test: `src-api/src/test/java/com/taemoi/project/seguridad/MatrizPermisosTest.java` (etiquetas `integracion` y
  `matriz-permisos`; corre en la batería normal `-DexcludedGroups=migracion`).
- Arnés: `EvaluadorAutorizacion.java` en el mismo paquete.

## Qué comprueba

| Test | Falla cuando |
|---|---|
| A. `cadaEndpointTieneExactamenteUnaPoliticaYNoSobraNinguna` | un manejador de `RequestMappingHandlerMapping` (método × patrón) no tiene línea, una línea no corresponde a ningún manejador, o hay líneas repetidas |
| B. `laDecisionRealCoincideConLaDeclaradaParaCadaRol` | para alguna línea y rol, la decisión real (regla de URL **y** `@PreAuthorize`) no es la declarada |
| `rolesNuevosSoloPasanPorAlcanceOPorUnFiltroDeclarado` | PROFESOR (la sesión solo-profesor, decisión 180) no es `DENIEGA` en una línea que no es de su caja ni de sus rutas propias (`PROFESOR_CAJA_6B2` y `PROFESOR_E7`, `ALCANCE` o `PERMITE`), ni de sesión (`PROFESOR_SESION_180`, `PERMITE`), ni pública (`PERMITE` para ANONIMO, y entonces `PERMITE`); o RESPONSABLE_SEDE es `PERMITE` en una línea que no está en `RESPONSABLE_SEDE_FILTRADO_EN_SERVICIO` (listados y cuerpos que filtra el servicio, cada uno con el test que lo prueba) ni era ya `PERMITE` para SOLO_PLATAFORMA; o la lista declara una línea que no es `PERMITE` o cita un test que no existe (entrega 6, entrega6-plan.md §2.2) |
| `sesionSoloProfesorLaCierraLaCapaDeUrlFueraDeSuListaBlanca` | la regla de URL (no el `@PreAuthorize`) deja pasar a PROFESOR en una ruta que no es de su lista blanca (`/api/caja/profesor/**`, `/api/profesor/**`, `PROFESOR_SESION_180`, `/api/plataforma/**`) ni pública para el anónimo: una ruta nueva sin `@PreAuthorize` nace cerrada para esa sesión (decisión 180) |
| `control*` | el arnés deja de reproducir casos conocidos por HTTP real (p. ej. `/api/plataforma/errores`) |

## Cómo leer el registro

```
# METODO RUTA                              ANONIMO FAMILIA GESTOR  PROPIETARIO SOLO_PLATAFORMA RESPONSABLE_SEDE PROFESOR
GET      /api/alumnos/{alumnoId}/grupos    DENIEGA ALCANCE PERMITE PERMITE     DENIEGA         DENIEGA          DENIEGA  # AlumnoController#obtenerGruposDeAlumno
```

| Columna | Sesión | Autoridades |
|---|---|---|
| ANONIMO | sin sesión | (token anónimo) |
| FAMILIA | FAMILIA | `ROLE_USER` |
| GESTOR | ADMINISTRADOR | `ROLE_MANAGER` |
| PROPIETARIO | PROPIETARIO | `ROLE_ADMIN` |
| SOLO_PLATAFORMA | admin. de plataforma sin membresía | solo `ROLE_ADMIN_PLATAFORMA` |
| RESPONSABLE_SEDE | RESPONSABLE_SEDE | `ROLE_RESPONSABLE_SEDE` |
| PROFESOR | PROFESOR solo (sesión solo-profesor, decisión 180) | solo `ROLE_PROFESOR` |

La matriz no modela combinaciones de roles. La sesión RESPONSABLE_SEDE + PROFESOR (decisión 184) es la misma sesión
solo-profesor (`RolMembresia.sesionSoloProfesor`): la cubren `SesionSoloProfesorAuthorizationManagerTest` y
`SesionSoloProfesorIntegrationTest` (por HTTP, también las rutas que tendría por su sede).

Desde la entrega 5b, RESPONSABLE_SEDE y PROFESOR tienen autoridad propia. Hasta la pieza 6b-3b-2, PROFESOR decidía
lo mismo que SOLO_PLATAFORMA salvo en `/api/plataforma/**` y su caja. Desde la decisión 180 la columna es la sesión
solo-profesor, que ya abre sesión: `SesionSoloProfesorAuthorizationManager` (envuelve las reglas de URL) la deja
pasar solo en su caja, en `PROFESOR_SESION_180` (`GET/HEAD /api/auth/roles`, `/api/auth/user`,
`/api/auth/organizaciones`, `/api/auth/plataforma`, `/api/auth/permisos`; `POST /api/auth/organizacion`; desde la decisión 419, `GET`/`HEAD`/`PUT /api/panel/mi-perfil`) y donde pasa el anónimo; el resto, `DENIEGA` ya en la
URL. Casillas cambiadas: `GET/HEAD /api/auth/roles` y `/api/auth/user`, `DENIEGA` → `PERMITE` (su `@PreAuthorize`
admite `ROLE_PROFESOR`); ninguna otra columna cambia. Desde la entrega 6-1,
RESPONSABLE_SEDE gestiona alumnos, grupos y turnos de sus sedes: `ALCANCE` en las rutas por id (`@acceso.alumnoEnSede`,
`grupoEnSede`, `turnoEnSede`, `alumnoComoFamiliaOSede`, que nunca activan la rama de profesor) y `PERMITE` solo en los
listados y altas que filtra o comprueba el servicio (`RESPONSABLE_SEDE_FILTRADO_EN_SERVICIO`). Lo comprueba
`rolesNuevosSoloPasanPorAlcanceOPorUnFiltroDeclarado`. RESPONSABLE_SEDE solo no abre sesión (`RolMembresia.abreSesion`, D6-15).
Las columnas nuevas van al final; la 6-1 no cambió ninguna casilla de las otras seis columnas.
Desviación anotada del plan (§3.1): `GET /api/grupos/{grupoId}/alumnos/{alumnoId}/turnos` solo exige
`@acceso.alumnoComoFamiliaOSede(#alumnoId)` (no también `grupoEnSede`): por D6-16 el responsable lee todos los grupos
(y sus turnos) de un alumno de su alcance, también los de otras sedes; la expresión de la familia no cambia.

Entrega 6-2 (preinscripciones y convocatorias, §3.3, D6-7 y D6-8): 29 casillas nuevas, todas en la columna
RESPONSABLE_SEDE (las otras seis no cambian; plantillas, `DELETE /api/preinscripciones/{referencia}` y las rutas
públicas siguen igual, también sus anomalías).
- `ALCANCE` (17): `@acceso.preinscripcionEnSede(#referencia, …)` en el detalle, `documento-firmado`, `firma` (GET y
  HEAD), `cancelar`, `finalizar`, `reenviar*` y `PUT …/turnos` (por el grupo de la solicitud);
  `@acceso.alumnoConvocatoriaEnSede(#alumnoConvocatoriaId,'EDITAR')` en `PUT /api/convocatorias/alumno/{…}` (pago del
  examen, sede principal del alumno, D6-3); `@acceso.alumnoEnSede(#alumnoId,'EDITAR')` en `POST/DELETE
  /api/alumnos/{convocatoriaId}/alumno/{alumnoId}`; `@acceso.alumnoComoFamiliaOSede` en
  `GET/HEAD /api/convocatorias/alumnos/{alumnoId}` (la familia, igual que antes).
- `PERMITE` declarado (12, GET y HEAD): `/api/preinscripciones` (el servicio añade `preinscripcionesDeSusSedes`),
  `/api/convocatorias` y `/{id}` (comunes a la escuela, D6-8), `/{id}/alumnos`, `/{id}/reporte` e `/{id}/informe-pdf`
  (solo sus alumnos, D9). Crear y borrar convocatorias y `actualizar-grados` siguen en `DENIEGA`.
En el servicio, además: `PUT …/turnos` y `finalizar` exigen que todos los turnos sean de sus sedes; vincular exige
una ficha de su sede principal y nunca cambia el email de una ficha con cuenta (403); vincular no quita grupos ni
turnos de otras sedes; los candidatos (`alumnosCoincidentes`) son solo los que puede vincular (su sede principal). D6-7
(todos los turnos de la misma sede) se aplica al alta pública y a `PUT …/turnos` para todos los roles.

Entrega 6-3 (tesorería por sede, §3.4, D4, D6-3, D6-9 a D6-13, D6-17): 39 casillas nuevas, todas en la columna
RESPONSABLE_SEDE (las otras seis no cambian: `diff` vacío de las columnas 1-7 y 9).
- `ALCANCE` (14): `@acceso.alumnoEnSede(#alumnoId,'EDITAR')` (sede principal, D6-3) en `GET/HEAD
  /api/productos-alumno/alumno/{alumnoId}` y en los cargos sueltos (`POST …/alumno/{alumnoId}/producto/{productoId}`
  y `/deporte/{deporte}`, `…/{alumnoId}/reservar-plaza`, `-deporte`, `…/{alumnoId}/renovar-licencia`,
  `…/mensualidades/individual`, `-deporte` y `…/licencias/individual`, con `alumnoId` como parámetro);
  `@acceso.productoAlumnoEnSede(#id,'EDITAR')` (sede del cargo, D6-9) en `PUT/DELETE /api/productos-alumno/{id}` (el
  `DELETE`, solo del propietario desde la 6b-2c);
  `@acceso.alumnoEnSede(#id,'EDITAR')` en `PUT /api/alumnos/{id}/deportes/{deporte}/tipo-tarifa` y `cuantia-tarifa`.
- `PERMITE` declarado (25): `GET/HEAD /api/tesoreria/resumen`, `/movimientos`, `/export/csv`, `/export/pdf` (el
  servicio filtra por la sede del cargo; `sedeId` de otra sede → 403) y `/anios-disponibles` (solo años);
  `GET/HEAD /api/productos`, `/todos`, `/{id}` y `/api/catalogo` (catálogo común en lectura, con tarifas, D6-11);
  `GET/HEAD /api/informes/deudas`, `/deudas/csv` (deudas de sus sedes) y `/listado-mensualidad-mensual` (alumnos de su
  sede principal), D6-13; `POST /api/tesoreria/certificados-cobros` (cada alumno de su sede principal, 403 si no).
- Siguen en `DENIEGA`: las generaciones masivas (`mensualidades/general`, `/deporte`, `/multi-deporte`,
  `licencias/general`, D6-10), crear, editar y borrar productos del catálogo
  (también la marca vendible por el profesor) y el resto de `/api/informes/**`.
En el servicio, además: revertir un cobro sigue siendo solo de `ROLE_ADMIN`; el responsable no borra un cargo cobrado
(403, D6-22) y en uno cobrado solo cambia las notas (403, D6-20); en una sede inactiva no se crean cargos (400, todos
los roles) y los existentes se cobran (D6-17); las masivas saltan a esos alumnos e informan de cuántos (D6-23);
ninguna ruta de tesorería cambia emails de cuentas.

Entrega 6-4 (tarifa por sede, D6-30 y D6-31): 4 líneas nuevas (`GET`, `HEAD`, `POST /api/tarifas-sede` y
`DELETE /api/tarifas-sede/{id}`); ninguna casilla de las rutas existentes cambia.
- PROPIETARIO y GESTOR: `PERMITE` en las cuatro.
- RESPONSABLE_SEDE: `PERMITE` declarado en `GET/HEAD /api/tarifas-sede` (el servicio devuelve solo las filas de sus
  sedes); `DENIEGA` en `POST` y `DELETE` (no edita el catálogo, D6-11 y D6-14).
- FAMILIA, PROFESOR, SOLO_PLATAFORMA y ANONIMO: `DENIEGA` en las cuatro.

Pieza 6b-2 (caja de sede, D4, decisiones 1 a 5 y 69): 21 líneas nuevas bajo `/api/caja`; ninguna casilla de las rutas
existentes cambia (la puerta de convocatoria y el `PUT` del cargo siguen igual para todos los roles).
- PROFESOR, solo sus rutas `/api/caja/profesor/**` (regla de URL `ROLE_PROFESOR`; el resto de roles, `DENIEGA`, también
  PROPIETARIO y GESTOR, que cobran por el `PUT` del cargo): `PERMITE` declarado en `GET/HEAD …/cargos-pendientes`, `…/productos` (lista blanca de productos vendibles) y
  `…/cobros-pendientes-entrega` (el servicio filtra por sus grupos y por sus cobros; filas y solo sus propios totales);
  `ALCANCE` en `POST …/cargos/{cargoId}/cobrar` (`@acceso.cargoDeMisGrupos`, el alumno del cargo está en sus grupos) y
  `POST …/cobros/{cobroId}/deshacer` (`@acceso.cobroPropioDelProfesor`, lo cobró él) y
  `POST …/alumnos/{alumnoId}/productos/{productoId}/cobrar` (`@acceso.alumnoDeMisGrupos`, apuntar y cobrar un producto sin efectos).
- Caja de una sede `/api/caja/sedes/{sedeId}/…` (`resumen`, `pendiente-entrega`, `entregas` GET y POST, `movimientos`
  GET y POST): PROPIETARIO y GESTOR `PERMITE`; RESPONSABLE_SEDE `ALCANCE` (`@acceso.cajaDeSede`, una de sus sedes);
  el resto, `DENIEGA`.
- `POST /api/caja/entregas/{entregaId}/anular` y `/api/caja/movimientos/{movimientoId}/anular`: solo PROPIETARIO.
- Cualquier otra ruta bajo `/api/caja` queda en `denyAll` en la regla de URL.

Pieza 6b-2c (cargos cancelados): 2 líneas nuevas y 2 casillas cambiadas.
- `POST /api/productos-alumno/{id}/cancelar` y `/{id}/reactivar`: PROPIETARIO y GESTOR `PERMITE`; RESPONSABLE_SEDE
  `ALCANCE` (`@acceso.productoAlumnoEnSede(#id,'EDITAR')`, la sede del cargo; en la regla de URL del responsable); el
  resto, `DENIEGA` (también el profesor, que solo cancela su venta al deshacer su cobro con NO_HUBO_VENTA).
- `DELETE /api/productos-alumno/{id}` (cambio DELIBERADO, decisión del propietario): solo PROPIETARIO
  (`hasAuthority('ROLE_ADMIN')`; fuera de la regla de URL del responsable). GESTOR `PERMITE` → `DENIEGA` y
  RESPONSABLE_SEDE `ALCANCE` → `DENIEGA`. El servicio, además, solo borra cargos sin ninguna fila en `cobro` (409).
- `POST /api/caja/profesor/cobros/{cobroId}/deshacer`: misma casilla; acepta un cuerpo opcional `{motivo}`.

Pieza 6b-3b-1 («Mi caja» del profesor, decisiones 180 a 182): 2 líneas nuevas; ninguna casilla de las rutas existentes
cambia.
- `GET/HEAD /api/caja/profesor/alumnos`: PROFESOR `PERMITE` declarado (`hasAuthority('ROLE_PROFESOR')`, regla de URL
  `ROLE_PROFESOR` de `/api/caja/profesor/**`; el servicio devuelve solo los alumnos activos de sus grupos en la escuela
  activa, sin datos sensibles); el resto de roles, `DENIEGA` (también PROPIETARIO, GESTOR y RESPONSABLE_SEDE).

Pieza 6b-3c (decisión 185): 2 líneas nuevas; ninguna casilla existente cambia.
- `PATCH /api/productos/{id}/vendible-profesor` y `PATCH /api/productos/vendible-profesor`: PROPIETARIO y GESTOR
  `PERMITE` (regla de URL `PATCH /api/productos/**` + `@PreAuthorize` como el PUT); el resto, `DENIEGA` (también
  RESPONSABLE_SEDE y PROFESOR).

Pieza 6c-2 (solicitudes al propietario, fase3-6c-solicitudes.md §7.2): 7 líneas nuevas bajo `/api/solicitudes`; ninguna
casilla existente cambia. Regla de URL nueva `/api/solicitudes/**` para ADMIN, MANAGER y RESPONSABLE_SEDE, fuera de la
lista blanca de la sesión solo-profesor.
- `GET/HEAD /api/solicitudes?segmento=` y `GET/HEAD /api/solicitudes/contador`: PROPIETARIO y GESTOR `PERMITE`;
  RESPONSABLE_SEDE `PERMITE` declarado en `RESPONSABLE_SEDE_FILTRADO_EN_SERVICIO` (el servicio le da las suyas y los
  encargos de sus sedes).
- `POST /api/solicitudes`: GESTOR `PERMITE`; RESPONSABLE_SEDE `PERMITE` declarado (el servicio exige que el cobro, el
  cargo, la entrega o el movimiento sea de sus sedes: 403); PROPIETARIO `PERMITE` en la seguridad, pero el servicio
  responde 400 (lo hace directo).
- `POST /api/solicitudes/{id}/retirar`: PROPIETARIO, GESTOR y RESPONSABLE_SEDE `PERMITE` (declarado para R); el
  servicio solo deja retirar a quien la pidió (403).
- `POST /api/solicitudes/{id}/denegar`: solo PROPIETARIO (`hasAuthority('ROLE_ADMIN')`).
- FAMILIA, PROFESOR, SOLO_PLATAFORMA y ANONIMO: `DENIEGA` en las siete.

Pieza 6c-3 (aceptar, fase3-6c-plan.md §4): 1 línea nueva; ninguna casilla existente cambia.
- `POST /api/solicitudes/{id}/aceptar`: solo PROPIETARIO (`hasAuthority('ROLE_ADMIN')`; el servicio lo vuelve a
  exigir); el resto, `DENIEGA` (también GESTOR, RESPONSABLE_SEDE y la sesión solo-profesor, fuera de su lista blanca).

Pieza 6c-5 (encargos del profesor, fase3-6c-plan.md §4b): 10 líneas nuevas; ninguna casilla existente cambia ni la
regla de URL. Las del profesor van bajo `/api/caja/profesor/**` (su lista blanca, declaradas en `PROFESOR_CAJA_6B2`).
- `GET/HEAD /api/caja/profesor/productos-encargables` y `GET/HEAD /api/caja/profesor/solicitudes`: PROFESOR `PERMITE`
  declarado (`hasAuthority('ROLE_PROFESOR')`; el catálogo de la escuela activa y, en sus solicitudes, solo las que pidió
  él).
- `POST /api/caja/profesor/alumnos/{alumnoId}/encargos`: PROFESOR `ALCANCE` (`@acceso.alumnoDeMisGrupos`).
- `POST /api/caja/profesor/solicitudes/{id}/retirar` y `/entregado`: PROFESOR `PERMITE` declarado
  (`hasAuthority('ROLE_PROFESOR')`; el servicio exige, con la fila bloqueada, que la pidió él: 403).
- El resto de roles, `DENIEGA` en esas siete (también PROPIETARIO, GESTOR y RESPONSABLE_SEDE).
- `POST /api/solicitudes/{id}/encargado`, `/recibido` y `/rechazar`: PROPIETARIO y GESTOR `PERMITE`; RESPONSABLE_SEDE
  `ALCANCE` (`@acceso.solicitudEnSede`, la sede del encargo; el servicio lo vuelve a exigir); FAMILIA, PROFESOR,
  SOLO_PLATAFORMA y ANONIMO, `DENIEGA`.

Pieza 6c-6 (devoluciones enlazadas, fase3-6c-plan.md §4c): 2 líneas nuevas; ninguna casilla existente cambia ni la
regla de URL. El `cobroId` opcional de `POST /api/caja/sedes/{sedeId}/movimientos` no cambia quién puede llamar.
- `POST /api/solicitudes/{id}/devolucion`: PROPIETARIO y GESTOR `PERMITE`; RESPONSABLE_SEDE `ALCANCE`
  (`@acceso.solicitudEnSede`, la sede del encargo; el servicio exige además que el cobro sea de sus sedes, porque la
  devolución sale en la caja del cobro: 403); FAMILIA, PROFESOR (fuera de su lista blanca), SOLO_PLATAFORMA y
  ANONIMO, `DENIEGA`.
- `POST /api/caja/profesor/solicitudes/{id}/devolucion`: PROFESOR `PERMITE` declarado en `PROFESOR_CAJA_6B2`
  (`hasAuthority('ROLE_PROFESOR')`; el servicio exige, con la fila bloqueada, que lo pidió él (403) y que el cobro es
  suyo y sin entregar (409)); el resto de roles, `DENIEGA`.

Pieza 6c-4 (pedir deshacer un cobro ya entregado, fase3-6c-plan.md §4d): 3 líneas nuevas; ninguna casilla existente
cambia ni la regla de URL. Van bajo `/api/caja/profesor/**` (su lista blanca, declaradas en `PROFESOR_CAJA_6B2`).
- `GET/HEAD /api/caja/profesor/cobros-entregados-recientes`: PROFESOR `PERMITE` declarado
  (`hasAuthority('ROLE_PROFESOR')`; el servicio devuelve solo los cobros que cobró él, D6c-14).
- `POST /api/caja/profesor/cobros/{cobroId}/pedir-deshacer`: PROFESOR `ALCANCE` (`@acceso.cobroPropioDelProfesor`; el
  servicio exige además la entrega ACTIVA y lo demás que la 6c-3 revalida al aceptar: 409).
- El resto de roles, `DENIEGA` en las tres (también PROPIETARIO, GESTOR y RESPONSABLE_SEDE). La aceptación va por
  `POST /api/solicitudes/{id}/aceptar` (6c-3) y la retirada por `POST /api/caja/profesor/solicitudes/{id}/retirar`
  (6c-5).

Piezas 6c-7, 6c-8 y 6c-9 (pantallas): sin rutas nuevas; la matriz no cambia. La 6c-8 y la 6c-9 solo añaden campos de
lectura a respuestas que ya existían (`estadoCobro` de la solicitud, `sedes` del alumno de sus grupos y `devuelto` de los
cargos de la ficha, `GET /api/productos-alumno/alumno/{alumnoId}`, este solo si es cierto).

Cierre de la entrega 6c (20/10/2026): 23 líneas nuevas en `matriz-permisos.txt`, todas con su nota arriba y cotejadas
con el registro.
- Bajo `/api/solicitudes` (12): `GET`/`HEAD /api/solicitudes`, `POST /api/solicitudes`, `GET`/`HEAD
  /api/solicitudes/contador` y `POST /api/solicitudes/{id}/` `retirar` y `denegar` (6c-2); `aceptar` (6c-3);
  `encargado`, `recibido` y `rechazar` (6c-5); `devolucion` (6c-6).
- Bajo `/api/caja/profesor` (11): `GET`/`HEAD` `productos-encargables` y `solicitudes`, `POST alumnos/{alumnoId}/encargos`
  y `POST solicitudes/{id}/` `retirar` y `entregado` (6c-5); `POST solicitudes/{id}/devolucion` (6c-6); `GET`/`HEAD`
  `cobros-entregados-recientes` y `POST cobros/{cobroId}/pedir-deshacer` (6c-4).

Arreglos tras la 6c: 2 líneas nuevas, `GET`/`HEAD /api/auth/plataforma` (D/P/P/P/P/P/P), ninguna casilla existente
cambia. Dice `{ "adminPlataforma": true|false }` a cualquier sesión, con la autoridad que exige `/api/plataforma/**`
(`ROLE_ADMIN_PLATAFORMA`); sin sesión, 401. El frontend lo pregunta aquí en vez de sondear `/api/plataforma/errores`,
que dejaba un 403 en el registro (y en «Errores de plataforma») por cada carga de la gestión. Va en la lista blanca de
la sesión solo-profesor (solo `GET`; HEAD cuenta como GET) y en `PROFESOR_SESION_180`. Solo lee la sesión: sin
consultas ni datos de escuela. `/api/auth/user` no servía: SOLO_PLATAFORMA recibe 403 allí (anomalía 12). Lo prueba
`SesionAdminPlataformaIntegrationTest`.

Pieza E7-1 (el profesor con sus grupos, fase3-e7-profesor.md §6.2, D7-9 a D7-13): 6 líneas nuevas bajo
`/api/profesor`; ninguna casilla existente cambia. Regla de URL nueva `/api/profesor/**` → `ROLE_PROFESOR` (tras el
bloque de `/api/caja`) y una entrada `/api/profesor/**` en la lista blanca de la sesión solo-profesor; las líneas se
declaran en `PROFESOR_E7` de `MatrizPermisosTest` y la condición `listaBlanca` acepta el prefijo. Ninguna ruta de
gestión se abre al profesor. Lo prueba `ProfesorGruposIntegrationTest`.
- `GET/HEAD /api/profesor/grupos`: PROFESOR `PERMITE` declarado (`hasAuthority('ROLE_PROFESOR')`; hasta la E8-1,
  además `and !hasAnyAuthority('ROLE_ADMIN', 'ROLE_MANAGER')`; el servicio devuelve solo sus grupos, `alcance.grupos()`,
  con sede, su rol, disciplina y nº de alumnos activos).
- `GET/HEAD /api/profesor/grupos/{grupoId}/alumnos`: PROFESOR `ALCANCE` (`@acceso.grupoDeMisGrupos`, solo la rama de
  profesor; un grupo ajeno, de otra escuela o inexistente da 403). Alumnos activos con sus deportes, grado, fecha de
  grado y apto.
- `GET/HEAD /api/profesor/alumnos/{alumnoId}`: PROFESOR `ALCANCE` (`@acceso.alumnoDeMisGrupos`; fuera de sus grupos,
  403; de baja, 404). Ficha reducida: edad, grupos que comparte, teléfonos del alumno y de los tutores, deportes con
  grado, fecha, apto, `admitePases` y `pideRojoBordado`; nunca NIF, email, dirección, observaciones, tarifa ni cobros.
- El resto de roles, `DENIEGA` en las seis (también PROPIETARIO y GESTOR, que tienen las de gestión, D7-10, y
  RESPONSABLE_SEDE). Las cuentas mixtas F+Pr y R+Pr las usan limitadas a sus grupos: las sedes del responsable no abren
  nada aquí (D7-11).
- Desde la E8-1 (decisión 217, D8-15, corrige D7-10) también las usan P+Pr y G+Pr, limitadas a sus grupos de
  `asignacion_profesor`: su alcance total no abre ningún otro grupo ni alumno, y sin asignaciones ven la lista vacía.
  La matriz no cambia: las columnas PROPIETARIO y GESTOR son sesiones sin `ROLE_PROFESOR` y siguen `DENIEGA` en todas
  las rutas del profesor. Las rutas con alumno de `/api/profesor/**` pasan de `@acceso.alumnoDeMisGrupos` (que sigue en
  la caja del profesor, sin cambios) a `@acceso.alumnoDeMisGruposAsignados`. Lo prueba
  `MisGruposGestionIntegrationTest`.

Pieza E7-2 (salud a petición y hoja de asistencia, fase3-e7-profesor.md D7-14 y D7-15): 4 líneas nuevas bajo
`/api/profesor`; ninguna casilla existente cambia ni la regla de URL (la de `/api/profesor/**` de la E7-1). Declaradas
en `PROFESOR_E7`; lo prueba `ProfesorSaludAsistenciaIntegrationTest`.
- `GET/HEAD /api/profesor/alumnos/{alumnoId}/salud`: PROFESOR `ALCANCE` (`@acceso.alumnoDeMisGrupos`; fuera de sus
  grupos, de otra escuela o inexistente, 403; de baja, 404). Mismo DTO que la salud de gestión, `Cache-Control:
  no-store`; cada lectura deja un evento en `auditoria_evento` (módulo `salud`, recurso = alumno, usuario = el profesor,
  ruta del profesor) en la misma transacción, y el filtro HTTP no la duplica. Sin `PUT`.
- `GET/HEAD /api/profesor/grupos/{grupoId}/asistencia?year&month`: PROFESOR `ALCANCE` (`@acceso.grupoDeMisGrupos`;
  grupo ajeno, 403; año o mes no válidos, 400). El PDF de siempre con los turnos de ese grupo por id y solo sus alumnos
  activos; sin datos de salud. El PDF de gestión (`/api/informes/asistencia`) no cambia.
- El resto de roles, `DENIEGA` en las cuatro (PROPIETARIO y GESTOR usan las de gestión, D7-10).

Pieza E7-3 (apto, fecha de grado y pases del profesor, fase3-e7-profesor.md decisión 207, D7-16 a D7-18): 4 líneas
nuevas bajo `/api/profesor/alumnos/{alumnoId}/deportes/{deporte}/`, ninguna `GET` (sin `HEAD`); ninguna casilla
existente cambia ni la regla de URL. Declaradas en `PROFESOR_E7`; lo prueba `ProfesorGradosIntegrationTest`.
- `PUT .../apto`, `PUT .../fecha-grado`, `POST .../pase-examen` y `POST .../pase-recompensa`: PROFESOR `ALCANCE`
  (`@acceso.alumnoDeMisGrupos`; además, en el servicio, el deporte debe ser de la disciplina de un grupo que comparte
  con el alumno: si no, 403; de baja, 404). Llaman a los mismos servicios que gestión (mismos 400 y mensajes); el pase
  crea el cargo pendiente sin cambiar el grado y da 409 si ya hay un pase pendiente de cobro en ese deporte (D7-17,
  con la fila de `alumno_deporte` bloqueada). Cada acción queda en el registro (módulo `profesor`, solo ids).
- No hay `PUT /api/profesor/.../grado` (decisión 207): el cambio de grado directo sigue siendo solo de gestión y
  `DENIEGA` para PROFESOR.
- El resto de roles, `DENIEGA` en las cuatro (PROPIETARIO y GESTOR usan las de gestión, D7-10).

Foto de los alumnos en Mis grupos: 2 líneas nuevas bajo `/api/profesor`; ninguna casilla existente cambia ni la regla
de URL (la de `/api/profesor/**` de la E7-1). Declaradas en `PROFESOR_E7`; lo prueba
`ProfesorFotoAlumnoIntegrationTest`.
- `GET/HEAD /api/profesor/alumnos/{alumnoId}/imagen?w=`: PROFESOR `ALCANCE` (`@acceso.alumnoDeMisGruposAsignados`,
  también en el servicio; fuera de sus grupos, de otra escuela o inexistente, 403; de baja, sin foto, sin fichero o con
  un tipo que no sea una foto raster, 404). Nunca redirige: `/imagenes/alumnos/**` es solo de gestión.
  `Cache-Control: private`. Una foto servida no deja fila en `auditoria_evento` ni se copia en memoria; lo que no se
  sirve sí se apunta. La lista de un grupo lleva solo `fotoId`.
- El resto de roles, `DENIEGA` en las dos. `GET/HEAD /api/alumnos/{alumnoId}/imagen` sigue `DENIEGA` para PROFESOR.

Pieza E7-4 (asignación de profesores, fase3-e7-profesor.md decisión 208, D7-19 a D7-21): 4 líneas nuevas de gestión
bajo `/api/grupos/{grupoId}/profesores` (`GrupoProfesoresController`); ninguna casilla existente cambia. Ya caían en la
regla `/api/grupos/**` (ADMIN y MANAGER) y ningún patrón del responsable las alcanza; aun así llevan una regla de URL
explícita antes de las del responsable de sede, para que un patrón suyo futuro no las abra. No se declaran en ningún
mapa de `MatrizPermisosTest`: PROFESOR y RESPONSABLE_SEDE son `DENIEGA`. Lo prueba `AsignacionProfesoresIntegrationTest`.
- `GET/HEAD /api/grupos/{grupoId}/profesores`, `POST /api/grupos/{grupoId}/profesores` `{email, rol}` y
  `DELETE /api/grupos/{grupoId}/profesores/{usuarioId}`: GESTOR y PROPIETARIO `PERMITE`
  (`hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER')`). El grupo se lee acotado por escuela (de otra escuela o inexistente,
  404) y `asignacion_profesor` y `membresia` se consultan y escriben con `organizacion_id` explícito. El alta crea la
  membresía PROFESOR si falta (desactivada: 409); quitar no la borra. Cada cambio queda en el registro (módulo
  `profesor`, solo ids).
- El resto de roles, `DENIEGA` en las cuatro: RESPONSABLE_SEDE hasta la E9, PROFESOR (fuera de su lista blanca) y
  FAMILIA.

Pieza E7-7a (logo de la escuela, fase3-e7-profesor.md decisiones 211 y 212): 4 líneas nuevas bajo
`/api/plataforma/escuelas/{organizacionId}/logo` (`PlataformaController`); ninguna casilla existente cambia. Caen en
la regla `/api/plataforma/**` (`ROLE_ADMIN_PLATAFORMA`) y el controlador lleva el mismo `@PreAuthorize` a nivel de
clase; fuera de la lista blanca de la sesión solo-profesor. Lo prueba `LogoEscuelaIntegrationTest`.
- `GET/HEAD` (el PNG subido, para previsualizar), `PUT` (multipart `archivo`: PNG, JPG o SVG validado por contenido,
  hasta 1 MB) y `DELETE`: SOLO_PLATAFORMA `PERMITE`. Es la única escritura del superadmin dentro de una escuela: se
  hace con la escuela destino explícita (transacción y sesión propias) y queda en el registro de acciones de ESA
  escuela (módulo `plataforma`, imagen y escuela por id, sin el nombre del fichero; D3). Moiskimdo (marca heredada):
  409.
- El resto de roles, `DENIEGA` en las cuatro, también el propietario de la escuela.
- `GET /api/plataforma/escuelas` (línea existente, sin cambio de permisos) devuelve además `tieneLogo` y
  `marcaHeredada`.

Pieza E8-1 (permisos de la sesión, fase3-e8-miembros.md D8-14): 2 líneas nuevas, `GET`/`HEAD /api/auth/permisos`
(`PermisosSesionController`), ninguna casilla existente cambia. ANONIMO `DENIEGA` (401) y RESPONSABLE_SEDE `DENIEGA`
(como `/api/auth/roles`: el responsable solo no abre sesión); FAMILIA, GESTOR, PROPIETARIO, SOLO_PLATAFORMA y
PROFESOR `PERMITE` (`@PreAuthorize` de `/api/auth/roles` más `hasAuthority('ROLE_ADMIN_PLATAFORMA')`). Sin regla de URL
propia (cae en `authenticated()`); en la lista blanca de la sesión solo-profesor (solo `GET`; HEAD cuenta como GET) y
en `PROFESOR_SESION_180`. Devuelve `{roles, esAdminPlataforma, sedes[{id, nombre, activa}], variasSedes, tieneGrupos,
capacidades}`: en la sesión solo-profesor (también R+Pr) roles `[PROFESOR]`, sin las sedes del responsable, con
`MIS_GRUPOS` y `MI_CAJA`; SOLO_PLATAFORMA, roles, sedes y capacidades vacíos. Como todo `/api/auth/**`, no se audita.
Lo prueba `PermisosSesionIntegrationTest`.

Pieza E8-2 (API de sedes, fase3-e8-miembros.md D8-1 y D8-2): 7 líneas nuevas bajo `/api/sedes` (`SedeController`):
`GET`/`HEAD /api/sedes`, `POST /api/sedes`, `GET`/`HEAD /api/sedes/{id}`, `PUT /api/sedes/{id}` y
`PUT /api/sedes/{id}/activa`; ninguna casilla existente cambia. GESTOR y PROPIETARIO `PERMITE`; el resto `DENIEGA`:
RESPONSABLE_SEDE hasta la E9, PROFESOR (fuera de su lista blanca), FAMILIA, SOLO_PLATAFORMA y ANONIMO. Regla de URL
propia `/api/sedes`, `/api/sedes/**` (`hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER')`, antes de las del responsable de
sede) y el mismo `@PreAuthorize` en cada método. Sin `DELETE`. Sede de otra escuela: 404; nombre repetido en la
escuela y desactivar la última activa: 409. Las tres escrituras registran (módulo `sedes`, solo ids; también el `PUT`
que no cambia nada, con `sinCambios=SI`) y están en `EscrituraConRegistroPropio`; el alta y la edición, en
`CLAVES_REDACTADAS_POR_RUTA`. Lo prueban `SedesApiIntegrationTest` y `RegistroUnicoProfesorIntegrationTest`.

Pieza E8-3 (API de miembros, fase3-e8-miembros.md D8-1 y D8-4 a D8-11): 9 líneas nuevas bajo `/api/miembros`
(`MiembroController`): `GET`/`HEAD /api/miembros`, `POST /api/miembros`, `GET`/`HEAD /api/miembros/{usuarioId}`,
`PUT` y `DELETE /api/miembros/{usuarioId}/roles/{rol}`, `PUT /api/miembros/{usuarioId}/sedes` y
`PUT /api/miembros/{usuarioId}/grupos`; ninguna casilla existente cambia. GESTOR y PROPIETARIO `PERMITE`; el resto
`DENIEGA`: RESPONSABLE_SEDE hasta la E9, PROFESOR (fuera de su lista blanca), FAMILIA, SOLO_PLATAFORMA y ANONIMO. Regla
de URL propia `/api/miembros`, `/api/miembros/**` (`hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER')`, junto a la de
`/api/sedes`) y el mismo `@PreAuthorize` en cada método. La D8 (solo el propietario da o quita PROPIETARIO y
ADMINISTRADOR, 403 al gestor) y el último propietario (409, decisión 221) los aplica el servicio, no la URL: `PERMITE` en GESTOR solo
dice que la petición llega. Cuenta de otra escuela: 404; sedes y grupos de otra escuela: 400 y 404. Registro explícito
(módulo `miembros` y, las asignaciones, `profesor`; solo ids; sin cambios, con `sinCambios=SI`): las cinco escrituras
en `EscrituraConRegistroPropio`, una fila por escritura. `/api/miembros` (`email`, `cargo`, `nombre`, `apellidos`) y
`/api/miembros/{id}/roles/{rol}` (`cargo`), en `CLAVES_REDACTADAS_POR_RUTA`; el parámetro `q` de `GET /api/miembros`,
en `PARAMETROS_REDACTADOS_POR_RUTA` (la búsqueda no queda en `query_params_json`). Lo prueban
`MiembrosApiIntegrationTest` y `RegistroUnicoProfesorIntegrationTest`.

Pieza E8-4 (invitaciones por correo, fase3-e8-miembros.md D8-13): 3 líneas nuevas; ninguna casilla existente cambia.
- `POST /api/miembros/{usuarioId}/invitacion` (`MiembroController#reenviarInvitacion`): como el resto de
  `/api/miembros/**`, GESTOR y PROPIETARIO `PERMITE` y el resto `DENIEGA` (misma regla de URL y `@PreAuthorize`). En el
  servicio: cuenta que no es de la escuela, 404; ya no pendiente, 409; un gestor con una invitación cuyos roles en la
  escuela son solo PROPIETARIO o ADMINISTRADOR, 403 (D8-8). Todo 2xx registra `MIEMBROS INVITACION_REENVIADA` y está en
  `EscrituraConRegistroPropio` (`MIEMBRO_INVITACION`).
- `POST /api/auth/invitacion/aceptar` (`AuthenticationController#aceptarInvitacion`): ruta pública (`permitAll`, junto a
  `/api/auth/password/reset`), todas las columnas `PERMITE` (la sesión solo-profesor la pasa por pública, sin entrar en
  su lista blanca). Token y contraseña en el cuerpo; 400 con el enlace caducado o usado; si vale, abre sesión con la
  cookie `jwt`. Como todo `/api/auth/**`, no se audita.
- `POST /api/auth/invitacion/datos` (`AuthenticationController#datosInvitacion`): igual de pública (todas las columnas
  `PERMITE`, no se audita); el token va en el cuerpo, nunca en la URL. Devuelve solo `{email, nombre, escuela}` de una
  invitación vigente; caducada, usada o desconocida, 400.
- `POST /api/miembros` (línea existente, sin cambio de permisos): sin cuenta y con `nombre` y `apellidos`, crea la
  invitación (registro `MIEMBROS MIEMBRO_INVITADO`). `GET /api/miembros`, `GET /api/miembros/{usuarioId}` y
  `GET`/`POST /api/grupos/{grupoId}/profesores` (líneas existentes) devuelven además `invitacionPendiente`.
Lo prueban `InvitacionesIntegrationTest` y `RegistroUnicoProfesorIntegrationTest`.

Decisión 389 (cancelar invitación): 1 línea nueva; ninguna casilla existente cambia.
- `DELETE /api/miembros/{usuarioId}/invitacion` (`MiembroController#cancelarInvitacion`): como el resto de
  `/api/miembros/**`, GESTOR y PROPIETARIO `PERMITE` y el resto `DENIEGA` (misma regla de URL y `@PreAuthorize`). Sin
  cuerpo; responde 200 con `{cuentaBorrada}`, nunca la ficha, porque la cuenta puede ya no existir. En el servicio:
  cuenta que no es de la escuela, 404; sin rol activo, ya aceptada o último propietario, 409; un gestor sobre una cuenta
  con CUALQUIER rol activo PROPIETARIO o ADMINISTRADOR, 403 (más estricto que reenviar: aquí se retiran todos). Todo 2xx
  registra `MIEMBROS INVITACION_CANCELADA usuario=#id cuentaBorrada=SI|NO` (acción `DELETE`) y está en
  `EscrituraConRegistroPropio` (`MIEMBRO_INVITACION_CANCELAR`). El aviso por correo sale tras el commit.
Lo prueban `CancelarInvitacionIntegrationTest` y `RegistroUnicoProfesorIntegrationTest`.

> **Retirado** en la #153 (V31_13, decisión 335): estos endpoints, el campo `disenoNuevo` de `GET /api/auth/permisos` y sus acciones de registro ya no existen. Se conserva como histórico.

Pieza 8b-I (interruptor del diseño nuevo, fase3-e8b-plan.md §3): 5 líneas nuevas bajo `/api/panel`
(`DisenoPanelController`); ninguna casilla existente cambia. Regla de URL propia `/api/panel`, `/api/panel/**`
(`hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER')`, junto a la de `/api/miembros`; fuera de la lista blanca de la sesión
solo-profesor) y `@PreAuthorize` por método. Todo con la escuela activa de la sesión.
- `GET`/`HEAD /api/panel/diseno-nuevo` (`#listar`): solo PROPIETARIO `PERMITE` (`hasAuthority('ROLE_ADMIN')`); el
  gestor, 403. Devuelve `{porDefecto, usuarios[{usuarioId, permitido, activo}]}` de la gestión activa de la escuela
  (PROPIETARIO o ADMINISTRADOR, `organizacion_id` explícito), solo ids y booleanos.
- `PUT /api/panel/diseno-nuevo/{usuarioId}` (`#cambiarPermiso`, `{permitido}`): solo PROPIETARIO `PERMITE`. Cuenta de
  otra escuela o inexistente, 404; sin gestión activa en la escuela (familia, profesor), 400. Al darlo, queda activo.
- `PUT /api/panel/diseno-nuevo/por-defecto` (`#cambiarPorDefecto`, `{nuevo}`): solo PROPIETARIO `PERMITE`; clave
  `panel.diseno_por_defecto` de `configuracion_organizacion`. Oculto en la pantalla hasta R5 (decisión 258).
- `PUT /api/panel/mi-diseno` (`#cambiarMiDiseno`, `{activo}`): GESTOR y PROPIETARIO `PERMITE`; el servicio responde 403
  sin permiso propio (ni fila permitida ni por defecto NUEVO): `PERMITE` solo dice que la petición llega.
- El resto de columnas (ANONIMO, FAMILIA, SOLO_PLATAFORMA, RESPONSABLE_SEDE hasta la E9 y PROFESOR), `DENIEGA`.
Las tres escrituras registran (módulo `panel`: `DISENO_PERMITIR`, `DISENO_QUITAR`, `DISENO_ACTIVAR`,
`DISENO_DESACTIVAR` y `DISENO_POR_DEFECTO`; solo `usuario=#id`, `nuevo` y `sinCambios`, nunca email, nombre ni cargo),
también la que no cambia nada, y están en `EscrituraConRegistroPropio` (`PANEL_DISENO_PERMISO`, solo con id numérico;
`PANEL_DISENO_POR_DEFECTO`; `PANEL_MI_DISENO`). `GET /api/auth/permisos` (línea existente, sin cambio de permisos)
devuelve además `disenoNuevo {activo, permitido}`: con gestión fuera de la sesión solo-profesor, el de la sesión; el
resto, apagado. Lo prueban `DisenoPanelIntegrationTest`, `PermisosSesionIntegrationTest` y
`RegistroUnicoProfesorIntegrationTest`.

Pieza 8b-T (tema por escuela, fase3-e8b-plan.md §4): 5 líneas nuevas; ninguna casilla existente cambia.
- `GET`/`HEAD /api/escuela/marca` (`EscuelaMarcaController#marca`) y `GET`/`HEAD /api/escuela/logo` (`#logo`): GESTOR y
  PROPIETARIO `PERMITE`; el resto (ANONIMO, FAMILIA, SOLO_PLATAFORMA, RESPONSABLE_SEDE hasta la E9 y PROFESOR),
  `DENIEGA`. Regla de URL propia `/api/escuela`, `/api/escuela/**` (`hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER')`,
  junto a la de `/api/panel`; fuera de la lista blanca solo-profesor) y `@PreAuthorize` de clase. Siempre la escuela
  activa de la sesión; la imagen del logo, además, con `organizacion_id` de esa escuela. `marca` devuelve `{nombre,
  logo: SUBIDO|LEGADO|NINGUNO, logoVersion, tema{primario, sobrePrimario, sobrePrimario2, primarioTinta,
  primarioSuave, ajustado}}`; `logo`, el PNG subido con `Cache-Control: private, max-age=300` y `ETag` (304 si
  coincide, sin leer el fichero); sin logo subido (también Moiskimdo, `LEGADO`), 404.
  Pieza 8b-3o (decisión 326): la sesión solo-profesor también puede leerlos (solo `GET`/`HEAD`; el resto de métodos y
  de rutas de `/api/escuela` siguen siendo solo de gestión).
- `PUT /api/plataforma/escuelas/{organizacionId}/marca` (`PlataformaController#cambiarMarca`, `{colorPrimario:
  '#RRGGBB' | null}`): solo SOLO_PLATAFORMA `PERMITE` (regla `/api/plataforma/**` y `@PreAuthorize` de clase, como el
  logo). La clave `colorPrimario` es obligatoria (`null` explícito para quitar): sin ella, 400 con `mensaje`.
  Formato inválido, 400; escuela inexistente, 404. Todo 2xx registra en la escuela DESTINO (módulo `plataforma`,
  `PLATAFORMA MARCA_COLOR organizacion=#id quitado=SI|NO` y `sinCambios=SI` si no cambia nada), nunca el valor del
  color: está en `EscrituraConRegistroPropio` (`MARCA_ESCUELA_COLOR`) y el cuerpo de sus 4xx se guarda con
  `colorPrimario` redactado. `GET /api/plataforma/escuelas` (línea existente) devuelve además `colorPrimario`.
`GET /api/auth/permisos` (línea existente, sin cambio de permisos) devuelve además `nombreVisible` («Nombre A.») de la
cuenta de la sesión. Lo prueban `MarcaEscuelaPanelIntegrationTest`, `PermisosSesionIntegrationTest`,
`AuditoriaRequestFilterRegistroPropioTest` y `AuditoriaRequestFilterClavesRedactadasTest`.

Pieza 8b-2 (Inicio I1, fase3-e8b-plan.md §9; decisiones 242 y 267): 2 líneas nuevas; ninguna casilla existente cambia.
- `GET`/`HEAD /api/tesoreria/pendiente-vencido` (`TesoreriaController#obtenerPendienteVencido`): GESTOR y PROPIETARIO
  `PERMITE` (`@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER')")`); el resto, `DENIEGA`. A diferencia de
  `/resumen`, RESPONSABLE_SEDE `DENIEGA` hasta la E9 (el Inicio es de la gestión, decisión 238): la regla de URL de
  `/api/tesoreria/**` le deja pasar y el método le responde 403. La gestión ve toda la escuela
  (`GestionPorSede.filtroTesoreria(null)`). Solo lectura, sin registro. Consulta nativa con `organizacion_id` explícito
  en cada tabla (`PendienteVencidoRepository`). Devuelve `{total, cargos, alumnos, diaLimiteMensualidad, porTipo[],
  porMes[], porSede[], masAntiguos[5]}` con importes en decimal. Lo prueba `PendienteVencidoIntegrationTest`.

Pieza 8b-3a (Alumnos C, fase3-e8b-plan.md §10): 2 líneas nuevas; ninguna casilla existente cambia.
- `GET`/`HEAD /api/tesoreria/pendientes-por-alumno?alumnoIds=…` (`TesoreriaController#obtenerPendientesPorAlumno`):
  mismas casillas que `/pendiente-vencido` (GESTOR y PROPIETARIO `PERMITE`; RESPONSABLE_SEDE `DENIEGA` hasta la E9).
  Entre 1 y 25 ids (más o ninguno, 400). Solo alumnos de la escuela activa: los ids ajenos se ignoran, sin error.
  Misma regla y consulta nativa que `/pendiente-vencido` (`PendienteVencidoRepository#candidatosDeAlumnos`, con
  `organizacion_id` explícito en cada tabla). Devuelve `[{alumnoId, importe, cargos, detalle[{productoAlumnoId,
  concepto, importe, vencidoDesde}]}]` solo de los alumnos con algo vencido. Solo lectura, sin registro. Lo prueba
  `PendientesPorAlumnoIntegrationTest`.

Perfil de la cuenta (decisión 322, V31_14): 3 líneas nuevas bajo `/api/panel` (`PerfilCuentaController`); ninguna
casilla existente cambia. Regla de URL `/api/panel`, `/api/panel/**` (la de siempre, fuera de la lista blanca de la
sesión solo-profesor) y `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER')")` por método. GESTOR y
PROPIETARIO `PERMITE`; el resto (ANONIMO, FAMILIA, SOLO_PLATAFORMA, RESPONSABLE_SEDE y PROFESOR), `DENIEGA`. Opera solo
sobre la cuenta de la sesión: ningún id en la ruta ni en el cuerpo.
- `GET`/`HEAD /api/panel/mi-perfil` (`#obtener`): `{nombrePreferido, nombreBase, cumpleDia, cumpleMes, cumpleFicha{dia,
  mes}}`. `cumpleFicha`: ficha PROPIA en la escuela activa, no anonimizada y con fecha (con varias, la de menor id); si
  no, `null`. `usuario_alumno` se filtra por organización a mano y el alumno es `@TenantId`.
- `PUT /api/panel/mi-perfil` (`#guardar`, `{nombrePreferido, cumpleDia, cumpleMes}`): sustituye los valores y devuelve lo
  mismo que el GET. Con `cumpleFicha` en la escuela activa, el cumpleaños del cuerpo se ignora y lo guardado no se toca.
  Nombre de más de 40 puntos de código o con caracteres de control, sin cuerpo, o sin ficha un cumpleaños incompleto o
  imposible, 400 con `{"mensaje"}`.
Todo 2xx del PUT registra (módulo `panel`, `PERFIL_CAMBIADO`, solo `usuario=#id` y `sinCambios`, nunca el nombre ni la
fecha) y está en `EscrituraConRegistroPropio` (`PANEL_MI_PERFIL`); en sus 4xx, `nombrePreferido`, `cumpleDia` y
`cumpleMes` van en `CLAVES_REDACTADAS_POR_RUTA`. Los mismos tres nombres, si llegan como parámetros de la URL (`?nombrePreferido=…`), van en `PARAMETROS_REDACTADOS_POR_RUTA` y no se guardan en `query_params_json`. `GET /api/auth/permisos` (línea existente, sin cambio de permisos):
`nombreVisible` es el preferido si lo hay, `nombreSaludo` es nuevo (el preferido entero o la primera palabra del nombre)
y `cumpleanos` lo decide la ficha con fecha o, sin ella, la cuenta. Lo prueban `PerfilCuentaIntegrationTest`,
`PerfilCuentaServiceTest`, `PermisosSesionCumpleanosTest` y `RegistroUnicoProfesorIntegrationTest`.

Modo privado de importes (decisión 419, V31_18): 0 líneas nuevas y 3 casillas cambiadas respecto a lo anterior: PROFESOR
pasa de `DENIEGA` a `PERMITE` en `GET`, `HEAD` y `PUT /api/panel/mi-perfil`, que quedan en `PROFESOR_SESION_180`. Regla de URL propia y
`@PreAuthorize` por método con `ROLE_ADMIN`, `ROLE_MANAGER`, `ROLE_RESPONSABLE_SEDE` (pieza 9-5) y `ROLE_PROFESOR`; en la
lista blanca de la sesión solo-profesor, solo `GET` (HEAD cuenta como GET) y `PUT` de exactamente esa ruta: otro método u
otra ruta de `/api/panel/**`, `DENIEGA` en la URL. La matriz no modela combinaciones: FAMILIA + PROFESOR entra por la
regla de URL y la familia sola (`ROLE_USER`), ANONIMO y SOLO_PLATAFORMA siguen en `DENIEGA`. Opera solo sobre la cuenta de
la sesión y `usuario` es global: la preferencia es la misma en todas las escuelas de la cuenta.
- `GET`/`HEAD` y `PUT` devuelven además `importesTapados` (booleano). En el cuerpo del `PUT`, `importesTapados` ausente o
  `null` conserva lo guardado, para que un cliente antiguo no lo apague; `nombrePreferido`, `cumpleDia` y `cumpleMes`
  siguen sustituyéndose. Cuenta para `sinCambios`; el registro no guarda su valor.
- `importesTapados` también va en `CLAVES_REDACTADAS_POR_RUTA` y `PARAMETROS_REDACTADOS_POR_RUTA`.
- `GET /api/auth/permisos` (línea existente, sin cambio de permisos) añade `importesTapados`, leído de la cuenta que ya
  carga la sesión, sin consulta, también en la sesión solo-plataforma y en la solo-profesor. `Usuario` no lo saca en JSON.
  Lo prueban `PerfilCuentaIntegrationTest`, `PerfilCuentaServiceTest`, `PermisosSesionIntegrationTest` y
  `ImportesTapadosV31_18MigracionIntegrationTest`.

Pasar lista (decisión 324, V31_15, `fase3-pasar-lista.md`): 18 líneas nuevas, 9 bajo `/api/profesor/grupos/{grupoId}`
(`ProfesorController`) y 9 bajo `/api/grupos/{grupoId}` (`GrupoAsistenciaController`), con el mismo `AsistenciaService`.
Ninguna casilla existente cambia. Cada prefijo tiene `GET` y `HEAD` de `/clases`, `/clases/{turnoId}/{fecha}`,
`/asistencia/resumen` y `/alumnos/{alumnoId}/asistencia`, y `PUT /clases/{turnoId}/{fecha}`.
- Profesor: la regla de URL de `/api/profesor/**` y `@acceso.grupoDeMisGrupos`. PROFESOR `ALCANCE`, el resto `DENIEGA`.
  Declaradas en `PROFESOR_E7`. Guarda hasta hoy − 14 días, incluido.
- Gestión: `RESPONSABLE_SEDE_GET` y `RESPONSABLE_SEDE_PUT` de `SecurityConfiguration` y
  `@acceso.grupoEnSede(#grupoId,'LEER'|'EDITAR')`. GESTOR y PROPIETARIO `PERMITE`, RESPONSABLE_SEDE `ALCANCE`, el resto
  `DENIEGA` (la sesión solo-profesor, en la URL). Sin límite de días. `grupoEnSede` y no `grupo`: este concede `LEER`
  también por los grupos del profesor y abriría al responsable grupos de fuera de sus sedes.
- El `PUT` tiene registro propio (`ASISTENCIA_PROFESOR` y `ASISTENCIA_GESTION` en `EscrituraConRegistroPropio`): su 2xx deja
  una sola fila, `PROFESOR ASISTENCIA_REGISTRADA` o `ASISTENCIA_CORREGIDA` con `clase`, `grupo` y `turno`. Lo prueban
  `AsistenciaIntegrationTest` y `RegistroUnicoProfesorIntegrationTest`.

Retirada de los listados completos (decisión 145): 6 líneas menos, `GET` y `HEAD` de `/api/grupos`, `/api/turnos` y
`/api/alumnos/con-deportes`; ninguna casilla de las demás rutas cambia y `POST /api/grupos` sigue. Sustitutos:
`GET /api/grupos/resumen`, `GET /api/turnos/resumen` y `GET /api/alumnos`. Las tres dejan de estar en
`RESPONSABLE_SEDE_GET` y en `RESPONSABLE_SEDE_FILTRADO_EN_SERVICIO`. Lo que responden ahora, en `GET` y `HEAD`, lo fija
`ListadosCompletosRetiradosIntegrationTest` con un servidor real:

| Ruta | Anónimo | Familia | Gestor y propietario | Responsable de sede | Profesor |
|---|---|---|---|---|---|
| `/api/grupos` | 401 | 403 | 405 (sigue el `POST`) | 403 (`/api/grupos/**`) | 403 |
| `/api/turnos` | 401 | 403 | 404 | 403 (`/api/turnos/**`) | 403 |
| `/api/alumnos/con-deportes` | 401 | 403 | 400 | 400 | 403 |

`/api/alumnos/con-deportes` cae en `/api/alumnos/{id}`: pasa la regla de URL de esa ruta, que da los mismos roles que
tenía, y la conversión a `Long` falla antes del `@PreAuthorize`, como con cualquier id no numérico.

Fotos de eventos (decisión 342, `fase3-e8c-plan.md`, pieza F1): 7 líneas nuevas en `EventoFotoController`; ninguna
casilla existente cambia.

| Ruta | Métodos | Anónimo, familia, plataforma, sede y profesor | Gestor y propietario | Lo que falta en la matriz |
|---|---|---|---|---|
| `/api/eventos/{eventoId}/fotos` | `GET`, `HEAD` | `PERMITE` | `PERMITE` | evento oculto: 404 a quien no gestiona eventos |
| `/api/eventos/{eventoId}/fotos/{fotoId}` | `GET`, `HEAD` | `PERMITE` | `PERMITE` | evento oculto: 404 igual; no se audita |
| `/api/eventos/{eventoId}/fotos` | `POST` | `DENIEGA` | `PERMITE` | 400, 404, 409 y 503 con `{mensaje}` |
| `/api/eventos/{eventoId}/fotos/orden` | `PUT` | `DENIEGA` | `PERMITE` | 400 y 404 con `{mensaje}` |
| `/api/eventos/{eventoId}/fotos/{fotoId}` | `DELETE` | `DENIEGA` | `PERMITE` | 404 con `{mensaje}` |

La regla de URL de los dos `GET` es `permitAll` y el controlador decide. Las escrituras las cierra su `@PreAuthorize`
(`ROLE_MANAGER` o `ROLE_ADMIN`). No hay línea en `MUESTRAS_COMODIN` para `/imagenes/org-<id>/fotos-eventos/...`: esa
columna mide la regla de URL `/imagenes/**`, que da `PERMITE`, y la barrera real es `AccesoArchivos`. Lo prueba
`FotosEventoIntegrationTest`, para la foto y para su miniatura.

Material de examen del panel (pieza R1, `fase3-e8c-plan.md`): 19 líneas nuevas en `MaterialExamenController`; ninguna
casilla existente cambia. Todas son `DENIEGA` salvo para gestor y propietario, por la regla de URL `/api/material-examen/**`
y por el `@PreAuthorize` de la clase. Las rutas de las familias siguen bajo `/api/alumnos/{alumnoId}/deportes/...`. Rutas
bajo `/api/material-examen/{disciplina}/{bloque}`:

| Ruta | Métodos | Lo que falta en la matriz |
|---|---|---|
| `/api/material-examen` (sin el resto) | `GET`, `HEAD` | disciplinas de la escuela activa con bloques, grados y totales |
| (raíz del bloque) | `GET`, `HEAD` | detalle; 404 si la disciplina o el bloque no son del catálogo de la escuela |
| `/temario`, `/videos/{fichero}`, `/documentacion/{fichero}` | `GET`, `HEAD` | fichero con `Range`; no se audita ni pasa por los envoltorios del filtro |
| `/videos?nombre=` | `POST` | 201 con `{fichero, bloque}`; cuerpo crudo, 500 MB |
| `/videos/{fichero}/contenido` | `PUT` | cuerpo crudo, 500 MB; conserva título y orden |
| `/videos/{fichero}` | `PATCH` | `{"titulo": …}`, de 1 a 120 caracteres; JSON de 64 KB como máximo |
| `/videos/orden` | `PUT` | lista completa de ficheros; si no es una permutación exacta, 409; JSON de 64 KB como máximo |
| `/videos/{fichero}` | `DELETE` | 404 si no existe |
| `/temario` | `PUT` | cuerpo crudo, PDF, 50 MB; deja `temario.pdf` |
| `/documentacion?nombre=` | `POST` | 201 con `{fichero, bloque}`; cuerpo crudo, 50 MB |
| `/documentacion/{fichero}/contenido` | `PUT` | cuerpo crudo, 50 MB |
| `/documentacion/{fichero}` | `DELETE` | 404 si no existe |

Errores con `{mensaje}` en español: 400 (nombre, título o cuerpo incompleto), 404, 409 (permutación incorrecta, bloque con las
dos carpetas, `index.json` ilegible o nombres que solo difieren en mayúsculas), 411, 413, 415 (cabecera falsa o cuerpo de
formulario) y 507 (menos de tamaño + 2 GB libres). Cada escritura
correcta deja su registro en el módulo `materiales` y entra en `EscrituraConRegistroPropio`; el caso contra MySQL de las nueve
está en `MaterialExamenIntegrationTest`.

- `PERMITE` = la seguridad declarativa deja llegar la petición al controlador sin mirar el recurso. No garantiza
  un 200: el controlador o el servicio pueden seguir negando (p. ej. `AccesoArchivos` para ficheros, que
  responde 404).
- `ALCANCE` (desde la 5c-2) = la seguridad declarativa deja pasar **solo si el recurso está en el alcance o el
  acceso de la sesión**: el `@PreAuthorize` llama a `@acceso` y este consultó datos para decidir. Hoy son las 16
  rutas de familia con alumno (`@acceso.alumnoComoFamilia(#alumnoId)`, D5-2 y D5-4) y sus HEAD, en la columna
  FAMILIA. PROPIETARIO y GESTOR siguen en `PERMITE` porque, con alcance total, el bean concede sin consultar. Una
  denegación por rol u operación sigue siendo `DENIEGA`. Qué recursos concretos entran en el alcance no lo fija
  la matriz (ver «Fuera de alcance»).
- `RUTA` es el patrón tal cual del controlador. Para los dos manejadores comodín (`/imagenes/**`,
  `/documentos/**`) cada línea es una **ruta de ejemplo** concreta, una por regla de URL distinta. Las rutas
  de `MUESTRAS_COMODIN` son obligatorias: si falta la línea de alguna, en GET o en HEAD, el test A falla.
- **HEAD.** Spring MVC atiende HEAD con los manejadores GET, y desde el hotfix #26 (16/10/2026)
  `HeadComoGetAuthorizationManager` autoriza HEAD exactamente como GET. Cada GET tiene también su línea `HEAD`,
  y el registro fija que decide igual que su GET.
- Un mapeo sin método (solo `/error`) se expande a GET, HEAD, POST, PUT, PATCH y DELETE.
- El comentario final es informativo; el test no lo lee.

Pieza 9-1 (cambio de sede del alumno, decisión 369): 3 líneas nuevas en `AlumnoController`; ninguna casilla existente
cambia. `GET`/`HEAD /api/alumnos/{id}/cambio-sede` y `PUT /api/alumnos/{id}/sede`: GESTOR y PROPIETARIO `PERMITE`; el
resto `DENIEGA`, también RESPONSABLE_SEDE. Regla de URL propia, antes de las del responsable de sede, y el mismo
`@PreAuthorize` en los dos métodos. Alumno de otra escuela: 404; anonimizado: 409; sede de otra escuela, inactiva o la
que ya tiene: 400. Todo 2xx del `PUT` registra `SEDES ALUMNO_SEDE_CAMBIADA` (solo ids) y está en
`EscrituraConRegistroPropio`. Lo prueban `CambioSedeAlumnoIntegrationTest` y `RegistroUnicoProfesorIntegrationTest`.

Pieza 9-8 (retirar «Roles y permisos», decisiones 373 y 396): 1 línea nueva; ninguna casilla existente cambia.
- `PUT /api/miembros/{usuarioId}/contrasena` (`MiembroController#restablecerContrasena`): solo PROPIETARIO `PERMITE`, el
  resto `DENIEGA`, también GESTOR. Regla de URL propia, antes de `/api/miembros/**`, y `hasAuthority('ROLE_ADMIN')`.
  Cuerpo `{nuevaContrasena}`: al menos 8 caracteres, con mayúsculas, minúsculas y números; no cumplirla, 400 con
  `{mensaje}`. Responde 200 con la ficha. Cuenta que no es de la escuela, 404; con membresía en otra escuela, 403; de
  Google, 400; con invitación pendiente, 409 (a propósito: ahí valen reenviar y cancelar). Todo 2xx registra
  `MIEMBROS CONTRASENA_RESTABLECIDA usuario=#id` (acción `UPDATE`) y está en `EscrituraConRegistroPropio`
  (`MIEMBRO_CONTRASENA`). La auditoría nunca guarda el cuerpo de esta ruta, responda lo que responda: `payload_json` queda
  en `[payload omitted: contrasena]`, porque un JSON malformado u otro tipo de contenido no pasan por el enmascarado.
- `GET /api/miembros/{usuarioId}` y la ficha de cada escritura añaden `contrasena`: `RESTABLECIBLE`, `GOOGLE`,
  `OTRA_ESCUELA` o `INVITACION_PENDIENTE` (si caben varios, en orden inverso: `INVITACION_PENDIENTE`, `GOOGLE`,
  `OTRA_ESCUELA`). La lista no lo lleva.
- `PUT` y `DELETE /api/miembros/{usuarioId}/roles/FAMILIA` (líneas existentes, sin casillas nuevas): cambia la D8-6. Antes
  400; ahora funcionan, solo el propietario. Como con D8-8, lo aplica el servicio: `PERMITE` en GESTOR solo dice que la
  petición llega, y el gestor recibe 403 en todos los casos, también con el rol ya activo. `PUT` crea o reactiva la
  membresía; con `cargo` no vacío o `sedeIds`, 400. `DELETE` deja `activa=false` sin borrar la fila. Ninguno toca
  `usuario_alumno`. Registro `ROL_DADO`, `ROL_REACTIVADO` y `ROL_QUITADO` con `rol=FAMILIA`. `POST /api/miembros` con
  FAMILIA sigue en 400.
Lo prueban `MiembrosContrasenaFamiliaIntegrationTest` y `RegistroUnicoProfesorIntegrationTest`.

Contracción de `/api/admin/users*` (decisión 397): 4 líneas retiradas (`GET` y `HEAD /api/admin/users`, `PUT
/api/admin/users/{userId}/password` y `PUT /api/admin/users/{userId}/roles`); ninguna casilla cambia. Las sustituye
`/api/miembros`. Estado real de las rutas retiradas, con sesión de propietario y sin datos de ninguna cuenta en el
cuerpo: `GET /api/admin/users` cae en `GET /api/admin/{id}` con un id que no es un número, 400 con `{mensaje}`;
`PUT /api/admin/users/{id}/roles` y `/password` no tienen manejador, 404 con el cuerpo de `/error`, y no cambian nada. La
regla de URL de `/api/admin/**` sigue por delante: sin sesión, 401; sin `ROLE_ADMIN`, 403. Lo prueba
`DespachoDeErrorIntegrationTest`.

Pieza F4-2 (alta de escuela por el superadmin, decisiones 390, 392 y 444): 3 líneas nuevas en `PlataformaController`;
ninguna casilla existente cambia. Caen en la regla `/api/plataforma/**` (`ROLE_ADMIN_PLATAFORMA`) y en el
`@PreAuthorize` de clase, como el logo y la marca; fuera de la lista blanca de la sesión solo-profesor.
- `GET`/`HEAD /api/plataforma/plantilla/disciplinas` (`#obtenerDisciplinasDeLaPlantilla`): solo SOLO_PLATAFORMA
  `PERMITE`. Las disciplinas activas de la escuela plantilla (`app.plataforma.plantilla-organizacion-id`, por defecto
  la 1), en el orden de su catálogo: `[{codigo, nombre, conGrados, tarifas, productos}]`, con lo que se copiaría de
  cada una. Solo lectura.
- `POST /api/plataforma/escuelas` (`#crearEscuela`, `{nombre, emailContacto, sede: {nombre}, propietario: {nombre,
  apellidos, email}, disciplinas: [codigo]}`): solo SOLO_PLATAFORMA `PERMITE`; el resto `DENIEGA`, también el
  propietario de una escuela. 201 con `{id, nombre, invitacionEnviadaA}`: la escuela, su primera sede, el propietario
  (cuenta nueva pendiente con invitación por correo, o, si el email ya tiene cuenta, solo la membresía PROPIETARIO, sin
  correo y con `invitacionEnviadaA = null`; también si es el propio superadmin) y el catálogo de las disciplinas
  elegidas copiado de la plantilla, con las tarifas desactivadas. Todo o nada en una transacción; el correo sale tras
  confirmar. Datos que no valen o disciplina que no está en la plantilla, 400 con `{mensaje}`; nombre que ya existe (sin
  distinguir mayúsculas ni espacios de los extremos), 409. Dos altas a la vez que chocan en un índice único (mismo
  slug, mismo propietario nuevo o id reservado ya ocupado) se repiten UNA vez con otro id: el mismo nombre da 409, otro
  nombre recibe el slug con sufijo (`-2`) y el propietario ya creado solo recibe el rol. El 201 registra en la escuela
  NUEVA `PLATAFORMA ESCUELA_CREADA` (solo ids, sí/no y códigos de disciplina) y `MIEMBROS MIEMBRO_INVITADO`/`ROL_DADO`;
  está en `EscrituraConRegistroPropio` (`ESCUELA_CREAR`) y el cuerpo de sus 4xx se guarda con `nombre`,
  `emailContacto`, `email` y `apellidos` redactados.
Lo prueban `AltaEscuelaIntegrationTest`, `AltaEscuelaDeshechaIntegrationTest` y `AltaEscuelaCarrerasIntegrationTest`.

Festivos por sede (decisiones 455-463, V32_2, `fase3-pasar-lista.md`, «Motivos y festivos»): 6 líneas nuevas en
`FestivoController`; ninguna casilla existente cambia. Regla de URL nueva `/api/festivos`, `/api/festivos/**` para
ADMIN, MANAGER y RESPONSABLE_SEDE (junto a la de `/api/solicitudes`) y el mismo `@PreAuthorize` en cada método; fuera de
la lista blanca de la sesión solo-profesor. En las seis: PROPIETARIO y GESTOR `PERMITE`; RESPONSABLE_SEDE `PERMITE`
declarado en `RESPONSABLE_SEDE_FILTRADO_EN_SERVICIO` (`FestivoService` con `GestionPorSede.restriccion()`); ANONIMO,
FAMILIA, SOLO_PLATAFORMA y PROFESOR `DENIEGA`.
- `GET`/`HEAD /api/festivos?sedeId=&pasados=` (`#listar`): el responsable, solo los festivos que tocan alguna de sus
  sedes; `sedeId` de otra escuela 400, de una sede que no es suya 403 (`exigirSedeDeFiltro`).
- `POST /api/festivos` (`#crear`) y `POST /api/festivos/impacto` (`#impacto`): todas las `sedeIds` de la escuela y,
  para el responsable, suyas; si no, 403.
- `PUT /api/festivos/{id}` (`#editar`) y `DELETE /api/festivos/{id}` (`#borrar`): festivo de otra escuela o inexistente
  404; el responsable solo cambia o quita los que tienen TODAS sus sedes entre las suyas (si no, 403).
Las escrituras se auditan con el filtro genérico (`auditoria_evento`, cuerpo sin datos de alumnos). Lo prueba
`FestivoIntegrationTest`. Pasar lista no gana líneas: sus DTO crecen (`festivo`, `sede`, `motivo`) y el cuerpo de los 4xx
del PUT guarda también `motivos` redactado.

Pieza 394 (datos de la escuela, decisiones 267 y 375, V32_3): 3 líneas nuevas en `EscuelaDatosController`; ninguna
casilla existente cambia. Regla de URL propia `/api/escuela/datos` (`ROLE_ADMIN` o `ROLE_ADMIN_PLATAFORMA`), antes de la
de `/api/escuela/**`, y el mismo `@PreAuthorize` de clase; fuera de la lista blanca de la sesión solo-profesor.
- `GET`/`HEAD` y `PUT /api/escuela/datos` (`#obtener`, `#guardar`): PROPIETARIO y SOLO_PLATAFORMA `PERMITE`; el resto
  `DENIEGA`, también GESTOR y RESPONSABLE_SEDE. Siempre la escuela activa de la sesión (sin ids); SOLO_PLATAFORMA solo
  entra en la escuela por defecto (Moiskimdo), y el administrador de plataforma con membresía, en la suya. Cuerpo y
  respuesta `{nombreLegal, cif, direccion, emailContacto, telefono, firmanteNombre, firmanteCargo, firmanteNif,
  diaLimiteMensualidad}`; el `PUT` sustituye todo y devuelve lo guardado. No cumplir la validación, 400 con `{mensaje,
  errores{campo: mensaje}}`; cuerpo ilegible, 400 con `{mensaje}`. Todo 2xx del `PUT` registra `PANEL
  DATOS_ESCUELA_CAMBIADOS organizacion=#id diaLimiteCambiado=SI|NO sinCambios=SI|NO` y está en
  `EscrituraConRegistroPropio` (`ESCUELA_DATOS`); el cuerpo de sus 4xx se guarda con todos los campos redactados salvo
  `diaLimiteMensualidad`.
Lo prueban `DatosEscuelaIntegrationTest` y `RegistroUnicoProfesorIntegrationTest`.

Pieza «Darme acceso» (fase 4, el superadmin entra en una escuela): 1 línea nueva en `PlataformaController`; ninguna
casilla existente cambia. Cae en la regla `/api/plataforma/**` (`ROLE_ADMIN_PLATAFORMA`) y en el `@PreAuthorize` de
clase, como el logo, la marca y el alta; fuera de la lista blanca de la sesión solo-profesor.
- `POST /api/plataforma/escuelas/{organizacionId}/acceso` (`#darmeAcceso`, sin cuerpo): solo SOLO_PLATAFORMA
  `PERMITE`; el resto `DENIEGA`, también el propietario de la escuela. 200 con `{organizacionId, nombre, rol}`: la
  cuenta de la sesión queda con una membresía PROPIETARIO activa en esa escuela. Escuela inexistente, 404; escuela
  desactivada, 409 con `{mensaje}` sin escribir nada. Idempotente: si ya la tiene activa no cambia nada, si la tiene
  inactiva la reactiva (sin fila nueva) y sus otras membresías no se tocan; dos peticiones a la vez dejan una sola
  fila. Se escribe con la escuela destino explícita y todo 2xx registra en ESA escuela, con el superadmin como actor
  (módulo `plataforma`, solo ids: `PLATAFORMA ACCESO_DADO usuario=#id`, `PLATAFORMA ACCESO_REACTIVADO usuario=#id` o
  `PLATAFORMA ACCESO_DADO usuario=#id sinCambios=SI`); está en `EscrituraConRegistroPropio` (`ACCESO_PLATAFORMA`) y
  los 4xx siguen pasando por el filtro genérico.
- `GET /api/plataforma/escuelas` (línea existente, sin cambio de permisos) devuelve además `soyPropietario`: si la
  cuenta de la sesión tiene en esa escuela una membresía PROPIETARIO activa.
- La membresía lleva la marca `membresia.acceso_plataforma` (V32_21), que se pone al crearla y al reactivarla; si ya
  era PROPIETARIO activa (real o de plataforma), no cambia. Sale en Miembros (cada rol de la ficha trae
  `accesoPlataforma`), es propietario a todos los efectos de permisos y otro propietario se la quita (D8-8), pero NO
  cuenta como propietario en la regla `SIN_PROPIETARIO` (`DELETE /api/miembros/{id}/roles/PROPIETARIO` y
  `DELETE /api/miembros/{id}/invitacion`): quitar o cancelar a un propietario real exige que quede otro real activo
  (409 si no), y la marcada se quita siempre, aunque no quede ningún propietario real.
Lo prueban `DarmeAccesoPlataformaIntegrationTest`, `CancelarInvitacionIntegrationTest`,
`MembresiaAccesoPlataformaV32_21MigracionIntegrationTest` y `AuditoriaRequestFilterRegistroPropioTest`.

Tipo de grupo por disciplina (decisión P-6, todas las escuelas; boceto `fase4-tipo-grupo/boceto-tipo-grupo-sede.html`):
2 líneas nuevas en `GrupoController`; ninguna casilla existente cambia. Comparte la regla de URL de
`/api/grupos/conteo-alumnos` (ADMIN, MANAGER y RESPONSABLE_SEDE) y su `@PreAuthorize`; fuera de la lista blanca de la
sesión solo-profesor.
- `GET`/`HEAD /api/grupos/tipos` (`#obtenerTiposGrupo`): PROPIETARIO y GESTOR `PERMITE`; RESPONSABLE_SEDE `PERMITE`
  declarado en `RESPONSABLE_SEDE_FILTRADO_EN_SERVICIO` (no lleva datos de sede ni de alumnos); ANONIMO, FAMILIA,
  SOLO_PLATAFORMA y PROFESOR `DENIEGA`. Devuelve `[{nombre, disciplina, competicion}]` de la escuela activa: cada
  disciplina activa en su orden y, si permite competición, «X Competición» justo detrás.
- Sin cambio de permisos: `GET /api/grupos/conteo-alumnos` lleva como claves esas opciones, en ese orden (antes, cinco
  tipos fijos); `GET /api/grupos/tipo/{tipo}/alumnos` acepta cualquiera de ellas sin distinguir mayúsculas (otra, 404);
  `POST /api/turnos/crear-asignando-grupo` exige un `tipoGrupo` de la escuela (si no, 400 con `{mensaje}`) y sin tipo
  guarda el nombre de la disciplina del grupo; `GET /api/grupos/resumen` trae además `sedeNombre`.
Lo prueban `TiposGrupoIntegrationTest`, `ResponsableSedePantallasIntegrationTest` y los dorados `grupos_conteo` y
`grupos_resumen_*`.

Celebraciones del área de familias (V32_22, `celebraciones-area-familias-plan.md`): 3 líneas nuevas en
`CelebracionesController`; ninguna casilla existente cambia. Caen en `anyRequest().authenticated()` y
llevan el mismo `@PreAuthorize` que completar el reto diario (`@acceso.alumnoVinculadoALaCuenta(#alumnoId)`); fuera de
la lista blanca de la sesión solo-profesor. En las tres: FAMILIA, GESTOR y PROPIETARIO `ALCANCE`; el resto `DENIEGA`.
- `GET`/`HEAD /api/auth/user/alumnos/{alumnoId}/celebraciones` (`#obtener`): solo una cuenta vinculada a la ficha en la
  escuela activa. La gestión sin vínculo recibe 403 también al leer, a diferencia de `GET …/reto-diario`: lo visto es de
  cada cuenta. Devuelve si hoy es su cumpleaños (sin fecha ni edad) y las subidas de grado que esa cuenta no ha visto.
- `POST /api/auth/user/alumnos/{alumnoId}/celebraciones/vistas` (`#marcarVista`): `{tipo, clave}`, 204 idempotente. 400
  si faltan datos o hoy no es su cumpleaños; 404 si la subida no es de ese alumno; 409 si lo anonimizan a la vez.
Como el resto de `/api/auth/**`, no se auditan. Lo prueba `CelebracionesApiIntegrationTest`.

## Cómo actualizarlo

- **Endpoint nuevo.** El test A falla y en el mensaje aparece la línea que hay que añadir, con la decisión
  actual calculada. Antes de pegarla, compárala con §3. Si no es la que debería ser, corrige la seguridad
  (`SecurityConfiguration` / `@PreAuthorize`), no la línea.
- **Cambio de permisos intencionado.** El test B lista las casillas que cambian (`declarado X, real Y`, con el
  detalle de cada capa, `url=` y `método=`). Edita esas casillas. El diff del registro es el resumen del cambio
  para la revisión.
- **Endpoint borrado o con otra ruta.** El test A señala la línea obsoleta. Bórrala.
- **Comodines.** Para cubrir otra subruta de `/imagenes/**` o `/documentos/**`, añade una línea con una ruta
  concreta. Si la subruta tiene una regla de URL propia, añádela también a `MUESTRAS_COMODIN` para que sea
  obligatoria.
- **Columna nueva** (p. ej. `ROLE_PROFESOR`). Añade el valor a `RolMatriz`, regenera y revisa el diff entero.
- **Regenerar** (sobrescribe el fichero desde el comportamiento actual):
  `cd src-api && ./mvnw test -Dtest=MatrizPermisosTest -Dmatriz.regenerar=true`. Escribe además
  `target/matriz-permisos-detalle.tsv` con la decisión de cada capa y el `@PreAuthorize` de cada línea. Sin la
  propiedad, `regenerarRegistro` aparece como omitido.

## Por qué el arnés es fiel y no tiene efectos

No copia las reglas: evalúa las piezas reales del contexto de la aplicación (`@SpringBootTest`, mismo contexto
en caché que el resto de ITs).

1. **Capa URL.** Recorre las cadenas de `FilterChainProxy.getFilterChains()` en su orden y se queda con la
   primera que casa con la petición, igual que en producción. De esa cadena usa el `AuthorizationManager` de su
   `AuthorizationFilter`: las `requestMatchers` en su orden, hasta `anyRequest().authenticated()`. La petición
   se construye como en MockMvc (`MockMvcRequestBuilders…buildRequest`), con el método real, también HEAD. Un
   resultado `null` cuenta como concedido, igual que en `AuthorizationFilter`.
2. **Capa método.** Toma los `AuthorizationAdvisor` que Spring aplicó al proxy real del controlador (llegan
   envueltos en `MethodSecurityAdvisorRegistrar.AdvisorWrapper`) y los invoca en su orden sobre una invocación
   simulada. El `proceed()` final **no llama al método**: solo registra que la seguridad lo habría dejado pasar.
   Ningún controlador se ejecuta y no se toca ningún dato. Si un método tiene `@PreAuthorize` pero el arnés no
   encuentra su interceptor, el test lanza una excepción en vez de dar un PERMITE falso.
   La invocación no devuelve nada y lleva argumentos nulos, salvo los parámetros que una expresión pasa a
   `@acceso`, que reciben un valor de ejemplo no nulo (`1` o `"1"`; con un id nulo el bean deniega y daría un
   DENIEGA falso). Solo se admiten expresiones de roles y llamadas `@acceso.<método>(...)` cuyos argumentos son
   `#parámetro` del método o literales `'TEXTO'`. Cualquier otro bean, un `#x` fuera de esas llamadas, un
   `#x` que no es parámetro, `returnObject` o `filterObject` dan ERROR nombrando el endpoint y piden ampliar el
   arnés, en vez de decidir (`EvaluadorAutorizacionSalvaguardaTest`).
   **`@acceso` (5c-2).** Una `@TestConfiguration` de `MatrizPermisosTest` sustituye (`@Primary`) SOLO el puerto de
   datos `ConsultaAccesoRecursos` por `RegistradorConsultaAcceso`: responde `true` y anota en un `ThreadLocal` que
   se consultó. La lógica de rol × operación del bean se evalúa de verdad. Si la capa de método concede y el
   registrador se consultó, la casilla es `ALCANCE`; si concede sin consultar, `PERMITE`. RESPONSABLE_SEDE y
   PROFESOR llevan un `AutenticacionEscuela` con alcance de ejemplo (sede 1 / grupo 1) para que el bean llegue al
   puerto. Si el registrador no está instalado, el arnés no arranca.
3. **Controles.** Los tests `control*` reproducen casos comprobados por HTTP real en
   `SecurityAuthorizationWebMvcTest` y `PlataformaYAuditoriaPropietarioIntegrationTest`. Uno de ellos exige que
   exista un endpoint que la URL deja pasar y que solo `@PreAuthorize` deniega. Así se demuestra que se aplican
   las dos capas. Otro control comprueba que las peticiones HEAD casan con las reglas `HttpMethod.HEAD`
   explícitas.
4. **Mutación (hecha a mano el 16/10/2026 y revertida).** Se cambiaron a la vez tres cosas:
   `GET /api/turnos/dto` pasó de `permitAll` a ROLE_ADMIN; se añadió `ROLE_USER` al `@PreAuthorize` de
   `GradoController#obtenerTodosLosGrados`; y se renombró la línea de `/healthz`. Los tests fallaron con las
   5 casillas cambiadas (url=DENIEGA en turnos/dto; FAMILIA PERMITE en `/api/grados`), con `/healthz` sin
   política y con la línea obsoleta.
   Segunda mutación, tras modelar HEAD: la regla `HEAD /api/eventos/{eventoId}/imagen` (`SecurityConfiguration`,
   línea 235) pasó de `permitAll` a `denyAll`. En la misma ejecución se borraron del registro las líneas
   `GET /imagenes/alumnos/1.jpg` y `HEAD /imagenes/org-1/alumnos/1.jpg`. Fallaron tres tests:
   - B, en las 5 casillas de esa línea HEAD;
   - el control de HEAD;
   - A, que pidió las dos rutas de ejemplo borradas.

   Se revirtió todo.

   Tercera mutación, en la 5c-2: se quitó `and @acceso.alumnoComoFamilia(#alumnoId)` de
   `AlumnoController#obtenerGruposDeAlumno`. Fallaron B (FAMILIA de `GET` y `HEAD /api/alumnos/{alumnoId}/grupos`:
   declarado ALCANCE, real PERMITE) y el control de esa ruta. Se revirtió.

**Fuera de alcance, a propósito.** Estas comprobaciones no se evalúan:

- CSRF (solo afecta a métodos no GET fuera de `/api/**`, y el único manejador así es `/error`).
- `OPTIONS`: Spring MVC lo responde de forma implícita y la URL lo deja pasar en `/api/**`.
- Las comprobaciones programáticas (propiedad de la ficha, escuela activa, fila `Imagen`/`Documento`).
- Qué recursos concretos están en el alcance de una sesión (sede, grupo o alumno de la familia). La matriz solo
  distingue `ALCANCE` (la decisión depende de esos datos) de `PERMITE` y `DENIEGA`; los datos los prueban
  `AccesoRecursosAlcanceIntegrationTest`, `RutasFamiliaTaemoiIntegrationTest` y los tests de `AccesoRecursos`.

## Anomalías encontradas

Tres de las marcadas RESUELTA se corrigieron en el hotfix #26 (16/10/2026) y la 1 en la entrega 5b-1; el resto
sigue abierto.

Decisiones en orden A/F/G/P/SP = ANONIMO/FAMILIA/GESTOR/PROPIETARIO/SOLO_PLATAFORMA; P = PERMITE, D = DENIEGA.

### Graves

1. **RESUELTA en parte (entrega 5b-1): GESTOR incluía RESPONSABLE_SEDE y PROFESOR.** Desde la 5b-1 esos roles
   tienen autoridad propia (`ROLE_RESPONSABLE_SEDE`, `ROLE_PROFESOR`) y columna propia, que falla cerrada en
   todas las líneas. GESTOR es ya solo ADMINISTRADOR. **Sigue abierto:** ADMINISTRADOR lo puede casi todo y sin
   límite por sede (188 líneas no públicas con G=P). Estos ejemplos los niega §3 al profesor, que ya no pasa:
   - `GET /api/tesoreria/movimientos`, `GET /api/informes/deudas`, `POST /api/productos-alumno/mensualidades/general`
     (D/D/P/P/D): §3 «Tesorería»: PROFESOR —.
   - `GET|PUT /api/alumnos/{alumnoId}/salud`, `POST /api/alumnos/crear` (D/D/P/P/D):
     §3: PROFESOR — en alta/edición/baja y solo sus grupos en salud. `DELETE /api/alumnos/{id}` es ya D/D/D/P/D
     (8b-3l, decisión 285: solo el propietario elimina alumnos; al gestor, 403 con el motivo), como
     `GET /api/alumnos/cargos-resumen`, su aviso de cargos.
   - `POST /api/preinscripciones/{referencia}/finalizar`, `POST /api/eventos/crear` (D/D/P/P/D): PROFESOR — en §3.

   Las entregas 6 y 7 abrirán a RESPONSABLE_SEDE y PROFESOR solo lo que §3 les da, con alcance por sede o grupo.
2. **RESUELTA (hotfix #26, 16/10/2026): `POST /api/mail/enviar` con HTML sin escapar.** Sigue siendo P/P/P/P/P
   y sin `@PreAuthorize` (el formulario de contacto es público por diseño), pero el texto del usuario ya se
   escapa antes de entrar en el HTML del correo. Queda abierto que en multi-escuela el formulario de cualquier
   escuela llega a Taemoi y que no hay límite de frecuencia en la capa de URL ni en el controlador.
3. **RESUELTA (hotfix #26, 16/10/2026): HEAD se saltaba las reglas de URL que son solo GET.** Antes, 17 de las
   120 líneas HEAD decidían distinto que su GET (3 más abiertas, 14 más cerradas). Ahora
   `HeadComoGetAuthorizationManager` autoriza HEAD como GET, se quitaron las reglas HEAD explícitas de
   `SecurityConfiguration` y en el registro las 120 líneas HEAD coinciden con su GET. Esto también cierra la
   exposición de `/api/alumnos/aptos`, `/api/eventos/{eventoId}/documentos` y `/api/alumnos/{id}/completo`
   por HEAD.

### Medias

4. **`GET /api/turnos/dto` y `GET /api/turnos/limite`: P/P/P/P/P**, sin `@PreAuthorize`. Un anónimo puede leer:
   - la lista de turnos, que son datos de la escuela. Hasta el hotfix del 17/10/2026 cada turno incrustaba el
     `AlumnoDTO` completo de sus alumnos activos (NIF, dirección, contacto, responsable legal...); ahora devuelve
     `TurnoPublicoDTO`, sin alumnos y con el rango de edad ya calculado (`edadMinAlumnos`/`edadMaxAlumnos`);
   - el límite de turno, que en `/api/admin/configuracion/limite-turno` es solo del PROPIETARIO (D/D/D/P/D).

   §3 no tiene columna pública para «Grupos y turnos: ver». No se comprobó a qué escuela resuelve una
   petición anónima.
5. **`GET /api/catalogo`: D/P/P/P/D.** La familia lee el catálogo completo, y §3 dice FAMILIA — en «Catálogo».
   Según el comentario de `SecurityConfiguration`, las tarifas se ocultan en el controlador.
6. **El portal familia está abierto a GESTOR.** Afecta a `GET …/material-examen*`, `GET …/reto-diario*` y
   `PUT /api/alumnos/{alumnoId}/reto-diario/completar` (D/P/P/P/D). §3 «Portal familia» dice RESP. SEDE — y
   PROFESOR —. Además, cualquier gestor puede completar el reto diario de un alumno, una escritura propia de
   la familia.

### Incoherencias entre la regla de URL y `@PreAuthorize`

Manda la regla más estricta, así que no hay fuga. Con HEAD tampoco desde el hotfix #26 (anomalía 3, resuelta).
El riesgo general está en editar una sola de las dos capas.

7. **`GET /api/preinscripciones/plantillas/{deporte}` y `POST …/plantillas/{deporte}/preview`: D/D/D/P/D.** El
   `@PreAuthorize` admite ADMIN y MANAGER, pero la URL solo ADMIN. §3 dice que las plantillas son solo del
   PROPIETARIO, así que la anotación es la equivocada.
8. **`DELETE /api/preinscripciones/{referencia}`: D/D/D/P/D.** La regla de URL `/api/preinscripciones/**`
   admite MANAGER; el método solo ADMIN.
9. **`GET /api/alumnos/{id}/completo`: D/D/P/P/D.** El `@PreAuthorize` incluye `ROLE_USER`; la familia solo
   queda fuera porque `GET /api/alumnos/**` no la admite. Si se reordenan las reglas, la familia vería la
   ficha completa.
10. **Protegidos solo por la URL, sin `@PreAuthorize`:**
   - `GET /api/admin/configuracion/limite-turno` (el PUT sí lo tiene);
   - ~~`GET /api/alumnos/aptos`~~ (RESUELTA en la entrega 6-1: lleva `@PreAuthorize`);
   - `GET /api/eventos/{eventoId}/documentos`;
   - `GET /api/catalogo`;
   - `/imagenes/**` y `/documentos/**`.
11. **Protegidos solo por `@PreAuthorize`; la URL cae en `anyRequest().authenticated()`:**
    - `GET /api/grados` y `GET /api/grados/disponibles/{fechaNacimiento}` (D/D/P/P/D);
    - `GET /api/auth/organizaciones` y `POST /api/auth/organizacion` (`isAuthenticated()`, D/P/P/P/P).

    Si se pierde la anotación de los primeros, se abren a toda sesión, incluida SOLO_PLATAFORMA.
12. **SOLO_PLATAFORMA no puede leer `GET /api/auth/user`, `/api/auth/roles`, `/api/auth/user/alumnos` ni
    `…/recordatorios-racha-email` (D/P/P/P/D).** La URL lo deja pasar y el método exige rol de escuela. Puede
    ser intencionado, pero `/api/auth/user` es el propio perfil: conviene confirmarlo con el frontend.
    Si es de plataforma lo sabe por `GET /api/auth/plataforma`, que sí le responde (200).

### Públicos por diseño con guarda en el controlador (para revisar, no son fallos)

- `GET /api/preinscripciones/{referencia}/documento` (P×5): exige el `token` de la URL.
- `GET /api/eventos/{eventoId}` y `…/documentos/{documentoId}/descargar` (P×5): el controlador oculta los
  eventos no visibles. `GET /api/eventos/{eventoId}/imagen` (P×5) también lo comprueba desde el hotfix #26
  (16/10/2026): **RESUELTA**, la imagen de un evento oculto responde 404 a quien no gestiona eventos. La
  comprobación está en `EventoController`; la regla de URL no cambia.
- `GET /api/eventos/{eventoId}/fotos` y `…/fotos/{fotoId}` (`PERMITE` en las siete columnas): `EventoFotoController`
  responde 404 sin cuerpo si el evento está oculto y quien pregunta no lo gestiona, también con `?w=`.
- `/documentos/Documentos_Eventos/**`, `/documentos/org-*/eventos/**` e `/imagenes/**` salvo alumnos (P×5):
  `AccesoArchivos` comprueba escuela y fila.
- Latente: el `permitAll` de `GET /api/eventos/{eventoId}` casa con cualquier GET de un solo segmento bajo
  `/api/eventos`. Un futuro `GET /api/eventos/borradores` nacería público. La matriz lo detectaría, porque
  pediría su línea con P en ANONIMO.
