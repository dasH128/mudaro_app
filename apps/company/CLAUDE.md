# apps/company · Panel web del transportista

Solo lo usan las empresas registradas. Sirve para que las empresas del piloto gestionen su día a día: pedidos, presupuestos (Orçamentos en la interfaz), agenda, frota y equipo. Dominio previsto: app.mudaro.pt.

Prototipos de cada pantalla en `docs/design/company/<vista>`. Lee su `README.md` antes de implementar una vista.

## Pantallas del MVP

| Pantalla | Ruta | Estado |
| --- | --- | --- |
| Login | `/[lang]/login` | Hecha |
| Recuperar contraseña | `/[lang]/forgot-password` | Hecha |
| Confirmar invitación o recuperación | `/[lang]/auth/confirm` | Hecha (`?type=invite\|recovery`) |
| Definir contraseña | `/[lang]/auth/set-password` | Hecha |
| Acceso bloqueado | `/[lang]/no-access` | Hecha. Motivo calculado en servidor (`blockedReasonOf`): empresa desactivada, cuenta desactivada, operario o cuenta sin empresa. Email de soporte provisional en `app/lib/contact.ts` (pendiente) |
| Início · Operações de hoje | `/[lang]` | Conectada a Supabase (paso 6.8, 20/11/2026): trabajos de hoy (y los que siguen en curso) desde la Agenda, tarjetas de hoy, en curso e incidencias abiertas, aviso con la incidencia abierta más reciente (enlaza a la ficha del trabajo), pedidos por etapa, últimos eventos de los envíos y flota de hoy (en curso, con trabajo hoy, libres). Sin datos para el tipo de mudança ("Mudança integral, T3"), la comparación con ayer ni las notificaciones: no se muestran |
| Orçamentos · Lista | `/[lang]/quotes` | Conectada a Supabase (paso 5.4b, 19/11/2026): todas las versiones con su estado (caducado se calcula con la validez, RF-45), total con IVA (el firmado si está aceptado) y margen (RNF-03); "Prontos para orçamentar" con los pedidos con inventario recibido sin orçamento enviado; indicadores de los últimos 30 días. Cada fila abre la pestaña Orçamentos del pedido. "Novo orçamento" lleva a los pedidos con inventario recibido. Filtros y orden en la URL |
| Novo pedido | `/[lang]/orders/new` | Conectada a Supabase (RF-13, RF-14, RF-19). Crea el pedido con la función `create_order` |
| Pedido criado | `/[lang]/orders/[id]/created` | Datos reales de Supabase. "Gerar link" crea el enlace del cliente (`share_order_link`, RF-15) y lo muestra una sola vez (la base guarda su hash, RNF-02); después sale "Gerar link novo", con confirmación, que anula el anterior. WhatsApp, SMS y Email abren la app del dispositivo con el mensaje escrito (el envío automático, RF-16, sigue pendiente). La dirección del enlace sale de `CLIENT_APP_URL` (19/11/2026) |
| Pedidos · Lista | `/[lang]/orders` | Conectada a Supabase (RF-17). Etapa, vista, búsqueda y paginación en la URL. Desde el 21/11/2026 hay etapa "Cancelados" (RF-69): "Todos" no los muestra ni los cuenta, solo su filtro; tampoco salen en "Próximas mudanças" ni en las cifras del mes |
| Inventário (empresa) | `/[lang]/orders/[id]/inventory` | Conectada a Supabase (RF-19 a RF-27, 18/11/2026). Catálogo real, borrador guardado con `save_inventory_draft` al cambiar de paso y con "Guardar e sair", "Concluir" envía la versión (`submit_inventory`). Con el inventario ya enviado muestra "Editar inventário", que abre una versión nueva |
| Detalhe do pedido | `/[lang]/orders/[id]` | Conectada a Supabase en resumen, direcciones, inventario (versión vigente: la última enviada), historial y notas. Pestaña Orçamentos con las versiones (paso 5.4b). Con el envío ganado, Resumo muestra el trabajo programado y enlaza a la agenda (paso 5.6). Pestaña en la URL (`?tab=`). "Mais ações" (21/11/2026) solo tiene "Cancelar pedido" (RF-69): pide el motivo y llama a `cancel_order`, que cancela también el trabajo programado; con la mudança empezada o hecha explica que no se puede. Un pedido cancelado muestra el aviso con fecha, quién y motivo, el percurso termina en "Cancelado" y queda en solo lectura (sin enlace, sin editar inventário ni nueva versión de orçamento). Pedido criado e Inventário lo tratan como no encontrado |
| Frota | `/[lang]/fleet` | Conectada a Supabase (RF-05). Filtro, búsqueda, orden, vista y vehículo abierto en la URL. Sin ningún vehículo muestra el estado de primer uso (P7-1). Desde el 12/12/2026 el panel es de consulta (`docs/plan-vehicle-edit-page.md`): datos y documentos en lectura, con su estado y "Ver ficheiro", y el botón "Editar veículo". Solo el interruptor Ativo/Inativo sigue en el panel, pidiendo antes el motivo (`set_vehicle_active`). Cada cambio queda en el histórico. Documentos e prazos (RF-70, RF-71), solo para el administrador: un documento por tipo (IPO, seguro, tacógrafo, licença, revisão) y los "Outro" que haga falta, con validade opcional, notas y fichero (PDF, JPEG o PNG, 5 MB, bucket privado `vehicle-documents`, enlaces firmados de 10 minutos). Renovar sustituye fecha y fichero (`save_vehicle_document`). Frota avisa del coste que falta y de los documentos de vehículos activos caducados o que caducan en 30 días; los dos avisos llevan a la página de edición, a su sección. Fotos (RF-73, RF-74, 12/12/2026): la foto principal sustituye al icono en la lista, las tarjetas y la cabecera del panel, y el panel muestra las cuatro fotos más recientes con "Gerir fotos" |
| Editar veículo | `/[lang]/fleet/[id]/edit` | 12/12/2026. Misma estructura que Novo veículo: índice, secciones y vista previa. Tipo, nombre (la matrícula no se edita), capacidad, carga, coste y disponibilidad con motivo se guardan juntos con "Guardar alterações" (`update_vehicle`, todo o nada; aviso del navegador si se cierra con cambios). La columna derecha lista los cambios pendientes y los documentos que piden atención. Documentos e prazos se gestionan aquí (alta, Renovar, editar, eliminar). Fotos (RF-73, RF-74; `docs/plan-vehicle-photos.md`): foto principal (elegir, trocar o remover), varias fotos del estado a la vez con fecha y nota, "Usar como principal" y eliminar en dos pasos. Se comprimen en el navegador y se suben al bucket privado `vehicle-photos` (enlaces firmados de 10 minutos) |
| Novo veículo | `/[lang]/fleet/new` | Conectada a Supabase (RF-05). Crea el vehículo con la función `create_vehicle`. Los documentos y las fotos se añaden después, en la ficha (el fichero necesita el id del vehículo); Manutenção sigue "Em breve" |
| Equipa | `/[lang]/team` | Conectada a Supabase (paso 6.0b, 20/11/2026): personas del equipo (`crew_members`) y administradores reales. Desde el 15/12/2026 el panel es de consulta (`docs/plan-crew-edit-page.md`): datos en lectura y el botón "Editar pessoa"; cada fila lleva un ojo (abre el panel) y un lápiz (va a la página de edición). El interruptor sigue en el panel y activa o desactiva con motivo (`set_crew_member_active`; desde el 01/12/2026 desactivar a una persona con cuenta de operario también desactiva su cuenta). Desde el 01/12/2026 (RF-03) cada persona activa tiene la sección "Acesso à app": sin cuenta se la invita por email o con un enlace para copiar (Edge Function `invite-crew-member`), con convite pendente se muestra y se puede reenviar, y con la cuenta creada indica "Já tem conta na app". Una persona sigue siendo una sola fila: su estado de cuenta es `Member.account` (`none`, `invited`, `active`), no una fila `Invite` aparte, así que el filtro "Convites" sigue sin salir. Sin app del operario aún no hay último acceso. Trabajos, semana y números de 30 días salen vacíos hasta el paso 6.1. Filtro, búsqueda, orden, vista y persona abierta en la URL. Sin ninguna persona muestra el estado de primer uso (P8-1), con el botón activo |
| Editar pessoa | `/[lang]/team/[id]/edit` | 15/12/2026. Misma estructura que Editar veículo: índice, secciones y vista previa con la lista de cambios. Nombre, telemóvel y función se guardan juntos con "Guardar alterações" (`update_crew_member`, todo o nada; aviso del navegador si se cierra con cambios). Disponibilidade con el mismo interruptor del panel (pide el motivo). Invitar a la app (RF-03) se queda en el panel. Foto de la persona (RF-76): elegir, trocar o remover; se comprime en el navegador (512 px), se sube al bucket privado `crew-photos` (enlaces firmados de 10 minutos) y se guarda al elegirla con `set_crew_member_photo` (fuera de "Guardar alterações", porque lleva su fichero). Sustituye a las iniciales en la lista, las tarjetas y el panel. El operario ve la suya en la app móvil por `operator_profile()` y una política de lectura de su carpeta; no lee `crew_members`. Una persona de otra empresa, o un convite, da "não encontrado" |
| Nova pessoa | `/[lang]/team/new` | Conectada a Supabase (paso 6.0b). Nombre, telemóvel opcional (`@mudaro/validation`) y función; crea con `create_crew_member` y vuelve a Equipa con la persona abierta. Sin prototipo: sigue la línea de Novo veículo |
| Agenda | `/[lang]/schedule` | Conectada a Supabase (paso 6.2, 20/11/2026): vehículos, personas (`crew_members`), trabajos con sus asignaciones y orçamentos enviados; ya no hay datos de ejemplo. El panel del trabajo asigna un vehículo, el equipo y el jefe de equipo (`set_job_assignments`), reprograma día y horas (`reschedule_job`) y cancela con motivo (`cancel_job`), con avisos de quién está ocupado a esa hora y errores claros cuando la base rechaza un solape (RF-48, RF-50). La base admite varios vehículos por trabajo; la pantalla elige uno. Un trabajo cancelado sale de la agenda. "Exportar fechados" (paso 6.7, RF-60) abre un formulario GET hacia `/[lang]/jobs/export?from=&to=` (dd/mm/aaaa, máximo un año): CSV en UTF-8 con BOM, `;` y coma decimal, una fila por línea del orçamento aceptado (las opcionales solo si el cliente las eligió) y por incidencia con importe (sin IVA, con el IVA del orçamento). Fechas inválidas vuelven a la Agenda con `?exportError=1`. Vista (día, semana, mes), fecha, filtro y trabajo abierto en la URL |
| Clientes | `/[lang]/clients` | Conectada a Supabase en ficha, pedidos, ruta, etapa, direcciones y último contacto (RF-14). Lo que falta en la base de datos (importes, trabajos, notas de pedido, repetidos) sale neutro, y se añaden 15 fichas de ejemplo marcadas "Exemplo" (`INCLUDE_SAMPLE` en `clients.repo.ts`). Filtro, búsqueda, orden y cliente abierto en la URL |
| Editor de orçamento | `/[lang]/orders/[id]/quote` | Conectado a Supabase (RF-35 a RF-42, paso 5.4a, 19/11/2026). Calcula en el navegador con `@mudaro/quotes` (km, operários y horas editables, RF-37), propone las líneas base y los servicios que pidió el cliente, extras incluidos u opcionales, validez dd/mm/aaaa y condiciones. "Guardar rascunho" (`save_quote_draft`) y "Enviar orçamento" con confirmación (`send_quote`), que vuelve al pedido. Sin prototipo |
| Tarifas | `/[lang]/pricing` | Conectada a Supabase (RF-06, RF-07, paso 5.1, 19/11/2026). Tarifa versionada: "Guardar nova versão" crea la siguiente con `save_tariff` y los orçamentos enviados conservan la suya. Servicios extra (alta, edición, activar o desactivar) con `save_company_extra`. Sin prototipo: sigue la línea de diseño de las listas |
| Trabalho | `/[lang]/jobs/[id]` | Paso 6.3 (20/11/2026). El id es el número del pedido (MD-0836). Horario y estado, equipo y vehículo con las mismas acciones del panel de la Agenda (`job-actions`), moradas con accesos, estimado del orçamento, cliente, histórico y un resumen sin precios para el equipo ("Copiar resumo" y WhatsApp). Un trabajo cancelado o de otra empresa da "Trabalho não encontrado". Desde el paso 6.5 (20/11/2026): Recolha y Entrega (acta con quién firma, día y hora, observaciones y foto opcional del acta en papel; `record_handover` pasa el trabajo a "em curso" y "entregue"), fotos de cada momento e incidencias (tipo, descripción, importe, hora, fotos, resolver con nota) y eliminar lo registrado por error antes del cierre. Las fotos se comprimen en el navegador (1600 px, JPEG), se suben desde el servidor al bucket privado `job-evidence` y se ven con enlaces firmados de 10 minutos (RNF-05); las Server Actions admiten hasta 6 MB (`next.config.ts`). Desde el paso 6.6, con el trabajo entregado sale "Falta fechar" (también en el panel de la Agenda, mismo `close-job-form`): horas y km reales obligatorios y nota opcional; con incidencias abiertas no deja cerrar (`close_job`, RF-58, RF-59). Cerrado, nada del trabajo se puede cambiar (RF-57) y el estimado muestra el real. Sin prototipo |
| Ata imprimível | `/[lang]/print/jobs/[id]/[moment]` | Paso 6.5 (P13). Acta de recogida o entrega para imprimir y firmar en papel, sin menú lateral y sin precios. `moment` es `pickup` o `delivery` |
| Relatórios, Configurações, Incidência, Atividade, editor y detalle de presupuesto | declaradas en `ROUTES` | Páginas pendientes: los enlaces dan 404 hasta crearlas |

