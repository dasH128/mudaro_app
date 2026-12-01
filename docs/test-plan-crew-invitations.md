# Mudaro · Plan de pruebas de la invitación de operarios (RF-03)

Fecha: 01/12/2026
Alcance: invitar a una persona del equipo (`crew_members`) a la app del operario, aceptar la invitación y vincular la cuenta, y dar de baja o reactivar a la persona con su cuenta. Incluye las migraciones `20261130100000` y `20261201100000`, la Edge Function `invite-crew-member` y la sección "Acesso à app" de Equipa en `apps/company`.
Fuera de alcance: la app móvil (Flutter) y el inicio de sesión del operario en ella; las políticas RLS del rol operario (pendiente nº 2 de `docs/mobile-guideline.md`); soportar varias empresas por persona; el límite de peticiones de `invite-crew-member`.
Fuentes: `docs/requirement-mvp.md` (RF-03, RF-04), `docs/architecture-system.md` (invitar operarios), `docs/mobile-guideline.md` (sección 12) y `docs/test-plan-quotes-5.md` (formato).

## Cómo usar este documento

- Cada caso tiene un **criterio de aceptación**: el caso pasa solo si se cumple tal cual está escrito.
- **Quién** indica quién ejecuta el caso: *Claude* (consultas SQL dentro de un bloque que termina con un error forzado, así Postgres deshace todo y no quedan datos) o *Persona* (panel, correo y móvil).
- **Estado** es `Pendiente`, `OK (fecha)` o `Fallo`.
- Un fallo se registra en la sección "Registro de fallos" del final.

## Preparación

| Elemento | Valor |
| --- | --- |
| Proyecto Supabase | `mudaro_app` (`hqatdrtcasoxlgucsjyh`) con las migraciones `20261130100000` y `20261201100000` aplicadas a mano. No aparecen en `list_migrations` porque no se registraron en el historial (ver "Limitaciones conocidas") |
| Edge Function | `invite-crew-member` desplegada (versión 1 el 01/12/2026), con verificación de JWT activa |
| Variables de la función | `COMPANY_APP_URL`, `RESEND_API_KEY` y `RESEND_FROM`, las mismas de `create-company` y `resend-invite` |
| Sesión simulada (SQL) | `request.jwt.claims` con el id de un administrador activo y rol `authenticated`. Para el aislamiento, un segundo administrador de otra empresa. `create_crew_invitation` se llama con el rol `service_role`, como la Edge Function |
| Datos de prueba | Dos empresas de prueba, cada una con un administrador y personas en `crew_members` creadas dentro del propio bloque de pruebas. Un email que no exista en Auth y otro con cuenta. No uses datos ni correos reales de clientes |
| Para los casos de Persona | Dos cuentas de correo reales que controles (una por invitación). `apps/company` en local (`pnpm dev --filter=company`) con `COMPANY_APP_URL` apuntando a ella |

**Ejecución de las secciones A a D (01/12/2026).** Dos bloques SQL (A, y B a D juntos). Cada uno crea sus empresas, usuarios de Auth, personas e invitaciones de prueba, simula las sesiones con `request.jwt.claims` y los roles `authenticated`, `anon` y `service_role`, recoge cada resultado y acaba con un error forzado, de modo que Postgres lo deshace todo. Resultado: 27 comprobaciones en A, 14 en B, 9 en C y 8 en D (58 en total); todas pasan salvo la de la columna de token de D4, que se corrigió y repitió el mismo día (58 de 58). Los datos de las empresas de prueba usan NIF inventados válidos y emails `@test.invalid`. En D4 la comprobación de auditoría se hizo sobre toda la tabla: incluyó los eventos `crew_invitation_*` creados dentro del propio bloque de pruebas y los 4 reales de las pruebas del panel.

