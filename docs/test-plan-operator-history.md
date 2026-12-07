# Mudaro · Plan de pruebas del historial del operario (RF-49, RNF-03)

Fecha: 07/12/2026
Alcance: las funciones de lectura del historial para la app del operario, en la migración `20261207185400_operator_history.sql`: `current_crew_member_id`, `operator_history`, `operator_history_search` y `operator_history_job`, más la función interna `operator_done_jobs`.
Fuera de alcance: la app móvil (Flutter); la Agenda y la ejecución del trabajo desde la app (otras funciones, pendiente nº 3 de `docs/mobile-guideline.md`); las URL firmadas de fotos y firmas; el funcionamiento sin conexión.
Fuentes: `docs/requirement-mvp.md` (RF-49, RNF-01, RNF-03, RNF-05), `docs/mobile-guideline.md` (sección 12, pendientes 2 y 3) y `docs/test-plan-crew-invitations.md` (formato).

## Cómo usar este documento

- Cada caso tiene un **criterio de aceptación**: el caso pasa solo si se cumple tal cual está escrito.
- **Quién** indica quién ejecuta el caso: *Claude* (consultas SQL dentro de un bloque que termina con un error forzado, así Postgres deshace todo y no quedan datos) o *Persona* (app móvil).
- **Estado** es `Pendiente`, `OK (fecha)` o `Fallo`.
- Un fallo se registra en la sección "Registro de fallos" del final.

## Preparación

| Elemento | Valor |
| --- | --- |
| Proyecto Supabase | `mudaro_app` con la migración `20261207185400` aplicada (07/12/2026, con `apply_migration`; queda registrada en el historial) |
| Sesión simulada (SQL) | `request.jwt.claims` con el id de la cuenta y rol `authenticated` |
| Datos de prueba | Dos empresas. En la empresa A: un operario con cuenta vinculada a su persona (`crew_members.user_id`), un compañero, un administrador y un vehículo. Trabajos en todos los estados (`scheduled`, `in_progress`, `delivered`, `closed`, `cancelled`), uno no asignado al operario, uno con incidencia, actas y fotos, y un pedido con tres direcciones. En la empresa B, un trabajo entregado. Todo creado dentro del propio bloque. No uses datos reales de clientes |

**Ejecución de las secciones A a D (07/12/2026).** Un único bloque SQL en `mudaro_app`: crea las funciones de la migración (sin aplicarla), dos empresas de prueba con NIF ficticio y país `ES`, tres cuentas `@test.invalid`, diez trabajos (todos los estados, uno sin asignar al operario y uno de la otra empresa), actas, fotos e incidencias. Simula las sesiones con `request.jwt.claims` y los roles `anon` y `authenticated`, recoge cada resultado y acaba con un error forzado, así Postgres lo deshace todo. Después se comprobó que no quedaron funciones, índice, empresas ni cuentas. Resultado: 27 casos de 27 pasan. En D4 la incidencia de prueba llevaba `extra_amount_cents = 5000` y el importe no aparece en la respuesta.

## A. Acceso

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| A1 | Sin sesión | Con rol `anon`, las cuatro funciones públicas dan `permission denied` | Claude | OK (07/12/2026) |
| A2 | Función interna | Con rol `authenticated`, `operator_done_jobs` da `permission denied` | Claude | OK (07/12/2026) |
| A3 | Cuenta sin persona | Un administrador sin `crew_members.user_id` recibe `42501` en `operator_history`, `operator_history_search` y `operator_history_job` | Claude | OK (07/12/2026) |
| A4 | Cuenta o empresa desactivada | Con `company_users.active = false` o con la empresa desactivada, `current_crew_member_id()` es null y las funciones dan `42501` | Claude | OK (07/12/2026) |
| A5 | Persona vinculada | `current_crew_member_id()` devuelve el id de la persona del operario | Claude | OK (07/12/2026) |