## Estructura del código

Organizada por feature. Dentro de cada feature hay cuatro capas: `domain`, `application`, `infrastructure` y `presentation`. `app/` solo contiene rutas; todo lo demás de una feature vive en `features/<feature>/`.

> Esta arquitectura en capas se usa solo en `apps/company`. `apps/admin` y `apps/landing` siguen su propia estructura.

```
app/
  [lang]/
    layout.tsx              ← html, fuentes y ThemeProvider
    (auth)/                 ← login, forgot-password, auth/confirm, auth/set-password (layout con panel de marca)
    (app)/                  ← zona autenticada
      layout.tsx            ← menú lateral + <main>
      page.tsx              ← Início (Operações de hoje)
  components/               ← compartidos por varias vistas de esta app
    app-sidebar.tsx         ← menú lateral (en móvil pasa a barra superior)
    app-icon.tsx            ← reexporta <Icon name="…" /> de @mudaro/ui (lo comparte apps/client); para añadir un icono, edita packages/ui/src/icon.tsx
    app-nav.tsx             ← enlaces del menú (cliente: lee la ruta para marcar el activo)
    form/                   ← field.tsx y choice-group.tsx reexportan Field y ChoiceGroup de @mudaro/ui (los comparte apps/client)
    ../lib/avatar-tone.ts   ← tono del avatar por identificador (Equipa y Clientes)
    copy-button.tsx         ← botón que copia un texto (teléfono) al portapapeles; lo usan Clientes y Agenda
    first-use.tsx           ← estructura del estado de primer uso de una lista (Frota, Equipa): cabecera, invitación, ventajas y pie
    panel-escape.tsx        ← cierra un panel lateral con Escape (Frota y Equipa)
    active-switch.tsx       ← interruptor Ativo/Inativo que pide el motivo antes de desactivar (Frota y Equipa)
    theme-toggle.tsx, language-switcher.tsx, theme-provider.tsx
  i18n/                     ← config, get-dictionary, interpolate (textos con {valores} y plurales) y dictionaries/{en,es,pt}.json
  lib/
    routes.ts               ← ROUTES y localePath()
    format.ts               ← euros, fechas, números y hora de Lisboa (RNF-10)
    compress-image.ts       ← comprime fotos en el navegador (1600 px, JPEG) antes de subirlas: trabajos y vehículos
features/
  auth/
    domain/
      session.ts            ← CompanySession, canAccessPanel (solo administrador), iniciales
      redirect.ts           ← safeNextPath: destino del login solo si es interno
    application/
      require-session.ts    ← requireCompanySession(lang): sesión y rol en servidor; va al inicio de cada página protegida y Server Action
      actions/              ← Server Actions: sign-in, forgot-password, confirm-invitation, set-password, sign-out (+ state.ts)
      schemas/              ← zod de credenciales, invitación y contraseña
    infrastructure/
      auth.repo.ts          ← único acceso a Supabase Auth (login, recuperación, aceptar invitación vía rpc `accept_invitation`)
      session.repo.ts       ← getCompanySession(): Auth + company_users (RLS), cacheado por petición
  dashboard/
    domain/
      types.ts              ← entidades: Job, Stat, Stage, ActivityItem, Attention, Dashboard (códigos y números, sin frases)
      jobs.ts               ← filtros de "Trabalhos de hoje" (estado y texto)
    infrastructure/
      dashboard.repo.ts     ← puerta de entrada (Supabase): getDashboard({ today }); reutiliza getScheduleOverview de schedule
    presentation/
      components/           ← dashboard-header, stat-cards, attention-banner,
                              jobs-table, pipeline, side-panels
  orders/
    domain/
      types.ts              ← NewOrder, Order, ClientSuggestion y las listas de opciones (flexibilidad, origen, modo de inventario)
      client-name.ts        ← primer nombre e iniciales
      order-number.ts       ← formatOrderNumber (836 → MD-0836) y parseOrderNumber: el id del pedido es el número de su envío
      metrics.ts            ← buildOrdersMetrics: pedidos nuevos y ganados del mes y creados por semana ISO
      detail.ts             ← detalle (P6): OrderDetail, percurso (buildJourney), totales del inventario, estado del enlace (linkState) y pestañas
      list.ts               ← lista: filtros, orden, contadores, "Precisam de ti" (needsAttention), siguiente paso y paginación
    application/
      actions/              ← create-order, lookup-client (+ state.ts)
      schemas/new-order.ts  ← zod en servidor; los errores son códigos que traduce el formulario
    infrastructure/
      orders.repo.ts        ← puerta de entrada (Supabase): createOrder (rpc `create_order`), getOrdersOverview, getOrder, getOrderDetail, findClientByPhone
    presentation/
      orders-text.ts        ← textos de la lista (describeNote, describeWhen) y mensaje al cliente
      orders-href.ts        ← enlaces de la lista con filtros en la URL, destino de cada siguiente paso y orderDetailHref (pestaña en la URL)
      detail-text.ts        ← accesos en chips y datos, y título/detalle de cada evento del historial (P6)
      components/           ← new-order-form (único cliente grande), client/move/inventory-section, order-side-panels,
                              share-link-card, order-status-timeline, order-breadcrumb; lista: orders-list-header,
                              orders-welcome, orders-pipeline, orders-view-bar, urgent-orders, orders-cards-list,
                              orders-table, orders-side-panels (+ order-action, order-avatar, order-stage-pill, order-steps);
                              detalle: order-detail-header, order-journey, order-measure-alert, order-detail-tabs,
                              order-summary-tab, order-inventory-tab, order-addresses-tab, order-quotes-tab,
                              order-history-tab, order-detail-side (cliente, enlace y notas), order-detail-parts
  fleet/
    domain/
      types.ts              ← Vehicle, VehiclePhoto, VehicleJob, VehicleEvent, LiveStatus (importes en céntimos, fechas aaaa-mm-dd)
      fleet.ts              ← filtros, orden, "parado" (IDLE_DAYS), próximo trabajo, resumen y avisos de la frota
      documents.ts          ← documentos del vehículo (RF-70): tipos, caducidad y aviso a 30 días (EXPIRY_WARNING_DAYS)
      new-vehicle.ts        ← alta: tipos, valores habituales por tipo (VehiclePreset), límites, NewVehicle, FleetSnapshot y parseDecimal
      plate.ts              ← matrículas de Portugal: normalizePlate (AA-00-AA) y compactPlate
    application/
      actions/              ← create-vehicle, edit-vehicle ("Guardar alterações" y activar o desactivar desde el panel), vehicle-documents y vehicle-photos (+ state.ts)
      schemas/              ← new-vehicle.ts, vehicle-data.ts, vehicle-document.ts y vehicle-photos.ts, zod en servidor; los errores son códigos que traduce el formulario
    infrastructure/
      fleet.repo.ts         ← puerta de entrada: getFleetOverview({ includeCost, signPhotosOf }) (con includeCost también lee documentos y fotos; firma las fotos principales y todas las de signPhotosOf), createVehicle, updateVehicle y setVehicleActive
      vehicle-documents.repo.ts ← documentos: enlaces firmados, subir y borrar ficheros, save_vehicle_document y delete_vehicle_document
      vehicle-photos.repo.ts ← fotos: firmar, subir y borrar ficheros, add_vehicle_photos, set_vehicle_main_photo y delete_vehicle_photo
    presentation/
      fleet-href.ts         ← enlaces con filtro, orden, vista y vehículo en la URL
      fleet-text.ts         ← estado, último/próximo uso y histórico → textos del diccionario
      document-text.ts      ← nombre, estado y color de cada documento (panel y página de edición)
      components/           ← fleet-header (+ capacity-pill, único cliente con la ayuda), fleet-alerts, fleet-toolbar,
                              fleet-table, fleet-cards, vehicle-panel (consulta), fleet-empty (+ fleet-empty-art), fleet-parts;
                              edición: edit-vehicle-form (cliente), vehicle-documents y vehicle-photos (clientes, secciones de la página de edición);
                              alta: new-vehicle-form (único cliente grande), vehicle-type-section, vehicle-details-sections
                              (identificación, capacidad y costes, disponibilidad, próximamente) y new-vehicle-aside (índice y previsualización)
  team/
    domain/
      types.ts              ← Member (con `account`: MemberAccount), Invite, Person, Admin, TeamEvent (fechas aaaa-mm-dd, horas hh:mm, teléfono +351…)
      team.ts               ← filtros, orden, "parado" (IDLE_DAYS), convite urgente, resumen y avisos del equipo
    infrastructure/
      team.repo.ts          ← puerta de entrada (Supabase): getTeamOverview({ userId }) (lee también los convites vivos y firma las fotos), createCrewMember, updateCrewMember, setCrewMemberActive, subir, poner y borrar la foto, e inviteCrewMember (Edge Function `invite-crew-member`, con la sesión del administrador)
    application/
      actions/crew.ts       ← createCrewAction (redirige a Equipa), updateCrewAction, setCrewActiveAction e inviteCrewAction (RF-03); crew-photo.ts: setCrewPhotoAction y removeCrewPhotoAction (RF-76)
      schemas/              ← crew.ts y crew-photo.ts, zod en servidor; los errores son códigos que traduce el formulario
    presentation/
      team-href.ts          ← enlaces con filtro, orden, vista y persona en la URL
      team-text.ts          ← estado, último/próximo trabajo, acceso, caducidad y histórico → textos del diccionario
      components/           ← team-header (+ team-help, único cliente con la ayuda), team-alerts, team-toolbar,
                              team-table, team-cards, team-admins, person-panel (+ invite-crew-form, cliente), edit-crew-form y crew-photo (edición, clientes), team-empty
                              (+ team-empty-art), team-parts y new-person-form (alta, cliente)
  clients/
    domain/
      types.ts              ← Client, ClientOrder, ClientSummary, OrderNote, ContactEvent, DuplicateCandidate (céntimos, fechas aaaa-mm-dd)
      clients.ts            ← filtros, orden, búsqueda, "voltou" (isReturning), importe aceptado y avisos
    infrastructure/
      clients.repo.ts       ← puerta de entrada (Supabase): getClientsOverview({ today, includeValues })
      mock-data.ts          ← 15 clientes de ejemplo con fechas relativas a hoy (se añaden marcados `sample` mientras el modelo no cubra todo)
    presentation/
      clients-href.ts       ← enlaces con filtro, búsqueda, orden y cliente en la URL
      clients-text.ts       ← línea de situación, último contacto y notas de pedido → textos del diccionario
      components/           ← clients-header, clients-alerts, clients-toolbar, clients-table, client-panel
                              (+ copy-phone-button, único cliente: portapapeles), clients-parts
  schedule/
    domain/
      types.ts              ← ScheduleJob, JobDetail, Vehicle, Person, Access, HistoryEvent, LiveEvent, PendingQuote (horas hh:mm, fechas aaaa-mm-dd)
      schedule.ts           ← semana y mes, carga de cada día, recursos que faltan (missingOf, issuesOf), filtro "Mostrar", avisos y solapes (layoutOverlaps)
    infrastructure/
      schedule.repo.ts      ← puerta de entrada (Supabase): getScheduleOverview(), setJobAssignments, rescheduleJob, cancelJob
    application/
      actions/schedule.ts   ← assignJobAction, rescheduleJobAction y cancelJobAction
      schemas/schedule.ts   ← zod en servidor; día dd/mm/aaaa y horas de Lisboa → instantes (domain/lisbon-time.ts)
    presentation/
      schedule-href.ts      ← enlaces con vista, fecha, filtro, día del mes y trabajo en la URL
      schedule-text.ts      ← acceso, histórico, hitos en directo y avisos → textos del diccionario
      job-options.ts        ← vehículos y personas elegibles para un trabajo, con "ocupado a essa hora" (panel y ficha)
      components/           ← schedule-header, schedule-alerts, schedule-toolbar (+ show-select, cliente), week-view,
                              day-view, month-view, job-panel (+ job-actions, cliente: equipa, reprogramar y cancelar) y schedule-parts
  jobs/
    domain/execution.ts     ← actas, fotos e incidencias (JobExecution) y qué se puede hacer según el estado (executionRules)
    domain/export.ts        ← CSV para facturar (RF-60): celdas seguras contra fórmulas, coma decimal, IVA por línea y BOM
    application/
      actions/execution.ts  ← recordHandover, addPhotos, reportIncident, resolveIncident, deleteRecord y closeJob
      schemas/execution.ts  ← zod en servidor: día dd/mm/aaaa y hora de Lisboa, importe con coma, ficheros (tipo, 5 MB, 10 por envío)
    infrastructure/
      execution.repo.ts     ← puerta de entrada: getJobExecution (con enlaces firmados), subir y borrar ficheros, rpc de la ejecución
      export.repo.ts        ← getClosedJobsForExport(desde, hasta): trabajos cerrados con líneas aceptadas e incidencias (RLS)
    presentation/
      job-summary-text.ts   ← crewSummary: resumen del trabajo para el equipo, sin precios (RNF-03)
      components/           ← job-sheet (ficha; reutiliza dominio, repo, textos y job-actions de schedule), job-execution,
                              execution-forms (cliente: actas, fotos comprimidas, incidencias, eliminar en dos pasos), close-job-form
                              (cliente: cierre, lo usa también el panel de la Agenda) y print-button
  inventory/
    domain/
      types.ts              ← reexporta @mudaro/inventory (compartido con apps/client): CatalogItem, CatalogRoom, AccessPoint, RoutePoint,
                              ExtraType, InventoryDraft, DraftChanges, InventoryError, lineKey, isAccessComplete (RF-23), summarize()…
    application/
      actions/inventory.ts  ← saveInventoryAction, submitInventoryAction (redirige al detalle) y openInventoryDraftAction
      schemas/inventory.ts  ← zod en servidor; en "save" los accesos a medias no se guardan, en "submit" son obligatorios
    infrastructure/
      inventory.repo.ts     ← puerta de entrada (Supabase): getCatalog(locale), getExtraTypes(locale), getInventoryEditor,
                              saveInventoryDraft, submitInventory, openInventoryDraft; getRoomNames e itemFlagOf (los usa orders)
    presentation/
      components/           ← inventory-editor (único cliente), header, steps, rooms-nav, catalog-grid, inventory-summary,
                              access-form, extras-step, inventory-footer (estado del guardado) e inventory-submitted (versión enviada)
  pricing/
    domain/
      types.ts              ← Tariff, TariffInput, CompanyExtra, PRICE_MODES, QUOTE_PRESENTATIONS, TARIFF_LIMITS, crewFor (RF-32) y hourMargin
    application/
      actions/pricing.ts    ← saveTariffAction (versión nueva) y saveExtraAction (alta, edición y activar o desactivar)
      schemas/              ← tariff.ts (TARIFF_FIELDS: tipo, límites y clave de cada campo) y extra.ts, con zod
    infrastructure/
      pricing.repo.ts       ← puerta de entrada (Supabase): getCurrentTariff, getCompanyExtras, saveTariff, saveCompanyExtra
    presentation/
      pricing-text.ts       ← valores iniciales del formulario (coma decimal)
      components/           ← tariff-form y extras-panel (clientes)
  quotes/
    domain/
      types.ts              ← Quote, ReadyOrder, QuoteMetrics (importes en céntimos, fechas ISO)
      status.ts             ← applyExpiry (RF-45) y deriveValidity
      filters.ts            ← filtro por estado y texto, orden, contadores y resumen
    infrastructure/
      quotes.repo.ts        ← puerta de entrada: getQuotesOverview({ includeMargin })
      mock-data.ts          ← 18 propuestas de ejemplo con fechas relativas a hoy
    presentation/
      quotes-text.ts        ← pasa los códigos del dominio a los textos del diccionario
      quotes-href.ts        ← enlaces con filtros en la URL
      components/           ← header (con los contadores), ready-requests, toolbar (usa `app/components/form/sort-select.tsx`),
                              table, status-pill
```