## A. Crear la invitación (`create_crew_invitation`)

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| A1 | Crear | Con un administrador, una persona activa sin cuenta y un email libre, devuelve `invitation_id`, el nombre de la persona y el nombre comercial de la empresa. La fila tiene `role = 'operator'`, `crew_member_id` de la persona, `name` y `phone` copiados de ella y el email en minúsculas | Claude | OK (01/12/2026) |
| A2 | Auditoría | Queda un evento `crew_invitation_created` con `entity = 'crew_member'` y el id de la persona. Su `data` lleva el nombre de quien invita y el id de la invitación, sin el email | Claude | OK (01/12/2026) |
| A3 | Permisos | `authenticated` y `anon` no pueden ejecutar la función (`permission denied`). Solo `service_role` | Claude | OK (01/12/2026) |
| A4 | Solo administradores de esa empresa | Con el id de un operario, de un administrador de otra empresa o de un administrador desactivado da `not_allowed` | Claude | OK (01/12/2026) |
| A5 | Persona de otra empresa | Da `crew_member_not_found` y no crea nada | Claude | OK (01/12/2026) |
| A6 | Persona inactiva | Da `crew_member_inactive` | Claude | OK (01/12/2026) |
| A7 | Persona con cuenta | Con `user_id` relleno da `already_has_account` | Claude | OK (01/12/2026) |
| A8 | Email inválido | `sin-arroba`, vacío y 255 caracteres dan `invalid_email` | Claude | OK (01/12/2026) |
| A9 | Email con cuenta | Un email de un `company_users` (de esta empresa o de otra) da `email_in_use`. Un email de una cuenta de Auth confirmada sin `company_users` (alguien del equipo Mudaro) también | Claude | OK (01/12/2026) |
| A10 | Cuenta sin confirmar de esta misma persona | Un email de una cuenta de Auth sin confirmar (invitación anterior que no se abrió) no da error: se puede reinvitar | Claude | OK (01/12/2026) |
| A11 | Invitación viva en otro sitio | Un email con una invitación pendiente de otra empresa, de otra persona de esta empresa o del administrador de una empresa da `email_pending_elsewhere` | Claude | OK (01/12/2026) |
| A12 | Reenviar | Invitar dos veces a la misma persona deja la primera con `revoked_at` y una sola pendiente. También al cambiar de email | Claude | OK (01/12/2026) |
| A13 | Una pendiente por persona | Insertar a mano una segunda pendiente para la misma persona da `23505` (`invitations_pending_crew_member_idx`) | Claude | OK (01/12/2026) |
| A14 | Solo operarios con persona | Insertar una invitación con `crew_member_id` y `role = 'administrator'` da `23514` (`invitations_crew_member_role_check`) | Claude | OK (01/12/2026) |
| A15 | Persona de otra empresa por clave | Insertar una invitación con la persona de una empresa y el `company_id` de otra da `23503` (`invitations_crew_member_fkey`) | Claude | OK (01/12/2026) |
| A16 | Empresa desactivada | Da `company_deactivated` | Claude | OK (01/12/2026) |

## B. Aceptar la invitación (`accept_invitation`)

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| B1 | Aceptar y vincular | Con la sesión del invitado (claim `email` = el de la invitación) devuelve el id de la empresa; existe su `company_users` con `role = 'operator'`, nombre y teléfono de la invitación; `crew_members.user_id` apunta a su cuenta; la invitación tiene `accepted_at` | Claude | OK (01/12/2026) |
| B2 | Auditoría | Quedan `crew_member_linked` (sobre la persona) e `invitation_accepted` (sobre la invitación) | Claude | OK (01/12/2026) |
| B3 | Idempotente | Llamarla otra vez devuelve la misma empresa y no crea un segundo `company_users` ni otro evento | Claude | OK (01/12/2026) |
| B4 | Conserva el historial | La persona sigue siendo la misma fila (mismo id) y mantiene sus asignaciones (`assignments`) y su histórico | Claude | OK (01/12/2026), sin probar `assignments`: la tabla exige trabajos y la prueba no los crea. Se comprobó la misma fila y su histórico |
| B5 | Persona desactivada antes de aceptar | Devuelve `null`, no se crea `company_users` y `crew_members.user_id` sigue vacío | Claude | OK (01/12/2026) |
| B6 | Persona ya vinculada a otra cuenta | Con una invitación viva de una persona que ya tiene `user_id`, devuelve `null` y la invitación no se consume | Claude | OK (01/12/2026) |
| B7 | Invitación caducada o revocada | Con `expires_at` en el pasado o con `revoked_at`, devuelve `null` | Claude | OK (01/12/2026) |
| B8 | Sin sesión | Sin `auth.uid()` da `not authenticated` (`28000`) | Claude | OK (01/12/2026) |
| B9 | Regresión: administrador | La invitación de un administrador (sin `crew_member_id`) se acepta como antes: `company_users` con rol `administrator`, sin vínculo a ninguna persona | Claude | OK (01/12/2026) |

