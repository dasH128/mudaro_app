# Mudaro · Plan de pruebas de los documentos del vehículo (RF-70, RF-71)

Fecha: 12/12/2026
Alcance: la migración `20261212150000_vehicle_documents.sql` (tabla `vehicle_documents`, bucket `vehicle-documents`, `save_vehicle_document` y `delete_vehicle_document`), la sección "Documentos e prazos" de la ficha del vehículo y el aviso de Frota en `apps/company`.
Fuera de alcance: el aviso en la agenda (RF-72, P2), el email de aviso (M12) y la confirmación legal con el IMT (D5).
Fuentes: `docs/plan-vehicle-documents.md`, `docs/requirement-mvp.md` (RF-70, RF-71) y `docs/test-plan-crew-invitations.md` (formato).

## Cómo usar este documento

- Cada caso tiene un **criterio de aceptación**: el caso pasa solo si se cumple tal cual está escrito.
- **Quién** indica quién ejecuta el caso: *Claude* (consultas SQL dentro de un bloque que termina con un error forzado, así Postgres deshace todo y no quedan datos) o *Persona* (panel en el navegador).
- **Estado** es `Pendiente`, `OK (fecha)` o `Fallo`.
- Un fallo se registra en la sección "Registro de fallos" del final.

## Preparación

| Elemento | Valor |
| --- | --- |
| Proyecto Supabase | `mudaro_app` (`hqatdrtcasoxlgucsjyh`) con `20261212150000_vehicle_documents` aplicada a mano el 12/12/2026 y `pnpm db:types` ejecutado |
| Sesión simulada (SQL) | `request.jwt.claims` con el id de un administrador activo y rol `authenticated`. Para el aislamiento, un operario de la misma empresa y un administrador de otra |
| Para los casos de Persona | `apps/company` en local (`pnpm dev --filter=company`) con una cuenta de administrador y otra de operario si la hay. Un PDF y una foto de menos de 5 MB y un fichero de más de 5 MB. No uses documentos reales de clientes |

**Validación local (12/12/2026).** Antes de aplicarla, la migración se ejecutó en un Postgres embebido (PGlite) con el esquema mínimo que toca (empresas, usuarios, vehículos, `audit_log` y un `storage` simulado): 21 comprobaciones de 21 pasan (casos A1 a A12, B1 a B7, C1 y el bucket). Esto valida la lógica SQL; **no** prueba las políticas reales de Storage ni sustituye las pruebas en `mudaro_app`. La lógica de caducidad de `features/fleet/domain/documents.ts` (hoy, a 30 días, a 31 días, sin fecha) también se comprobó con un script: 8 de 8.

**Ejecución de las secciones A y B en `mudaro_app` (12/12/2026).** Un bloque SQL que crea dos empresas de prueba (NIF válidos libres, nombres "Teste Docs A" y "Teste Docs B"), tres usuarios de Auth con emails `@test.invalid` (administrador y operario de A, administrador de B) y tres vehículos; simula las sesiones con `request.jwt.claims` y los roles `authenticated` y `anon`, y acaba con un error forzado, así que Postgres lo deshace todo. Resultado: 16 de 16 (A1 a A11 y B1 a B5). Después se comprobó que no quedaba ningún usuario, empresa ni documento de prueba. B6 (políticas de Storage con ficheros reales) queda para la prueba en el navegador.

**Prueba en el navegador (12/12/2026).** Hecha por Claude en `apps/company` local (puerto 3001) con la sesión de administrador ya abierta, sobre el vehículo "Bonbonil 1" de la empresa del usuario. Ficheros de prueba generados (PDF de 1 KB, PNG, PDF de 6 MB y `.txt`); el arrastre se simuló con un evento `drop`. Al final se eliminaron los dos documentos de prueba desde la ficha: quedan 0 documentos y 0 ficheros en el bucket. Los 5 eventos de historial (`vehicle_document_*`) se quedan, porque `audit_log` es inmutable (RNF-08).

## A. Base de datos (`save_vehicle_document`, `delete_vehicle_document`)

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| A1 | Alta | Un administrador da de alta una IPO con caducidad, notas y ruta de fichero de su vehículo; queda la fila y un evento `vehicle_document_added` con `entity = 'vehicle'` | Claude | OK (12/12/2026) |
| A2 | Un documento por tipo | Una segunda IPO en el mismo vehículo da `23505` | Claude | OK (12/12/2026) |
| A3 | "Outro" | Sin nombre da `22023`; dos "Outro" con nombres distintos en el mismo vehículo se guardan | Claude | OK (12/12/2026) |
| A4 | Renovar | Cambiar la caducidad y el fichero devuelve la ruta anterior en `replaced_file_path` y deja un `vehicle_document_updated` con `fromExpiresOn`, `toExpiresOn` y `fileChanged = true` | Claude | OK (12/12/2026) |
| A5 | Sin cambios | Guardar los mismos valores no deja evento ni devuelve ruta | Claude | OK (12/12/2026) |
| A6 | Quitar fichero | `p_remove_file = true` deja `file_path` vacío y devuelve la ruta anterior | Claude | OK (12/12/2026) |
| A7 | Tipo fijo | Editar con otro tipo da `22023` | Claude | OK (12/12/2026) |
| A8 | Ruta ajena | Una ruta de fichero de otro vehículo o empresa da `22023` | Claude | OK (12/12/2026) |
| A9 | Otra empresa | Un vehículo o documento de otra empresa da `P0002` | Claude | OK (12/12/2026) |
| A10 | Fecha | Una caducidad anterior a 2000 da `23514` | Claude | OK (12/12/2026) |
| A11 | Eliminar | Devuelve la ruta del fichero y deja `vehicle_document_deleted` | Claude | OK (12/12/2026) |