Una feature no necesita tener las cuatro capas: se crea solo la que hace falta (`auth` no tiene `domain` ni `presentation` porque sus formularios viven junto a su ruta).

Los `page.tsx` se quedan en `app/` porque Next.js enruta por carpetas. Cada uno pide los datos al repo de la feature (`infrastructure/<feature>.repo.ts`) y compone los componentes de `presentation/`.

### Qué va en cada capa

| Capa | Contiene | Sabe de |
| --- | --- | --- |
| `domain/` | Entidades, tipos y reglas de negocio | Nada externo |
| `application/` | Casos de uso: Server Actions y schemas zod de entrada | `domain/` e `infrastructure/` |
| `infrastructure/` | Supabase, Edge Functions, mapeo de filas a entidades, datos de ejemplo | `domain/` y librerías externas |
| `presentation/` | Componentes de UI de la feature | `domain/` (solo tipos) |

### Reglas de dependencias (en un solo sentido)

`app/` (rutas) → `presentation` → `application` → `infrastructure` → `domain`

- `domain/` no importa React, Next, `server-only`, `@/app/*` ni Supabase. Es lógica pura y testeable.
- `infrastructure/` es el único sitio que importa `@mudaro/supabase/*`. Cada fichero que accede a datos lleva `import "server-only"`.
- Los tipos de la base de datos (`packages/supabase`) solo se usan en `infrastructure/`, para convertirlos a los tipos de `domain/types.ts`. El resto de la app usa tipos de dominio.
- Los componentes de `presentation/` no importan `infrastructure/` ni `@supabase/*`. Reciben los datos por props desde la página, o llaman a una Server Action de `application/`.
- Las lecturas van de la página al repo (`infrastructure/*.repo.ts`) sin caso de uso intermedio. Solo las mutaciones pasan por `application/actions/`.
- Una Server Action hace siempre: comprobar sesión y rol, validar con zod (`application/schemas/`) y llamar al repo o a una Edge Function. Los archivos con `"use server"` solo exportan funciones async; los helpers y tipos van en archivos aparte (`state.ts`).
- Los imports entre capas usan el alias `@/features/...`. Dentro de una misma carpeta se usan imports relativos.
- Una feature nueva sigue la misma estructura en `features/<nombre>/`. Lo que necesite otra app sube a `packages/` solo cuando exista esa segunda app.