## C. Baja y reactivación (`set_crew_member_active`)

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| C1 | Baja con cuenta | Desactivar a una persona con cuenta de operario pone `company_users.active = false`. `current_company_id()` devuelve `null` para esa cuenta. El evento lleva `accountChanged = true` | Claude | OK (01/12/2026) |
| C2 | Reactivar | Reactivar a la persona vuelve a poner la cuenta activa y `current_company_id()` devuelve su empresa | Claude | OK (01/12/2026) |
| C3 | Baja sin cuenta | No toca ningún `company_users`. El evento lleva `accountChanged = false` | Claude | OK (01/12/2026) |
| C4 | Revoca el convite pendiente | Desactivar a una persona con invitación pendiente la deja con `revoked_at` | Claude | OK (01/12/2026) |
| C5 | No toca a un administrador | Con `crew_members.user_id` apuntando (a la fuerza) a un administrador, desactivar a la persona no desactiva su cuenta | Claude | OK (01/12/2026) |
| C6 | Persona de otra empresa | Da `crew member not found` (`P0002`) | Claude | OK (01/12/2026) |
| C7 | Sin permiso | Con un operario o sin sesión da `not allowed` (`42501`) | Claude | OK (01/12/2026) |
| C8 | Sin cambio | Activar a una persona ya activa no hace nada y no escribe en `audit_log` | Claude | OK (01/12/2026) |

## D. Lectura y escritura de `invitations` (RLS, RNF-01)

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| D1 | Aislamiento | El administrador de una empresa lee sus invitaciones y ve 0 de las de otra | Claude | OK (01/12/2026) |
| D2 | Operario | Un operario no lee ninguna invitación (0 filas) | Claude | OK (01/12/2026) |
| D3 | Sin escritura | `insert`, `update` y `delete` sobre `invitations` con el rol `authenticated` dan `permission denied` | Claude | OK (01/12/2026) |
| D4 | Sin secretos | `invitations` no tiene columna de token ni de enlace, y `audit_log` de `crew_invitation_created`, `crew_invitation_sent` y `crew_invitation_link_generated` no contiene el email ni el enlace | Claude | OK (01/12/2026). La primera ejecución falló por `invitations.token_hash` (ver registro de fallos); repetida tras la migración `20261201200000` |

## E. Edge Function `invite-crew-member`

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| E1 | Método | Un `GET` con la clave anónima devuelve 405 `method_not_allowed` | Claude | OK (01/12/2026): `GET` con la clave anónima devuelve 405 `method_not_allowed` |
| E2 | Sin sesión de empresa | Un `POST` con la clave anónima como `Authorization` (JWT válido pero sin usuario) devuelve 401 `unauthorized`. Sin ninguna cabecera la puerta de enlace devuelve 401 | Claude | OK (01/12/2026): `POST` con la clave anónima devuelve 401 `unauthorized` (lo decide la función); sin cabecera, 401 `UNAUTHORIZED_NO_AUTH_HEADER`; con un Bearer inventado, 401 `UNAUTHORIZED_INVALID_JWT_FORMAT` (los dos últimos, de la puerta de enlace) |
| E3 | Operario | Con la sesión de un operario devuelve 401 `unauthorized` | Persona | Pendiente |
| E4 | Cuerpo inválido | Con sesión de administrador, un `crewMemberId` que no es UUID, un email mal formado o un `mode` distinto de `email` y `link` devuelve 400 `invalid_input` | Persona | Pendiente |
| E5 | La empresa sale de la sesión | Con un `crewMemberId` de otra empresa devuelve 404 `crew_member_not_found`. No hay campo para elegir empresa | Persona | Pendiente |
| E6 | Modo `link` | Devuelve 200 con `invitationId` y `link`. El enlace es `COMPANY_APP_URL/auth/confirm?token_hash=…&type=invite`. No se envía ningún correo. La invitación queda sin `sent_at` | Persona | OK (01/12/2026), con el panel: el enlace sale como `http://localhost:3001/auth/confirm?token_hash=…&type=invite` (114 caracteres) y las invitaciones quedan sin `sent_at`. No se comprobó a mano que no salga ningún correo |
| E7 | Modo `email` | Devuelve 200 con `invitationId` y sin `link`. La invitación tiene `sent_at`. Llega un correo | Persona | Bloqueado (01/12/2026): falta configurar el envío de correo; no se prueba hasta entonces |
| E8 | Errores de la base | `email_in_use`, `email_pending_elsewhere`, `crew_member_inactive` y `already_has_account` devuelven 409; `invalid_email`, 400. El cuerpo lleva el `code` | Persona | Parcial (01/12/2026): `email_in_use` probado desde el panel (409, mensaje "Este email já tem conta na Mudaro"). El resto de códigos solo con SQL (secciones A y B) |
| E9 | Auditoría de envío | Tras E6 y E7 hay un evento `crew_invitation_link_generated` y otro `crew_invitation_sent`, sobre la persona, sin el email ni el enlace | Claude | Parcial (01/12/2026): hay 2 eventos `crew_invitation_link_generated` y 2 `crew_invitation_created`, sobre personas y sin email ni enlace. Falta `crew_invitation_sent`, que solo escribe el modo email: bloqueado hasta configurar el envío de correo (E7) |

