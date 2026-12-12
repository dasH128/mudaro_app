# Mudaro · Plan de pruebas de la agenda del operario (RF-49, RNF-03)

Fecha: 11/12/2026
Alcance: la función de lectura de la Agenda para la app del operario, en la migración `20261211001000_operator_schedule.sql`: `operator_schedule`, más la base común interna `operator_assigned_jobs` y la redefinición de `operator_done_jobs` sobre esa base.
Fuera de alcance: la app móvil (Flutter), la ejecución del trabajo desde la app, el Historial más allá de su regresión y el funcionamiento sin conexión.
Fuentes: `docs/requirement-mvp.md` (RF-49, RNF-01, RNF-03), `docs/mobile-guideline.md` (sección 12, pendientes 2 y 3) y `docs/test-plan-operator-history.md` (formato).

## Regla de producto

La Agenda muestra el mes actual y los meses futuros, sin retroceder a un mes anterior. Dentro del mes actual, los días anteriores a hoy (hora de Lisboa) no traen información ni puntos en el calendario: eso pertenece al Historial. La función recorta cualquier rango al inicio de hoy en Lisboa, así que ningún trabajo anterior a hoy llega al dispositivo aunque la app pida desde el día 1.

## Cómo usar este documento

- Cada caso tiene un **criterio de aceptación**: el caso pasa solo si se cumple tal cual está escrito.
- **Quién** indica quién ejecuta el caso: *SQL* (bloque con datos de prueba que se deshace al final), *Persona* (app móvil) o *Local* (Postgres embebido con el esquema mínimo que la migración toca).
- **Estado** es `Pendiente`, `OK (fecha)` o `Fallo`.
- Un fallo se registra en la sección "Registro de fallos" del final.

## Preparación

| Elemento | Valor |
| --- | --- |
| Proyecto Supabase | `mudaro_app`. Migración `20261211001000` **aplicada** el 12/12/2026 tras la validación remota con rollback descrita abajo |
| Sesión simulada (SQL) | `request.jwt.claims` con el id de la cuenta y rol `authenticated` |
| Datos de prueba | Dos empresas. En la empresa A: un operario con cuenta vinculada, un compañero y un vehículo. Trabajos de ayer y de hace dos días (entregado y cerrado), de hoy (entregado), de mañana (programado, con compañero y vehículo), pasado mañana (en curso), mañana cancelado y mañana sin asignar al operario. En la empresa B, un trabajo de mañana asignado a una persona con el mismo id de cuenta simulada. No uses datos reales de clientes |

**Validación local (11/12/2026).** La migración se ejecutó en un Postgres embebido (PGlite) con el esquema mínimo que toca (trabajos, envíos, clientes, orçamentos, direcciones, incidencias, asignaciones, equipo y vehículos) y los datos de prueba de arriba: 14 comprobaciones de 14 pasan, incluidos el recorte de días pasados, la regresión del Historial y los permisos. Esto valida la lógica SQL; **no** sustituye la prueba contra `mudaro_app`.

**Validación remota (12/12/2026).** Antes de aplicar, la migración se ejecutó contra `mudaro_app` dentro de una transacción terminada en `rollback`: el Historial devolvió exactamente el mismo resultado antes y después (1 fila, sin diferencias), `authenticated` puede ejecutar `operator_schedule`, `anon` no, `authenticated` no puede ejecutar la función interna, una sesión simulada de operario vinculado respondió y un rango invertido dio `22023`. Se comprobó que el rollback no dejó creada `operator_schedule`. Después se aplicó con `supabase db push --linked` y se repitieron las comprobaciones de permisos y sesión simulada sobre la función ya aplicada. Nota: el historial remoto no registraba tres migraciones anteriores (`20261130100000`, `20261201100000`, `20261201200000`) aunque su esquema ya estaba aplicado; se verificó en la base y se reparó el historial marcándolas como aplicadas antes del push, para no reejecutarlas.