## Reglas

- Estilos con Tailwind v4 y los tokens de `packages/ui/src/tokens.css` (`bg-surface`, `border-line`, `text-muted`, `bg-warn-surface`, `bg-success-surface`, `bg-sidebar`, etc.). No pongas colores hex en componentes: si falta un color, añade un token en `tokens.css` con su valor para `[data-theme="dark"]`.
- El logo sale siempre de `MudaroSymbol` (`@mudaro/ui`). Sobre fondo tinta usa `variant="light"`.
- Toda ruta se declara en `app/lib/routes.ts` y se usa siempre con `localePath(lang, ROUTES.x)`: en `href`, `redirect`, selector de idioma, etc. Nada de strings sueltos ni `href="#"`. Las rutas con parámetro son funciones (`ROUTES.jobs.detail(id)`). Las rutas nuevas van en inglés. Las rutas de `(app)` se añaden ahí y se protegen en servidor (sesión y rol en cada página y acción, además de RLS).
- Interfaz en portugués de Portugal (RNF-10). Todos los textos van a `i18n/dictionaries/` en los tres idiomas (`en.json` es la base de tipos; `es` y `pt` caen al inglés si falta una clave). Los códigos del dominio (`sent`, `expiring`) se traducen en `presentation/`; los textos con valores usan `interpolate()` y los singulares/plurales `pluralize()`. Los datos de la empresa (nombres, rutas, motivos) no se traducen.
- Reglas de datos de Portugal (NIF, teléfono, fecha `dd/mm/aaaa`) de `@mudaro/validation`, el paquete compartido con `apps/admin`. No las copies aquí: si falta una, se añade al paquete.
- Formularios con estado (como Novo pedido): validación **siempre en servidor** con zod. Los mensajes de error son **códigos** (`phoneInvalid`) y el formulario los traduce con el diccionario. Los campos son controlados, el envío es una Server Action con `useActionState`, y cada campo lleva `aria-invalid` y `aria-describedby` hacia su error.
- Euros, fechas `dd/mm/aaaa`, coma decimal y hora de Lisboa siempre con `app/lib/format.ts`, sea cual sea el idioma de la interfaz. El dominio guarda céntimos y fechas ISO, nunca texto formateado.
- `cacheComponents` está activo: lo que dependa de la hora actual (`new Date()`) va después de `await connection()` (o de otro acceso dinámico) y las páginas dinámicas llevan `loading.tsx`.
- Filtros, búsqueda y orden de las listas viajan en la URL (formulario GET con `next/form` y enlaces), no en estado de cliente. El cliente solo se usa para lo mínimo (p. ej. enviar el formulario al cambiar un `<select>`).
- Precios privados (RNF-03): el margen solo lo devuelve el repo si `includeMargin` es `true`; con `false` ni sale de `infrastructure/`.
- Componentes de servidor por defecto. `"use client"` solo donde haya estado o eventos.
- Iconos: añade el path nuevo a `packages/ui/src/icon.tsx` (lo reexporta `app/components/app-icon.tsx`) en lugar de pegar SVG inline. No llames `icon.tsx`, `apple-icon.tsx` ni `favicon.*` a ningún fichero de `app/` que no sea el icono de la app: son nombres reservados de Next.
- Si un componente se usa también en otra app, muévelo a `packages/ui`.

