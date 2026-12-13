# Mudaro · Propuesta: panel del vehículo para consultar y página para editar

Fecha: 12/12/2026
Estado: implementado el 12/12/2026 con las recomendaciones E1 a E5. Migración `20261212170000_vehicle_edit_page` aplicada a mano el 12/12/2026. Pruebas en `docs/test-plan-vehicle-edit-page.md`. Las fotos se añadieron después, el 12/12/2026 (`docs/plan-vehicle-photos.md`).
Objetivo: que el panel lateral de Frota sirva para consultar lo importante de un vehículo y que todo lo que se edita (datos, documentos y, más adelante, fotos y mantenimiento) se haga en una página completa, con la misma estructura que Novo veículo.

## Punto de partida

- Al pulsar la flecha de un vehículo se abre el panel lateral (`vehicle-panel.tsx`). Hoy mezcla consulta y edición:
  - consulta: estado, semana, próximos trabajos, orçamentos de 30 días, uso del mes e histórico
  - edición: "Dados do veículo" (se guarda al salir de cada campo), el interruptor Ativo/Inativo y, desde el 12/12/2026, "Documentos e prazos" con sus formularios
- El panel mide unos 420 px de ancho. Los formularios de documentos (tipo, validade, notas y la caja del fichero) ya lo alargan mucho, y con fotos y mantenimiento sería peor.
- Novo veículo (`/fleet/new`, prototipo P7-2) ya es una página completa con un índice lateral ("Ficha do veículo": Tipo, Identificação, Capacidade e custos, Disponibilidade, Documentos, Fotos, Manutenção) y una vista previa. Esa estructura encaja con una página de edición.
- **Diferencia con los prototipos.** P8 (Equipa) y P9 (Clientes) editan dentro del panel ("Guarda ao sair do campo"), y Frota siguió el mismo patrón. Si Frota cambia, las tres listas dejan de comportarse igual. Ver la decisión E5.

## Propuesta

### Panel lateral: solo consulta

Se queda con lo que sirve para decidir rápido:

- Cabecera con nombre, matrícula, tipo y estado, y un botón **"Editar veículo"** que lleva a la página de edición.
- Esta semana, próximos trabajos, orçamentos de 30 días y uso del mes, como hoy.
- **Dados do veículo en lectura:** capacidad, carga máxima, coste por km (solo administrador) y tipo, como texto. Si falta el coste, el aviso enlaza a la página de edición, a esa sección.
- **Documentos en lectura:** cada documento con su estado ("Caducou há 1 dia", "Caduca em 3 dias") y "Ver ficheiro". Sin formularios. Un enlace "Gerir documentos" lleva a la página de edición, a la sección Documentos. El aviso de Frota "Ver documentos" también iría allí.
- Histórico, como hoy.

### Página de edición: `/fleet/[id]/edit`

La misma estructura que Novo veículo, con el índice a la izquierda y las secciones en el centro:

| Sección | Qué se edita | Notas |
| --- | --- | --- |
| Tipo | Tipo del vehículo | Sin los valores sugeridos del alta: el vehículo ya tiene sus datos |
| Identificação | Nombre corto y matrícula | Hoy no se pueden editar. Ver la decisión E2 |
| Capacidade e custos | Capacidad, carga máxima y coste por km | `update_vehicle_data`, que ya existe |
| Disponibilidade | Activo o inactivo, con motivo | `set_vehicle_active`, que ya existe. Ver la decisión E3 |
| Documentos | Alta, edición, renovación y baja | El componente actual `vehicle-documents.tsx` se mueve aquí, con más ancho |
| Fotos | Foto principal y fotos del estado | Hecho el 12/12/2026 (`docs/plan-vehicle-photos.md`): sección después de Documentos |

- La columna derecha mantiene la vista previa ("Assim aparece na frota") con los datos actuales.
- "Voltar à frota" vuelve a la lista con el vehículo abierto en el panel (`?vehicle=<id>`), como hace hoy el alta.
- Solo el administrador entra. La página comprueba sesión y rol en servidor; un operario, o un vehículo de otra empresa, da "não encontrado".
- Ruta nueva en `ROUTES.fleet.edit(id)`.

## Decisiones (12/12/2026: se aceptan las recomendaciones)

| # | Qué | Opciones | Recomendación |
| --- | --- | --- | --- |
| E1 | Cómo se guardan los datos en la página | (a) Botón "Guardar alterações" para Tipo, Identificação y Capacidade, con aviso si se sale sin guardar. (b) Guardar al salir de cada campo, como el panel de hoy | (a). En una página completa se espera un botón, y permite cambiar varios datos y guardarlos juntos. Documentos y fotos siguen con sus propios formularios, porque cada uno lleva su fichero |
| E2 | Nombre y matrícula | Hoy no se editan (decisión del paso 6.0a). (a) Dejarlo así. (b) Permitir editar el nombre. (c) Nombre y matrícula | (b). El nombre es un texto interno sin riesgo. La matrícula identifica el vehículo en documentos e historial; para corregir una errata basta con desactivar y crear otro, hasta que haga falta. Editar cualquiera de los dos necesita una función nueva en la base |
| E3 | Interruptor Ativo/Inativo | (a) Solo en la página. (b) En los dos sitios | (b). Mandar un vehículo al taller es una acción rápida que se hace desde la lista. El interruptor ya pide el motivo antes de desactivar |
| E4 | Botón de editar en la lista | (a) Solo en el panel. (b) También en el menú de cada fila | (a) por ahora. La flecha ya abre el panel y el panel tiene el botón |
| E5 | Equipa y Clientes | (a) Solo Frota. (b) Aplicar el mismo patrón a Equipa después | (a) ahora y decidir Equipa con su propio uso. El panel de una persona tiene pocos campos, sin ficheros, y editar allí funciona |

## Archivos que tocaría

- `app/lib/routes.ts`: `ROUTES.fleet.edit(id)`.
- `app/[lang]/(app)/fleet/[id]/edit/page.tsx` y `loading.tsx`: página nueva.
- `features/fleet/presentation/components/`:
  - `vehicle-panel.tsx`: consulta, sin formularios, y el botón "Editar veículo"
  - `vehicle-data-form.tsx`: pasa a la página y, según E1, con botón de guardar
  - `vehicle-documents.tsx`: se separa en lista de lectura (panel) y gestión (página)
  - `edit-vehicle-form.tsx` y `edit-vehicle-aside.tsx` nuevos, reutilizando las secciones de `vehicle-details-sections.tsx` y el índice de `new-vehicle-aside.tsx`
- `fleet-alerts.tsx`: los enlaces "Completar dados" y "Ver documentos" apuntan a la página de edición.
- Diccionarios en los tres idiomas y `apps/company/CLAUDE.md`.
- Con E2 (b) o (c): una migración con `update_vehicle_identity` (nombre y, si se decide, matrícula) y su evento en el historial.

No cambia la base de datos salvo por E2.

## Sugerencias para más adelante

No entran ahora. Se quitaron del diseño el 12/12/2026 para no enseñar secciones "Em breve" sin fecha.

- **Manutenção e gastos.** Oficina, combustible y coste real por km de cada vehículo. Serviría para comparar el coste por km que la empresa escribe a mano con el que sale de sus gastos reales, y para avisar de la próxima revisión por kilómetros, no solo por fecha (hoy la revisión es un documento con validade, RF-70). Necesita requisito propio y su tabla. Si se retoma, iría como una sección más de esta página, después de Fotos.