## F. Panel de Equipa (`apps/company`)

Con la sesión de un administrador, en `/pt/team?person=<id>`.

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| F1 | Persona sin cuenta | Una persona activa sin cuenta muestra "Acesso à app" con el campo email y los botones "Enviar por email" y "Gerar link" | Persona | OK (01/12/2026), con "Operario Prueba 1" (persona nueva sin cuenta): sección "Acesso à app" con el campo email y los botones "Enviar por email" y "Gerar link" |
| F2 | Gerar link a la primera | Con un email libre, el primer clic en "Gerar link" muestra el enlace, el botón "Copiar link" y la nota de que solo se ve ahora. No hace falta pulsar dos veces. La sección pasa a "convite pendente" sin perder el enlace | Persona | OK (01/12/2026): el primer clic en "Gerar link" muestra el enlace, "Copiar link" y la nota, y la sección pasa a convite pendente sin perderlo |
| F3 | Copiar | "Copiar link" copia el enlace completo y el botón dice "Copiado" unos segundos | Persona | OK (01/12/2026): "Copiar link" pasa a "Copiado" (la escritura al portapapeles funcionó). No se leyó el contenido copiado |
| F4 | Enviar por email | El primer clic muestra "Convite enviado para …". Llega el correo con el texto "A empresa X convidou-o a usar a app da Mudaro" y el enlace. El mensaje no desaparece al refrescarse la ficha | Persona | Bloqueado (01/12/2026): falta configurar el envío de correo; no se prueba hasta entonces |
| F5 | Convite pendente | Muestra el email, la fecha de envío o de creación y la de caducidad (7 días). Los botones pasan a "Reenviar por email" y "Gerar link novo" | Persona | OK (01/12/2026): "Convite por link para operario1.prueba@test.com, criado a 01/12. Expira 08/12." y los botones "Reenviar por email" y "Gerar link novo" |
| F6 | Reenviar invalida el anterior | Generar un enlace nuevo con el anterior sin abrir: el primero falla al abrirlo (`invalid`) y el segundo funciona | Persona | OK (01/12/2026): con el primer enlace sin abrir, "Gerar link novo" crea otro. El primero da "Esta invitación ya no es válida" y el segundo funciona |
| F7 | Errores | Email mal escrito: error en el campo. Email con cuenta: "Este email já tem conta na Mudaro". Email con invitación de otra persona: "já tem um convite pendente". Lo escrito no se borra en ningún caso | Persona | Parcial (01/12/2026): email mal escrito ("Indica um email válido", borde rojo) y email con cuenta ("Este email já tem conta na Mudaro. Usa outro email.") bien, y lo escrito no se borra. Falta el caso de invitación pendiente de otra persona |
| F8 | Persona inactiva | No muestra la sección "Acesso à app" | Persona | OK (01/12/2026): con la persona inactiva no hay sección "Acesso à app", y la baja revocó su convite pendiente |
| F9 | Aviso al desactivar | Al desactivar a una persona con cuenta o con convite, el diálogo añade "Se a pessoa já tem conta na app, deixa de poder entrar." Sin cuenta ni convite, no | Persona | OK (01/12/2026): con una persona con cuenta (Operario Prueba 1, sin confirmar) y con una con convite pendiente (Operario Prueba 2) el diálogo añade "Se a pessoa já tem conta na app, deixa de poder entrar.". No se probó el caso sin cuenta ni convite |
| F10 | Histórico | La ficha lista "Convite enviado por email", "Link de convite copiado" y, tras aceptar, "Aceitou o convite" | Persona | OK (01/12/2026): la ficha de Operario Prueba 1 lista "Aceitou o convite" y dos "Link de convite copiado", además de la baja y la reactivación. No se probó "Convite enviado por email" |
| F11 | Otra persona | Pasar a otra persona con el anterior/siguiente muestra su formulario vacío, sin el enlace ni el email de la anterior | Persona | OK (01/12/2026), con Operario Prueba 2 (con el enlace generado) y Operario Prueba 3 (sin cuenta): al pasar a la 3 con la flecha, el email sale vacío y no hay enlace, mensaje ni error. Al volver a la 2 aparece el convite pendiente con su email y sin el enlace |
| F12 | Idiomas | En `/es/team` y `/en/team` los textos de la sección y de los errores salen en ese idioma | Persona | OK (01/12/2026): en `/es/team` y `/en/team` la sección sale en ese idioma ("Acceso a la app", "Invitación por enlace para…" y "App access", "Link invitation for…") |