## A. Acceso

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| A1 | Sin sesión | Con rol `anon`, `operator_schedule` da `permission denied` | Local | OK (11/12/2026) |
| A2 | Función interna | Con rol `authenticated`, `operator_assigned_jobs` y `operator_done_jobs` dan `permission denied` | Local | OK (11/12/2026) |
| A3 | Cuenta sin persona | Un administrador sin `crew_members.user_id` recibe `42501` | Local | OK (11/12/2026) |
| A4 | Cuenta o empresa desactivada | Con `company_users.active = false` o la empresa desactivada, `operator_schedule` da `42501` | SQL | Pendiente |
| A5 | Operario vinculado | Con rol `authenticated` y persona vinculada, la función responde | Local | OK (11/12/2026) |

## B. Qué trabajos ve

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| B1 | Días pasados fuera | Pidiendo desde hace 10 días, no sale ningún trabajo anterior a hoy en Lisboa, ni entregado ni cerrado | Local | OK (11/12/2026) |
| B2 | Hoy y futuro dentro | Salen el trabajo de hoy, el de mañana y el de pasado mañana, en ese orden | Local | OK (11/12/2026) |
| B3 | Cancelados fuera | El trabajo cancelado de mañana no sale | Local | OK (11/12/2026) |
| B4 | Solo los suyos | No sale el trabajo de la empresa A en el que no está asignado | Local | OK (11/12/2026) |
| B5 | Aislamiento | No sale el trabajo de la empresa B | Local | OK (11/12/2026) |
| B6 | Rango futuro | Un rango que empieza el mes que viene devuelve solo trabajos con inicio en ese rango; `p_to` es exclusivo | SQL | Pendiente |

## C. Tarjeta y privacidad de precios (RNF-03)

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| C1 | Campos mínimos | Cada fila trae solo `id`, `number`, `client_name`, `origin`, `destination`, `scheduled_start`, `scheduled_end`, `status`, `team_names` y `vehicle_names` | Local | OK (11/12/2026) |
| C2 | Origen y destino | Son la primera y la última dirección del pedido por `sort_order`, de la versión del inventario del orçamento | Local | OK (11/12/2026) |
| C3 | Equipo y vehículos | `team_names` incluye a todo el equipo asignado, jefe primero; `vehicle_names` usa el nombre del vehículo o su matrícula | Local | OK (11/12/2026) |
| C4 | Sin precios | Ninguna columna contiene importes ni ids que lleven a ellos: no hay `quote_id`, `price`, `cost` ni `cents` | Local | OK (11/12/2026) |
| C5 | Parámetros | Rango nulo, invertido o de más de 62 días da `22023` | Local | OK (11/12/2026) |

## D. Regresión del Historial

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| D1 | Mismo resultado | `operator_done_jobs` sigue devolviendo solo `delivered` y `closed` del operario, con el mismo `incident_count` | Local | OK (11/12/2026) |
| D2 | Plan del Historial | Repetir las secciones A a D de `docs/test-plan-operator-history.md` contra `mudaro_app` con la migración nueva sin aplicar | SQL | Pendiente |

## E. App móvil

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| E1 | Mes actual | La Agenda muestra hoy y los días futuros con sus puntos; los días anteriores no tienen puntos ni tarjetas | Persona | OK (12/12/2026) |
| E2 | Navegación | No se puede retroceder a un mes anterior; sí avanzar y volver hasta el mes actual | Persona | OK (12/12/2026) |
| E3 | Tarjeta | Cada tarjeta muestra hora, duración, cliente, ruta, vehículo, iniciales del equipo y estado reales | Persona | OK (12/12/2026) |

## Registro de fallos

| Fecha | Caso | Qué pasó | Corrección |
| --- | --- | --- | --- |

**Prueba manual (12/12/2026).** App compilada en el simulador iPhone 16e con cuenta de operario real: la Agenda de diciembre muestra 1 trabajo programado el día 20 con su punto en el calendario, tarjeta con hora, duración, cliente, ruta, vehículo, iniciales y estado reales; los días anteriores a hoy se ven atenuados sin puntos y la flecha de mes anterior está deshabilitada.

**Número de orden (12/12/2026).** Migración `20261212140000_operator_schedule_number.sql`: `operator_schedule` añade `number` (el MD-XXXX del Historial) para que la tarjeta de Hoy, que ahora es la misma que la del Historial, lo muestre. Sin cambios de lógica ni permisos.