## B. Permisos y aislamiento (RNF-01, RNF-03)

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| B1 | Lectura del administrador | Lee los documentos de su empresa y ninguno de otra | Claude | OK (12/12/2026) |
| B2 | Operario | No lee ningún documento y las dos funciones dan `42501` | Claude | OK (12/12/2026) |
| B3 | Sin sesión | `anon` no lee la tabla ni ejecuta las funciones | Claude | OK (12/12/2026) |
| B4 | Escritura directa | `insert`, `update` y `delete` sobre la tabla dan `42501` | Claude | OK (12/12/2026) |
| B5 | Bucket | El bucket `vehicle-documents` es privado, con límite de 5 MB y solo PDF, JPEG y PNG | Claude | OK (12/12/2026) |
| B6 | Políticas de Storage | Un administrador sube a `<su empresa>/<su vehículo>/`; no puede subir a la carpeta de otra empresa ni a un vehículo que no es suyo, ni leer ficheros de otra empresa | Persona | OK (12/12/2026, tras la corrección `20261212160000`) |

## C. Panel (`apps/company`)

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| C1 | Sin documentos | La ficha de un vehículo muestra "Documentos e prazos" con el texto de vacío y "Adicionar documento" | Persona | OK (12/12/2026) |
| C2 | Alta con PDF | Añadir una IPO con validade dd/mm/aaaa y un PDF: aparece con su estado y "Ver ficheiro" abre el PDF en otra pestaña | Persona | OK (12/12/2026) |
| C3 | Tipos disponibles | Con una IPO ya registrada, el desplegable del alta no ofrece IPO; "Outro" sigue saliendo | Persona | OK (12/12/2026) |
| C4 | "Outro" sin nombre | Muestra "Escreve o nome do documento." y no se pierde lo escrito | Persona | OK (12/12/2026) |
| C5 | Estados | Validade de ayer: "Caducou há 1 dia" en rojo. Hoy: "Caduca hoje". En 30 días: "Caduca em 30 dias" en naranja. En 31 días: "Em dia". Sin fecha: "Sem validade" | Persona | Parcial (12/12/2026): vistos "Caducou há 1 dia", "Caduca em 3 dias" y "Sem validade"; "Caduca hoje" y "Em dia" comprobados solo en el script de dominio |
| C6 | Renovar | Editar la IPO con otra fecha y otro fichero: el nuevo se abre y el historial muestra "Inspeção (IPO): validade … → …" | Persona | OK (12/12/2026) |
| C7 | Ficheros no válidos | Un fichero de más de 5 MB o de otro tipo muestra el error y no guarda nada | Persona | OK (12/12/2026) |
| C8 | Eliminar | "Eliminar" pide confirmación; al confirmar desaparece y el historial muestra "Documento eliminado: …" | Persona | OK (12/12/2026) |
| C9 | Aviso de Frota | Con un documento caducado o a caducar en un vehículo activo, Frota muestra el aviso naranja con el número; "Ver documentos" abre la ficha de ese vehículo en la sección. Con el vehículo inactivo, el aviso no cuenta su documento | Persona | Parcial (12/12/2026): aviso y enlace a la sección OK; el caso del vehículo inactivo no se probó para no desactivar el único vehículo de la empresa |
| C10 | Novo veículo | En `/fleet/new`, "Documentos" sale con la insignia "Na ficha" (índice) y "Depois de guardar" (bloque de abajo); Fotos y Manutenção siguen "Em breve" | Persona | OK (12/12/2026) |
| C12 | Zona del fichero | La caja con borde discontinuo y "Escolher ficheiro" abre el selector al pulsar en cualquier punto y con Tab + Enter; arrastrar un PDF encima lo elige. Elegido, muestra nombre y tamaño con "Trocar" y "Tirar"; un fichero de otro tipo o de más de 5 MB avisa en el momento | Persona | OK (12/12/2026) |
| C11 | Idiomas | Las mismas pantallas en `/es` y `/en` no muestran claves sin traducir | Persona | OK (12/12/2026) |

## Limitaciones conocidas

- Si el borrado del fichero sustituido falla en Storage, el documento ya está guardado y el fichero antiguo queda huérfano en el bucket (se registra en el log del servidor). No hay limpieza automática.
- El aviso se calcula al abrir Frota. No hay email ni notificación (M12).

## Registro de fallos

| Fecha | Caso | Qué pasó | Corrección |
| --- | --- | --- | --- |
| 12/12/2026 | B6, C2 | Al subir un PDF desde la ficha sale "Não foi possível enviar o ficheiro". Storage responde 403 "new row violates row-level security policy": en la política de subida, `name` dentro de la subconsulta sobre `vehicles` era `vehicles.name`, no la ruta del fichero | Migración `20261212160000_fix_vehicle_documents_upload_policy.sql` (columna cualificada como `objects.name`). Probada antes en `mudaro_app` en un bloque que se deshace: la actual rechaza (42501), la corregida deja subir al propio vehículo y rechaza vehículo ajeno y otra empresa |
| 12/12/2026 | C7 | Con un fichero de más de 5 MB elegido, pulsar "Guardar" tiraba la página entera a "Algo correu mal": el envío supera el límite de 6 MB de las Server Actions antes de llegar a zod | El formulario no se envía si el fichero no es válido (tipo o tamaño) y lleva el foco al fichero, donde ya se ve el aviso (`vehicle-documents.tsx`) |
| 12/12/2026 | C9 | "Ver documentos" abría la ficha del vehículo pero no bajaba hasta la sección: el panel tiene su propio scroll | La sección baja hasta sí misma al montarse si la URL lleva `#vehicle-documents` |