## B. Qué trabajos ve

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| B1 | Solo hechos | `operator_history()` devuelve los trabajos `delivered` y `closed` del operario, y ninguno `scheduled`, `in_progress` ni `cancelled` | Claude | OK (07/12/2026) |
| B2 | Solo los suyos | No aparece el trabajo de la empresa A en el que no está asignado | Claude | OK (07/12/2026) |
| B3 | Aislamiento | No aparece el trabajo de la empresa B. `operator_history_job` con su id da `P0002` | Claude | OK (07/12/2026) |
| B4 | Ficha ajena | `operator_history_job` con un trabajo no asignado, uno `scheduled` o un id inventado da `P0002` | Claude | OK (07/12/2026) |
| B5 | Origen y destino | En el pedido de tres direcciones, `origin` es la de menor `sort_order` y `destination` la de mayor, de la versión del inventario del orçamento del trabajo | Claude | OK (07/12/2026) |
| B6 | Número | `number` es el entero de `shipments.number`. El prefijo `MD-` lo pone la app | Claude | OK (07/12/2026) |
| B7 | Incidencias | `incident_count` cuenta todas las incidencias del trabajo, abiertas y resueltas | Claude | OK (07/12/2026) |

## C. Paginación y búsqueda

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| C1 | Orden | Del más nuevo al más antiguo por `scheduled_start`, y por `id` descendente si coinciden | Claude | OK (07/12/2026) |
| C2 | Cursor | Recorrer con `p_limit = 2` y el cursor del último devuelve todos los trabajos una sola vez, también con dos trabajos a la misma hora | Claude | OK (07/12/2026) |
| C3 | Ventana | Con `p_from`, no sale nada anterior a esa fecha | Claude | OK (07/12/2026) |
| C4 | Parámetros | Cursor a medias, `p_limit` 0 o 51 dan `22023` | Claude | OK (07/12/2026) |
| C5 | Buscar por cliente y dirección | Parte del nombre del cliente o de cualquier dirección del trabajo, sin distinguir mayúsculas, lo encuentra | Claude | OK (07/12/2026) |
| C6 | Buscar por número | `MD-0821`, `md0821`, `0821` y `821` encuentran el envío 821. `Rua 821` no lo encuentra por número | Claude | OK (07/12/2026) |
| C7 | Comodines | `%` y `_` en la búsqueda se tratan como texto, no devuelven todo | Claude | OK (07/12/2026) |
| C8 | Longitud | Menos de 2 o más de 100 caracteres (tras quitar espacios) dan `22023` | Claude | OK (07/12/2026) |
| C9 | Búsqueda sin ventana | Encuentra trabajos más antiguos que la ventana reciente, siempre suyos | Claude | OK (07/12/2026) |

## D. Ficha y privacidad de precios (RNF-03)

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| D1 | Contenido | Trae actas de recogida y entrega (firmante y hora), fotos por momento, incidencias, compañeros, vehículos, `actual_hours`, `actual_km` y `closed_at` | Claude | OK (07/12/2026) |
| D2 | Entregado sin cerrar | `actual_hours`, `actual_km` y `closed_at` vienen a null | Claude | OK (07/12/2026) |
| D3 | Compañeros | No incluye a quien llama. El jefe de equipo va primero | Claude | OK (07/12/2026) |
| D4 | Sin precios | Ninguna clave de la respuesta de las tres funciones contiene importes ni ids que lleven a ellos: no hay `extra_amount_cents`, `quote_id`, `price`, `cost` ni `cents` | Claude | OK (07/12/2026) |
| D5 | Sin rutas de ficheros | No hay `file_path`, `signature_path` ni `document_path` (RNF-05) | Claude | OK (07/12/2026) |
| D6 | Sin escritura | Las funciones son `stable`: no cambian nada (comprobar que `updated_at` del trabajo no se mueve) | Claude | OK (07/12/2026) |

## E. App móvil

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| E1 | Lista real | Con una cuenta de operario, el Historial muestra sus trabajos entregados y cerrados del mes actual y del anterior | Persona | Pendiente |
| E2 | Ficha | Al tocar un trabajo se ve su ficha con los mismos datos que el panel, sin importes | Persona | Pendiente |

## Registro de fallos

| Fecha | Caso | Qué pasó | Corrección |
| --- | --- | --- | --- |