## Estado actual y pendientes (29/10/2026)

- **Pedidos conectados a Supabase (10/11/2026, paso 4a del plan de BD).** Migraciones `20261109100000` a `…100200`: tablas `clients`, `orders`, `shipments`, `shipment_notes`, `shipment_events`, `addresses`, `inventories` e `inventory_addresses`, y las funciones `create_order()` y `cancel_order()`. Solo lectura desde la app (RLS por envío, solo administradores); crear pasa por `create_order`, que reutiliza la ficha del cliente por teléfono (RF-14) y crea la versión 1 del inventario en borrador con origen, paradas y destino. El id del pedido (`MD-0836`) es `shipments.number`, la secuencia de cada empresa: `parseOrderNumber` lo convierte en entero y una ruta con otro formato da 404. Se eliminaron `store.ts`, `mock-data.ts` y `detail-mock-data.ts` de `orders`. Lo que cambia respecto al diseño:
  - **Paradas (11/11/2026).** "Pedido criado" las lista bajo el subtítulo; el detalle las muestra en Resumo (recorrido en lista vertical A, P1, P2, B) y en Moradas (una tarjeta por punto, con accesos); el paso Acessos de Inventário pide los accesos de cada parada igual que los de origen y destino (obligatorios, como RF-23). `OrderDetail.stops` y `routeOf()` dan el recorrido completo. Desde el 18/11/2026 Inventário guarda en servidor los accesos de cada punto, paradas incluidas.
  - **Sin enlace del cliente (paso 4b).** Todo pedido nuevo queda en "Nova" y no hay panel de enlace en el detalle. La validez que muestra "Pedido criado" se calcula desde la creación (`link_validity_days`) hasta que exista el token.
  - **Inventario con líneas (18/11/2026).** La pestaña Inventário, Resumo y la nota de la lista en "Inventário recebido" leen la versión vigente (la última enviada, A11). Un borrador no se muestra hasta enviarse. Sin presupuestos (paso 5): Propostas sale vacía y los kilómetros están sin calcular.
  - **Los accesos de una versión en borrador no se muestran.** Son obligatorios al enviar (RF-23) y los valores por defecto de la base ("rés-do-chão, sem elevador") parecerían una respuesta del cliente.
  - ~~Los envíos cancelados no se muestran.~~ Hecho el 21/11/2026 (RF-69, rama `feat/cancel-order`): ver las filas de Pedidos · Lista y Detalhe do pedido. Los orçamentos de un pedido cancelado tampoco salen en la lista de Orçamentos.
  - **Notas.** Se leen (la más reciente del envío), pero no hay función para escribirlas: el panel sigue sin poder guardar.
  - **Teléfonos y clientes de ejemplo desaparecen:** `912 345 821` y `916 667 777` ya no sugieren nada. La sugerencia (RF-14) sale de las fichas reales de la empresa.
  - **Lista completa en una consulta**, sin paginar en servidor: vale para el piloto (decenas de pedidos por empresa). Las cifras del mes se calculan en `buildOrdersMetrics`.
  - **Pantalla Clientes** ya lee las fichas reales (ver su fila en la tabla de pantallas). Las fichas de ejemplo salen siempre detrás de las reales, con cualquier orden.
  - **Ascensor:** la base lo llama `large` y el dominio `normal`. Lo traducen `liftOf` (orders) y `LIFT_FROM_DB`/`LIFT_TO_DB` (inventory). Igual con el desmontaje: `disassembly` en la base y `dismantle` en el dominio (`itemFlagOf`).
- Pedidos · Primeiro uso (11/11/2026, solo diseño): cuando la empresa no tiene ningún pedido, `/orders` muestra `orders-empty.tsx` (sobre `app/components/first-use.tsx`) en lugar de banner, pipeline y lista. No hay prototipo: se derivó de P7-1. A diferencia de Frota y Equipa, el botón "Criar o primeiro pedido" está activo (lleva a `/orders/new`). El pie solo lleva una nota, sin insignia de asistente. "Tudo arrumado por aqui." (`rows.emptyTitle`) se conserva para cuando hay pedidos pero ninguno cumple el filtro (p. ej. "Precisam de ti" sin urgentes). Las tres ventajas no prometen envío del enlace por canal hasta que exista el paso 4b. Sin revisar en tema oscuro ni en móvil.
- Frota conectada a Supabase (01/11/2026, migración `20261101200000_vehicles.sql`): tablas `vehicles` y `vehicle_costs` (el coste por km solo lo lee el administrador, RNF-03), alta con la función `create_vehicle` e histórico desde `audit_log` (`entity = 'vehicle'`). El tipo del vehículo es el enum `vehicle_type` y su texto sale del diccionario (`Vehicle.type`, ya no hay `typeLabel`). Siguen sin origen y salen vacíos hasta los pasos 5 y 6 del modelo: estado en directo, trabajos, horas de la semana, propostas y uso del mes. Edición, baja y reactivación hechas en el paso 6.0a (migración `20261120100000_vehicle_edit.sql`). Se eliminaron `store.ts`, `mock-data.ts` y `?empty=1`.
- **Pendiente (decidido el 09/11/2026): pedido y envío, y "Orçamentos".** El modelo (`docs/diagram/mudaro-model.dbml`) separa el pedido (`orders`, la mudanza y su enlace) del envío (`shipments`, el pedido enviado a una empresa, con estado y presupuestos). La lista de pedidos pasará a mostrar envíos, con `shipments.number` como número visible. El código aún no lo refleja: `OrderStatus` y `OrderStage` viven en el pedido, `lost` sigue como TODO y no existe `cancelled` (RF-69). El término del presupuesto es `quotes` en el código y "Orçamentos" en la interfaz, y lo que se llamaba `proposals`, `proposta` o `requestId` se renombró el 19/11/2026 (paso 5.0): `features/quotes`, la ruta `/quotes`, `NavKey` y las claves de los diccionarios. Los números de ejemplo pasan de `PR-` a `ORC-`. Lista completa de pendientes en `docs/plan-modelo-bd.md` y al final del DBML.