## G. Flujo del operario, de punta a punta

| ID | Prueba | Criterio de aceptación | Quién | Estado |
| --- | --- | --- | --- | --- |
| G1 | Abrir el enlace | El enlace abre `/auth/confirm` con un botón. Abrirlo (incluso varias veces) no consume el token | Persona | OK (01/12/2026): el enlace abre `/es/auth/confirm` con el botón "Aceptar invitación". Solo se probó una apertura antes de pulsar, no varias |
| G2 | Definir contraseña | Pulsar el botón lleva a `/auth/set-password`. Con una contraseña válida, la persona acaba en `/no-access` con el motivo de operario | Persona | OK (01/12/2026): el botón lleva a "Define tu contraseña"; con la contraseña de prueba, la persona acaba en `/no-access` ("El panel web es para administradores… Entra allí con el mismo email") |
| G3 | Vínculo | La ficha pasa a "Já tem conta na app", el email del convite deja de verse y el histórico recoge "Aceitou o convite". La persona conserva sus trabajos asignados | Persona | OK (01/12/2026): en la base, cuenta `operator` activa, `crew_members.user_id` vinculado, invitación aceptada y `crew_member_linked`. En el panel, la ficha muestra "Já tem conta na app", no muestra el email del convite y el histórico recoge "Aceitou o convite". No se comprobó que conserve trabajos asignados: no tenía ninguno |
| G4 | Inicio de sesión posterior | La persona inicia sesión en `/pt/login` con su email y contraseña y llega a `/no-access` (el panel web es para administradores) | Persona | OK (01/12/2026): cerrar sesión y entrar en `/pt/login` con el email y la contraseña lleva a `/pt/no-access` |
| G5 | Enlace ya usado | Abrir otra vez el enlace tras aceptarlo no crea nada y muestra el error de enlace inválido | Persona | OK (01/12/2026): reabrir el enlace ya usado da "Esta invitación ya no es válida" y no crea nada |
| G6 | Baja | Con la persona desactivada, su inicio de sesión da el acceso bloqueado por cuenta desactivada. Al reactivarla, vuelve a funcionar | Persona | OK (01/12/2026): la baja se hizo con `set_crew_member_active` con la identidad del administrador. Con la sesión del operario, `/no-access` pasó a "A tua conta foi desativada"; al reactivar volvió el mensaje de rol. No se probó un inicio de sesión nuevo con la cuenta desactivada |
| G7 | Cambio de empresa | Con el mismo email, otra empresa recibe `email_in_use`. Con otro email, la invitación se acepta y se crea una cuenta nueva en la otra empresa | Persona | Pendiente |
| G8 | Dos empresas a la vez | Con una invitación pendiente de la empresa A, la empresa B no puede invitar al mismo email (`email_pending_elsewhere`) | Persona | Pendiente |
| G9 | Sin claves en el navegador | Ningún valor de `SUPABASE_SERVICE_ROLE_KEY` aparece en `apps/company` (búsqueda en el código) ni en las respuestas del navegador de las acciones | Claude | OK en el código (01/12/2026): `SERVICE_ROLE` no aparece en `apps/` ni `packages/` (ni en los `.env` locales de las apps, ni en los `.env.example`), no hay variables `NEXT_PUBLIC_` con `SECRET`, `SERVICE`, `PRIVATE` o `RESEND`, y `.env*` está en `.gitignore`. Sin comprobar las respuestas del navegador |