- `app/[lang]/page.tsx` (plantilla de Next) eliminado; el inicio vive en `app/[lang]/(app)/page.tsx`.
- Se añadieron tokens `success-*`, `danger-dot`, `surface-soft`, `surface-head` y `sidebar` a `packages/ui/src/tokens.css`.
- Início solo tiene el diseño: datos de `features/dashboard/infrastructure/mock-data.ts` y empresa y usuario del menú fijos. Sus textos ya pasan por i18n (`app.home`, 31/10/2026): los datos del dominio son códigos (`JobKind`, `JobPhase`, `StageKey`, `ActivityEvent`…) y números, y `presentation/home-text.ts` los traduce. Nombres de clientes, rutas, vehículos y el motivo de la incidencia son datos de la empresa y no se traducen.
- El grupo `(app)` aún no comprueba sesión ni rol; hay que añadirlo antes de conectar datos reales.
- Pendiente: revisar el tema oscuro de las vistas.
- El menú lateral ya está traducido y marca el enlace activo según la ruta. La empresa y el usuario siguen siendo de ejemplo.
- Orçamentos · Lista (29/10/2026, renombrada el 19/11/2026): datos de `features/quotes/infrastructure/mock-data.ts`. "Novo orçamento", "Criar orçamento" (`/quotes/new?order=<id>`) y el enlace de cada fila (`/quotes/<id>`) dan 404 hasta crear el editor y el detalle. Los filtros del diseño P1 se resolvieron en servidor. Las versiones de una propuesta comparten número, y el enlace de una versión sustituida lleva a la misma ruta de detalle (pendiente decidir cómo elegir versión). El margen se muestra siempre (`CAN_SEE_MARGIN = true` en `proposals/page.tsx`) hasta que exista el rol; después solo administradores. Los umbrales de "a punto de caducar" (3 días, `EXPIRING_SOON_DAYS`) y la ordenación por defecto son provisionales.
- ~~Pendiente: generar el enlace del pedido.~~ Hecho el 19/11/2026: ver la fila de "Pedido criado". Al generar el enlace el pedido pasa a "À espera de inventário". En el detalle, "Gerar link novo" y, en la lista, "Reenviar link" y "Gerar link novo" llevan a esa pantalla. "Ver como cliente" sigue desactivado: abrirlo exigiría un token nuevo y anularía el del cliente. El cliente abre el enlace en `apps/client`.
- ~~Fuente de datos superada el 10/11/2026 (ya en Supabase, ver arriba): lo que sigue sobre almacén en memoria, datos de ejemplo y teléfonos de prueba ya no aplica.~~ Novo pedido (29/10/2026): los pedidos se guardan en `features/orders/infrastructure/store.ts`, en memoria (se pierden al reiniciar). El teléfono `912 345 821` sugiere a Ana Ribeiro y `916 667 777` a Rui Fonseca (RF-14). El máximo de paradas (3) y la validez del enlace (7, 14 o 30 días) son provisionales. "Editar modelo" del mensaje está desactivado: no tiene diseño de flujo. `lookupClientAction` y `createOrderAction` aún no comprueban sesión ni rol (son endpoints públicos): hay que añadirlo con el login de empresa, y limitar la frecuencia de la búsqueda por teléfono. Si el inventario lo rellena la empresa, se redirige a `/orders/<id>/inventory` (Inventário, ya hecha). El mensaje al cliente se redacta en el idioma de la interfaz de la empresa, no en el del cliente.
- Pendiente: botones sin acción (Novo pedido, Rever incidência, notificações, menú de cuenta) y búsqueda sin conectar.
- ~~Fuente de datos superada el 10/11/2026 (ya en Supabase, ver arriba): lo que sigue sobre almacén en memoria, datos de ejemplo y teléfonos de prueba ya no aplica.~~ Pedidos · Lista (29/10/2026, solo diseño): datos de `features/orders/infrastructure/mock-data.ts` (24 pedidos, 1 · 5 · 3 · 3 · 10 · 2 por etapa) más los creados en `store.ts`. Filtros por URL: `?stage=` (una etapa o `action`), `?view=cards|list`, `?q=`, `?limit=` ("Ver mais" en cartões) y `?page=` (tabla). El prototipo muestra fechas como "18 nov"; aquí van `dd/mm/aaaa` (RNF-10). La búsqueda solo cubre nombre y nº de pedido (el prototipo decía también teléfono, que la lista no tiene). El número de pedido (MD-0835) enlaza al detalle y la fila entera es clicable (`order-id-link.tsx`, enlace estirado; los botones de acción quedan por encima); "Reenviar link", "Copiar link", "Ver trabalho" y el menú "Mais ações" salen desactivados; "Partilhar link" lleva a `/orders/<id>/created`, que solo existe para pedidos del almacén en memoria. La etiqueta "Pedidos 5" del menú sigue fija.
- **Pendiente de revisar: el estado "Perdido".** El diseño lo tiene como etapa, pero `ORDER_STATUSES` no. Provisionalmente `ORDER_STAGES = [...ORDER_STATUSES, "lost"]` en `orders/domain/types.ts`. Hay que decidir si pasa a ser un estado real del pedido (afecta a `order-status-timeline.tsx`, al modelo de datos y al motivo de pérdida).
- Inventário · Serviços extra (18/11/2026, rama `feat/extras-catalog`): el paso Extras ya no lista los servicios de la empresa con precio. Muestra los tipos del catálogo de Mudaro (`ExtraType`) sin precio ni cantidad, con una nota opcional por tipo; no marcar nada es válido. Es la decisión B5 del modelo (`docs/plan-modelo-bd.md`). Los tipos se leen de Supabase (`catalog_extras`, migración `20261118100000_extras.sql`, aplicada a mano el 18/11/2026) en el idioma de la interfaz. Lo marcado sigue sin guardarse, como el resto del inventario (paso 4b).
- **Inventário conectado a Supabase (18/11/2026).** El catálogo es el real de Mudaro (migración `20261118300000_catalog_pilot_items.sql`: 27 objetos en 6 divisiones, valores provisionales) y las divisiones salen de `catalog_rooms` con su nombre traducido (ya no hay `rooms.names` en el diccionario). Un mismo objeto puede estar en varias divisiones: cada par (división, objeto) es una línea (`lineKey`). El borrador se guarda en servidor con `save_inventory_draft` (migración `20261118300100`) al cambiar de paso y con "Guardar e sair"; si nada cambió, no se guarda. El pie anuncia "A guardar…", "Guardado" o el error. "Concluir inventário" guarda todo y llama a `submit_inventory`: exige al menos un objeto y los accesos completos de cada punto (RF-23), y si falta algo vuelve al paso correspondiente con el aviso. Los accesos a medias no se guardan al cambiar de paso (la base pondría valores por defecto que parecerían respuestas) y se pierden al salir. En la versión 1, los accesos que siguen en el valor por defecto de la base se muestran vacíos: si la respuesta real es "rés-do-chão, sem elevador, 0 m" hay que volver a escribirla. Con el inventario ya enviado, la página muestra "Editar inventário" (formulario: abrir una versión escribe en la base), que abre la versión siguiente con todo lo anterior; el editor marca "Nova versão". Siguen desactivados: objetos libres ("Não está na lista?"), "Adicionar divisão" y fotos (sin bucket de Storage). Pendiente: el enlace del cliente (`share_order_link` existe en la base y no se llama).
- ~~Superado el 18/11/2026 (ver arriba).~~ Inventário (empresa) (30/10/2026, solo diseño): `features/inventory`. Cantidades, accesos y extras viven en estado de cliente y se pierden al salir; no hay Server Action ni validación zod todavía (los asteriscos de Andar, Estacionamento y Elevador son solo visuales). "Guardar e sair" y "Concluir inventário" llevan a `/orders/<id>` (Detalhe do pedido), y el pedido no cambia de estado. No se muestra "Guardado automaticamente" porque no se guarda. "Adicionar divisão", "Não está na lista?" y "Juntar fotos" salen desactivados (sin diseño de flujo). La búsqueda del catálogo filtra en cliente, solo dentro de la división actual. Los pedidos de ejemplo de la lista no abren esta pantalla: `getOrder` solo conoce los del almacén en memoria.
- ~~Fuente de datos superada el 10/11/2026 (ya en Supabase, ver arriba): lo que sigue sobre almacén en memoria, datos de ejemplo y teléfonos de prueba ya no aplica.~~ Detalhe do pedido (30/10/2026, solo diseño): `/orders/[id]` con datos de `features/orders/infrastructure/detail-mock-data.ts`. Solo MD-0835 (Sofia Costa) tiene inventario, accesos, notas y teléfono; el resto de pedidos de la lista se construye desde su fila y muestra "Ainda não há inventário"; los creados en esta sesión solo traen lo del formulario. Las pestañas viajan en `?tab=` (resumo, inventory, addresses, proposals, history). El diseño muestra la fecha como "20 nov"; aquí va `dd/mm/aaaa` (RNF-10). Desactivados por falta de flujo o de enlace: "Mais ações", "Editar" (mudança), "Estimar eu", "Pedir ao cliente", "Ver ficha", "Copiar link" y "Ver como cliente". "Notas internas" se ve pero no se puede editar ni guardar. "Criar proposta" lleva a `/proposals/new?request=<id>` (404 hasta crear el editor). El aviso de medidas solo sale en "Inventário recebido". El umbral de estacionamiento lejano (50 m, `FAR_PARKING_METERS`) es provisional. El enlace del cliente se calcula desde `validUntil` y `validityDays`, pero el token sigue sin generarse (ver pendiente del enlace). Los textos "criado por/ação de" usan "Gema" fijo en los datos de ejemplo.
- **Pendiente (decidido el 30/10/2026): menú "Mais ações" de los pedidos.** Sale desactivado en la lista y en el detalle porque el diseño no define su contenido. Se decide al terminar todos los diseños, cuando existan el enlace con token, el editor de propuestas y el estado "Perdido". Propuesta guardada, con las opciones según la etapa:
  - Siempre: editar pedido (mudança y cliente), añadir nota interna, ver detalhe.
  - Con enlace activo ("À espera de inventário" e "Inventário recebido"): copiar, reenviar, renovar la validez y desactivar el enlace.
  - Con inventario recibido: editar inventário y criar proposta.
  - Con proposta enviada: ver proposta y marcar como perdido, con motivo.
  - Al final, separado y en rojo: cancelar o arquivar el pedido.
- **Pendiente (decidido el 30/10/2026): pantallas de error y "no encontrado".** Hoy un pedido que no existe muestra la página 404 genérica de Next.js, en inglés, sin diseño. No hay `not-found.tsx` ni `error.tsx` en `app/`, y los prototipos no las incluyen: hay que diseñarlas. Propuesta, sin una pantalla por caso:
  - "No existe o no tienes acceso" (pedido, propuesta, cliente...): un componente compartido y un `not-found.tsx` por zona con su texto ("Pedido não encontrado"...) y un botón para volver a la lista. Un recurso de otra empresa muestra lo mismo que uno inexistente, para no revelar que existe.
  - Fallo inesperado: un único `error.tsx` en `(app)` con "Tentar novamente".
  - No son error: sin sesión redirige a `/login`, y un pedido sin inventario es un estado vacío dentro de la pantalla (ya lo hace la pestaña Inventário).
- **Resuelto el 10/11/2026 para pedidos (ver arriba): una sola fuente de datos.** Texto anterior: `/orders/[id]/inventory` y `/orders/[id]/created` usan `getOrder` (solo los pedidos creados en esta sesión), mientras que la lista y el detalle también leen los 24 de ejemplo. Por eso "Preencher inventário" desde el detalle de un pedido de ejemplo (p. ej. MD-0828) da 404, y los pedidos creados traen menos datos que los de ejemplo. Se resuelve al pasar a Supabase (una sola tabla) o, antes, haciendo que esas dos páginas lean igual que el detalle.
- Frota (30/10/2026, solo diseño): `/fleet` con datos de `features/fleet/infrastructure/mock-data.ts` (5 activos y 1 inactivo, fechas relativas a hoy). Todo viaja en la URL: `?filter=` (all, free, busy, idle), `?q=`, `?sort=`, `?view=list|cards` y `?vehicle=<id>` (panel lateral, con anterior/siguiente y Esc para cerrar). Con el panel abierto la tabla oculta "Último uso" y "Próximo uso"; un vehículo que el filtro excluye sigue abriéndose y se añade al final de la navegación. Desactivados por falta de flujo o de datos: "Adicionar veículo", el interruptor Ativo/Inativo, los campos de "Dados do veículo" (solo lectura, sin guardar ni zod), "Ver na agenda" y "Abrir agenda" (la agenda no existe). El coste por km solo sale del repo con `includeCost` (RNF-03): `CAN_SEE_COST = true` en `fleet/page.tsx` hasta que exista el rol, y sin él se oculta el campo, el aviso de "sem custo" y el histórico de cambios de coste. "Parado" (14 días, `IDLE_DAYS`) es provisional. El estado "Na estrada / Livre" y los trabajos de hoy son datos fijos de ejemplo, no se calculan. Los trabajos del panel muestran cliente y nº de pedido como texto: los pedidos de ejemplo de la lista no coinciden con esos números. Movido `sort-select.tsx` de proposals a `app/components/form/` para compartirlo.
- Layout de `(app)` (31/10/2026): la cookie del menú plegado se lee en un componente `Shell` bajo `<Suspense fallback={null}>` para evitar el aviso `blocking-prerender-runtime` de cacheComponents. Sin avisos en Início, Pedidos, Propostas, Novo pedido, Frota y Equipa.
- Equipa (31/10/2026, solo diseño): `/team` con datos de `features/team/infrastructure/mock-data.ts`. Todo viaja en la URL: `?filter=` (all, busy, free, invites), `?q=` (nombre, email o teléfono), `?sort=`, `?view=list|cards` y `?person=<id>` (panel lateral, con anterior/siguiente y Esc). Con el panel abierto la tabla oculta "Último trabalho" y "Próximo trabalho". Desactivados por falta de flujo o de datos: "Convidar pessoa", "Reenviar convite", "Copiar link", "Gerar link novo" y "Cancelar convite" (el enlace del convite sale como `[LINK DO CONVITE]`, como el del pedido), el interruptor Ativo/Inativo, "Enviar link de acesso", "Mudar papel", "Atribuir na agenda", "Ver na agenda" y "Abrir agenda" (la agenda no existe). Los campos de "Dados e acesso" son de solo lectura (sin guardar ni zod; el diseño decía "Guarda ao sair do campo"). La función (Motorista, Carregador, Chefe de equipa) es un código del dominio; el diseño la mostraba como texto libre ("Chefe de equipa · motorista"), aquí solo el nombre de la función. El aviso de personal sale de `TeamMetrics.understaffed` (dato de ejemplo): faltan personas si las asignadas al pedido son menos que `needed`. "Parado" (14 días, `IDLE_DAYS`) y el convite "urgente" (caduca en 1 día o menos, `INVITE_URGENT_DAYS`) son provisionales. Los textos con pronombre del diseño ("falar com ele") se cambiaron por "falar com a pessoa". Teléfonos y emails de ejemplo inventados. Los administradores salen solo en lectura. La lista no comprueba rol: cuando exista, solo los administradores gestionan el equipo. Movido `panel-escape.tsx` de fleet a `app/components/` para compartirlo, y `team/domain` importa `addDays` y `daysBetween` de `fleet/domain/fleet.ts` (pendiente subirlos a un módulo común si una tercera feature los necesita).
- Equipa · Primeiro uso (31/10/2026, solo diseño): cuando `people` está vacío (ni operarios ni convites), `/team` muestra `team-empty.tsx` en lugar de la lista. Es el mismo `page.tsx`, no una ruta aparte. Para verlo con los datos de ejemplo, `/team?empty=1` (opción provisional `empty` de `getTeamOverview`; desaparece con Supabase). "Convidar o primeiro operário" sale desactivado (sin flujo). La ilustración usa tokens (`fill-primary`, `fill-foreground`…) y no hex, para que siga el tema oscuro (sin revisar). El diseño decía "administradora · tu" y "Trabalhas sozinho": se cambió a "administração · tu" y "Trabalhas sem equipa" por no suponer género. "0 operários" es una cadena fija porque `Intl.PluralRules` en portugués trata el 0 como singular.
- **Pendiente de revisar: layout en móvil.** Con una página corta, el grid de `sidebar-shell.tsx` reparte el espacio sobrante entre sus filas y el menú superior queda con un hueco azul (se ve en el estado vacío de Equipa a 600 px de ancho). Además, a ese ancho el contenido se sale por la derecha también en Frota. No es de una vista concreta.
- Frota · Primeiro uso (31/10/2026, solo diseño): cuando `vehicles` está vacío (ni activos ni inactivos), `/fleet` muestra `fleet-empty.tsx` en lugar de la lista; mismo `page.tsx`. Para verlo con los datos de ejemplo, `/fleet?empty=1` (opción provisional `empty` de `getFleetOverview`). La estructura es `app/components/first-use.tsx`, compartida con Equipa vacía (que se adaptó a ella); cada feature aporta sus textos, iconos e ilustración. "Adicionar o primeiro veículo" sale desactivado (sin flujo). El pie "Configuração da empresa · Passo 3 de 4" es una insignia sin enlace y desactivada: el asistente de configuración no existe, y el paso (3 de 4) está fijo en `fleet-empty.tsx`. La ilustración del camión usa tokens y capas translúcidas para el sombreado, no hex (tema oscuro sin revisar).
- Novo veículo (31/10/2026): `/fleet/new` (RF-05), con `ROUTES.fleet.new` (`ROUTES.fleet` pasó a ser `{ list, new }`). Los botones "Adicionar veículo" de la cabecera y del estado vacío ya enlazan aquí. El formulario es de Server Action con `useActionState` y zod en servidor (`create-vehicle.ts`, `schemas/new-vehicle.ts`); los campos son controlados. Los vehículos se guardan en `fleet/infrastructure/store.ts`, en memoria (se pierden al reiniciar), y `getFleetOverview` los suma a los de ejemplo. Obligatorios: matrícula, capacidad y coste por km (como marca el diseño); la carga máxima y el nombre son opcionales (sin nombre se usa la matrícula). Al elegir un tipo se sugieren nombre, capacidad, carga y coste (`VEHICLE_PRESETS`, valores provisionales); la etiqueta "Valor sugerido" desaparece al editar el campo. La matrícula se normaliza a `AA-00-AA` (dos letras o dos cifras por par, mezclando ambas) y es única en la frota: se avisa en vivo con la lista actual y el servidor lo vuelve a comprobar. Límites provisionales (`LIMITS`): 200 m³, 40 000 kg, 20 €/km y 60 caracteres. "Adicionar à frota" vuelve a la lista con el vehículo abierto (`?vehicle=`); "Adicionar e criar outro" vuelve al formulario con un aviso (`?added=<id>`, solo se muestra si el id existe). Un vehículo nuevo se da de alta como libre y sin salidas: por eso `lastUseOn` y `maxLoadKg` pueden ser `null` (la lista muestra "—" y "ainda sem trabalhos"), y un inactivo nace con motivo "Inativo". El borrador es real: `new-vehicle-draft.ts` guarda el formulario en `localStorage` con cada cambio (solo en ese navegador, todo en try/catch) y lo recupera al volver; se borra al enviar o al pulsar Cancelar. El aviso "Rascunho guardado automaticamente" solo sale si el navegador deja guardar. Pendiente: sesión y rol en la página y la acción (solo administradores, RNF-03). El diseño decía "Mudanças até 12 m³ podem ir só neste veículo": la cifra sale de la capacidad escrita. Las secciones Documentos, Fotos y Manutenção salen como "Em breve" (sin diseño).
- Tokens (31/10/2026): en `packages/ui/src/tokens.css`, `--line` del tema oscuro pasó de `#3A4070` a `#4A5185`. Con el anterior, los bordes de tarjetas y tablas casi no se distinguían de la superficie `#252A4E`. Afecta a todas las vistas de la app. Los `id` de las secciones del formulario de Novo veículo llevan prefijo `section-` para no chocar con los de los campos (`capacity`).
- Comprobación de vistas (31/10/2026): para ver una pantalla en oscuro o con interacción no basta `--screenshot` de Chrome (`--blink-settings` no cambia el tema). Se usó el protocolo de depuración (`--remote-debugging-port`) con `Emulation.setEmulatedMedia` (`prefers-color-scheme: dark`) y `Runtime.evaluate` para escribir en los campos y pulsar el envío.
- Clientes (31/10/2026, solo diseño): `/clients` con datos de `features/clients/infrastructure/mock-data.ts` (15 clientes). Todo viaja en la URL: `?filter=` (all, negotiating, scheduled, done, companies y returned), `?q=` (nombre, teléfono, email o NIF), `?sort=` (lastContact, name, accepted, orders) y `?client=<id>` (panel lateral, con anterior/siguiente y Esc). "Voltaram" no tiene pastilla propia: se llega desde el aviso, como en el diseño, y mientras está activo se muestra una. Con el panel abierto la tabla oculta contacto, importe y último contacto. "Novo pedido" y "Novo pedido para este cliente" llevan a `/orders/new` (sin rellenar los datos del cliente: el formulario aún no acepta un cliente de partida). Desactivados por falta de flujo: "Juntar numa ficha", "São pessoas diferentes", "Exportar dados" y "Anonimizar cliente"; los campos de "Dados" son de solo lectura (sin guardar ni zod; el diseño decía "Guarda ao sair do campo"). "Copiar telemóvel" sí funciona. Los textos de situación, último contacto y notas de pedido son códigos del dominio (`ClientSummary`, `ContactEvent`, `OrderNote`) que se traducen en `clients-text.ts`; el motivo de pérdida, las rutas y los vehículos son datos de la empresa y no se traducen. "Voltou" = ya tiene una mudança aceptada y otro pedido que no se perdió (`isReturning`). Los importes aceptados solo salen del repo con `includeValues` (RNF-03): `CAN_SEE_VALUES = true` en `clients/page.tsx` hasta que exista el rol, y sin él se oculta la columna "Aceite" y el resumen del panel. Se muestran en euros enteros (`formatEuroWhole`), como el diseño. Los números de pedido enlazan al detalle (`/orders/<id>`), pero los pedidos de ejemplo de los clientes (p. ej. MD-0821, MD-0838) no coinciden todos con los de `features/orders`: algunos enlaces darán 404 hasta tener una sola fuente de datos. Los avisos del diseño decían "A TechHub e a Família Moreira": se dejó sin artículo ("TechHub Ibéria e Família Moreira") por no suponer género. Movido `avatarTone` de `team/domain` a `app/lib/avatar-tone.ts`.
- Línea de diseño de las listas (31/10/2026): Clientes, Frota y Equipa son la referencia visual de la app de empresa, e Início se alineó con ellas. Reglas comunes: botones, buscador y selector en píldora (`rounded-full`) y botón principal con `shadow-md`; tarjetas `rounded-3xl` (o `rounded-[20px]` las de avisos y métricas); tablas con cabecera de 11 px y línea inferior (sin relleno), filas `rounded-2xl` con hover y botón de abrir circular con borde; estados en píldora sin borde (`h-6.5`, 12 px); enlaces de 13 px en negrita y subrayados; paneles laterales con `p-5.5` y título `text-base font-bold`. Propostas se alineó también (cabecera con contadores en lugar de tarjetas de métricas, aviso "Prontos para orçamentar" con la anatomía de los avisos, barra en cápsula y tabla con `role="table"`; `proposals-stats.tsx` desapareció y los textos de las métricas pasan a `title` de cada contador). Pedidos también: el botón principal de Novo pedido es píldora con `shadow-md`, los formularios y paneles del alta usan `rounded-[22px]`, las tarjetas del detalle y del pedido criado `rounded-3xl`, y la tabla de la lista pasó de `<table>` con cabecera sombreada a filas con `role="table"` (el enlace del número de pedido se sigue estirando sobre la fila). La tabla de "Trabalhos de hoje" pasó de `<table>` a filas con `role="table"` como las de las listas, y el aviso de atención usa la misma anatomía que los avisos de las listas.
- Barra de herramientas común (31/10/2026): todas las listas (Frota, Equipa, Clientes, Propostas, Pedidos y "Trabalhos de hoje" de Início) llevan la misma cápsula `rounded-full` con filtros en pastillas a la izquierda y búsqueda (y orden o vista, si los hay) a la derecha, todo en la URL. Pedidos: `orders-toolbar.tsx` sustituye a `orders-view-bar.tsx`; el buscador salió de la cabecera, el selector Cartões/Lista pasó a iconos y los filtros son "Todos", "Precisam de ti" y las seis etapas (el camino de arriba sigue filtrando por etapa). Pedidos no tiene orden elegible. Início: `jobs-toolbar.tsx` filtra "Trabalhos de hoje" con `?status=` (all, in-progress, scheduled, done, unassigned) y `?q=` (nº, cliente o ruta); el buscador global de la cabecera (sin función) desapareció y quedó la campana junto a "Novo pedido".
\n- Agenda (31/10/2026, solo diseño): `/schedule` con datos de `features/schedule/infrastructure/mock-data.ts`, todo en la URL: `?view=day|week|month`, `?date=` (día de referencia; sin él, hoy), `?show=` (all, unassigned, `vehicle:<id>` o `person:<id>`), `?day=` (día elegido en el mes) y `?job=<id>` (panel; Esc cierra). El prototipo vive "el viernes", así que los trabajos son relativos a hoy (ayer cerrado, hoy en curso, mañana programado); la semana mostrada es la que contiene la fecha. Los textos son códigos del dominio (`Access`, `HistoryEvent`, `LiveEvent`, `Issue`) traducidos en `schedule-text.ts`; nombres de clientes, direcciones y vehículos son datos de la empresa. Solo los trabajos con ficha (`detail`) abren el panel; los 17 "ligeros" solo cuentan para la carga del mes. La carga de un día es estimada (personas que piden las mudanças aceptadas entre el total de la equipa: libre sin trabajos, con espacio hasta el 50 %, casi lleno < 100 %, lleno ≥ 100 %). "Libres" del mes también es estimado (vehículos menos trabajos; personas menos las que piden). Los trabajos que se solapan en un día se dibujan lado a lado. Desactivados por falta de flujo: asignar o retirar personas y vehículo ("Atribuir", "Trocar", ✕), "Fechar trabalho" (los campos de horas y km reales salen desactivados), descargar el expediente PDF, "Reprogramar" y "Cancelar trabalho". "Abrir trabalho" enlaza a `/jobs/<id>`, que aún no existe (404). "Ver cliente" lleva a la lista de Clientes sin abrir la ficha, porque los trabajos no guardan el id del cliente. Los teléfonos de los clientes son inventados. Las personas se muestran con la función de Equipa (sin "chefe de equipa · motorista" del diseño, como en Equipa). Movido `copy-phone-button` de clients a `app/components/copy-button.tsx`. Además, `pluralize` usa las reglas de `pt-PT` para el idioma `pt` (el 0 va en plural: "0 clientes"). Pendiente: sesión y rol en la página; "por atribuir" cuenta también los trabajos programados con la equipa incompleta.