## Criterio de salida

1. Todos los casos están en `OK`.
2. Las secciones A, B, C, D y G7 y G8 pasan sin excepción: son las que protegen que una persona no acabe en una empresa que no es la suya.
3. Quedan registradas las limitaciones conocidas, que no son fallos:
   - una cuenta es de una sola empresa; quien cambia de empresa usa otro email (decisión del piloto);
   - `invite-crew-member` no limita la frecuencia de invitaciones por administrador;
   - el modo email (E7, F4 y la parte de E9 que falta) no se ha probado: falta configurar el envío de correo. Hasta entonces, usar solo el modo enlace;
   - el operario acaba en `/no-access` tras definir la contraseña: falta el texto y los enlaces de descarga de la app;
   - la caducidad de 7 días de la invitación es provisional;
   - el evento "Link de convite copiado" se registra al generar el enlace, no al copiarlo;
   - `20261130100000` y `20261201100000` se aplicaron a mano y no están en el historial de migraciones de Supabase: si se usa `supabase db push`, habrá que registrarlas con `supabase migration repair --status applied` o fallará (`42701`).

## Registro de fallos

| Caso | Fecha | Qué se vio | Qué se esperaba | Estado |
| --- | --- | --- | --- | --- |
| D4 | 01/12/2026 | `invitations` tiene una columna `token_hash` que no crea ninguna migración del repositorio (existe solo en la base remota). Está a `null` en las 4 invitaciones, incluidas las 2 de operarios, y ninguna función la escribe | Que `invitations` no tenga columna de token (la invitación no guarda token: el enlace lo genera Supabase Auth) | Origen: la primera versión de `20261025100200` creaba la columna y el 01/11/2026 (commit `ae3dfa4`) se quitó de las migraciones al pasar a los enlaces de Auth, pero la base ya las tenía aplicadas. No filtra nada: el dato está vacío. Corregido (01/12/2026) con la migración `20261201200000_drop_invitations_token_hash.sql`. D4 repetido: `invitations` ya no tiene columna ni índice de token, los 4 eventos reales de `crew_invitation_*` no llevan email ni enlace, y los tipos están regenerados |
| F2 | 01/12/2026 | Al pulsar "Gerar link", el botón "Enviar por email" cambia a "A enviar…" aunque la acción sea generar el enlace (comparten el estado de carga) | Que solo cambie el botón pulsado | Abierto, menor |
| G1 | 01/12/2026 | La página de confirmación del enlace (`/auth/confirm`) y el error de enlace inválido usan el texto del administrador: "El equipo de Mudaro ha creado una cuenta para ti… empezar a configurar tu empresa" y "Pide una nueva al equipo de Mudaro". Un operario debería leer que lo invitó el administrador de su empresa | Texto adecuado al operario | Abierto, menor. Habría que pasar el rol al enlace o leerlo de la invitación |
| G2 | 01/12/2026 | Abrir el enlace con el administrador conectado sustituye su sesión en ese navegador (el administrador quedó desconectado y tiene que iniciar sesión otra vez) | Es el comportamiento esperado de Auth al verificar el token, pero conviene probar siempre el enlace en otro perfil o en una ventana privada | No es un fallo. Anotado para quien pruebe |
| A1 | 01/12/2026 | `create_crew_invitation` fallaba con `42703 column "name" does not exist`: leía `companies.name` y la columna es `trade_name`. La Edge Function respondía 500 y el panel mostraba "Não foi possível enviar o convite" | Crear la invitación | Corregido (01/12/2026) con la migración `20261201100000`. Detectado probando el panel, no con SQL |
| F2, F4 | 01/12/2026 | El primer clic en "Gerar link" cambiaba la vista a "convite pendente" pero no mostraba el enlace; solo aparecía al pulsar otra vez. Lo mismo ocurría con el mensaje de envío por email | El enlace y el mensaje se ven a la primera | Corregido (01/12/2026): la clave del formulario dependía del convite y lo montaba de nuevo al crearlo; ahora solo depende de la persona. Pendiente de repetir F2 y F4 en el navegador |
