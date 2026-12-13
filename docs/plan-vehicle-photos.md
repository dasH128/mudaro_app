# Mudaro · Propuesta: fotos del vehículo

Fecha: 12/12/2026
Estado: implementado el 12/12/2026 con las dos partes (F1 b: RF-73 y RF-74, P2). Migración `20261212180000_vehicle_photos` probada con rollback (20 de 20) y aplicada a mano el 12/12/2026. Pruebas en `docs/test-plan-vehicle-photos.md`.
Objetivo: que la empresa pueda poner una foto a cada vehículo para reconocerlo y guardar fotos de su estado con fecha. Es el apartado "Fotos" que hoy sale como "Em breve" en Novo veículo (prototipo P7-2: "Para a equipa reconhecer o veículo e registar o estado").
Relacionado: `docs/plan-vehicle-edit-page.md` (dónde se gestionan) y `docs/plan-vehicle-documents.md` (mismo patrón de ficheros).

## Punto de partida

- No hay requisito ni tabla. El vehículo se dibuja siempre con un icono de camión o furgoneta (`VehicleTile`).
- Ya existen dos patrones de ficheros que se pueden reutilizar:
  - `job-evidence`: fotos de los trabajos, comprimidas en el navegador (1600 px, JPEG) y subidas desde el servidor
  - `vehicle-documents`: bucket por empresa y vehículo, con funciones que dejan el evento en el historial y devuelven la ruta del fichero que deja de usarse
- Los daños que ocurren durante una mudanza ya se registran en la incidencia del trabajo (`incidents` y `evidence`). Las fotos del vehículo no dependen de ningún trabajo.

## Dos usos distintos

| | Foto principal | Fotos del estado |
| --- | --- | --- |
| Para qué | Reconocer el vehículo de un vistazo | Demostrar cómo estaba en una fecha (golpes, arañazos, interior) |
| Cuántas | Una por vehículo | Varias, cada una con fecha y nota |
| Dónde se ve | En lugar del icono: lista y tarjetas de Frota, cabecera del panel, agenda y, más adelante, la app del operario | En la ficha del vehículo, sección "Fotos", ordenadas por fecha |
| Quién la ve | Toda la empresa, operarios incluidos | Administradores. Ver la decisión F3 |

## Propuesta de requisitos

| ID | Requisito | Prioridad propuesta | Criterio de aceptación |
| --- | --- | --- | --- |
| RF-73 | Foto principal del vehículo | P2 | El administrador sube, cambia o quita la foto. Sustituye al icono en la lista, las tarjetas, el panel y la agenda. Sin foto se ve el icono de hoy |
| RF-74 | Fotos del estado del vehículo | P2 | El administrador añade fotos con fecha (por defecto, hoy) y una nota opcional, y elimina las que suba por error. Se ven en la ficha, de la más reciente a la más antigua. Cada alta y baja queda en el historial (RNF-08) |

P2 porque no afecta a ningún orçamento ni a ninguna obligación legal. RF-73 tiene más valor cuando exista la app del operario.

## Propuesta de datos

```
Table vehicle_photos {
  id uuid [pk]
  company_id uuid [not null]
  vehicle_id uuid [not null]   // clave compuesta (vehicle_id, company_id), como vehicle_documents
  file_path text [not null]    // <company_id>/<vehicle_id>/<archivo> en el bucket vehicle-photos
  taken_on date [not null]     // cuándo se hizo; por defecto, hoy
  note text
  created_by uuid
  created_at timestamptz
}

vehicles.main_photo_id uuid   // referencia a vehicle_photos; null = icono
```

- **Una sola tabla para los dos usos.** La foto principal es una de las fotos, marcada desde `vehicles`. Así se puede elegir como principal una foto del estado ya subida, y no hay dos sitios donde guardar imágenes.
- **Bucket privado `vehicle-photos`**, solo JPEG, PNG y WebP, hasta 5 MB. Las fotos se comprimen en el navegador antes de subir (1600 px, JPEG), como las de los trabajos.
- **Funciones** `add_vehicle_photo`, `delete_vehicle_photo` y `set_vehicle_main_photo`: solo el administrador, empresa de la sesión, evento en `audit_log` (`entity = 'vehicle'`). Borrar la foto principal deja el vehículo con el icono.
- **Enlaces firmados.** Las fotos se muestran con enlaces de 10 minutos. La lista de Frota firmaría solo las fotos principales de los vehículos visibles, en una sola llamada.

## Pantallas

- **Gestión:** en la página de edición del vehículo (`docs/plan-vehicle-edit-page.md`), sección "Fotos". La misma caja para elegir o arrastrar ficheros que en documentos, aceptando varias fotos a la vez. Cada foto con su fecha, su nota, "Usar como principal" y "Eliminar".
- **Consulta:** en el panel lateral, la foto principal en la cabecera y una tira con las últimas fotos del estado que abre cada una en grande.
- **Lista y tarjetas:** la foto principal en lugar del icono, recortada al mismo tamaño.
- **Novo veículo:** "Fotos" pasa a "Na ficha", como los documentos, porque el fichero necesita el id del vehículo.
- No hay prototipo de ninguna de estas piezas.

## Decisiones que necesito

| # | Qué | Opciones | Recomendación |
| --- | --- | --- | --- |
| F1 | Alcance | (a) Solo la foto principal (RF-73). (b) Las dos (RF-73 y RF-74) | (a) primero. Es pequeña y se nota en toda la interfaz. RF-74 cuando una empresa del piloto lo pida |
| F2 | Prioridad | P1 o P2 | P2 |
| F3 | ¿Las ve el operario? | (a) La principal sí, las del estado no. (b) Todas. (c) Ninguna | (a). La principal es para que el equipo reconozca el vehículo. Las del estado pueden servir en una reclamación y basta con que las vea el administrador. Hoy el operario no tiene app, así que se puede decidir al hacerla |
| F4 | Dónde se gestionan | (a) En la página de edición. (b) En el panel, como los documentos hoy | Depende de `docs/plan-vehicle-edit-page.md`. Si se aprueba, (a) |
| F5 | Conservación | Cuánto tiempo se guardan las fotos del estado | Abierta en `requirement-mvp.md` (sección 11: plazo de conservación de fotos y firmas). Se decide junto con esa |

## Lo que se hizo (12/12/2026)

Decisiones: F1 (b), las dos partes; F2 P2; F3 sin cambios hasta que exista la app del operario (hoy solo el administrador ve las fotos, también la principal, porque solo él entra en el panel); F4 (a), en la página de edición; F5 sigue abierta.

- **Base de datos** (`20261212180000_vehicle_photos`): tabla `vehicle_photos`, columna `vehicles.main_photo_id` con clave compuesta `(id, main_photo_id) → vehicle_photos (vehicle_id, id)` para que la principal sea siempre del mismo vehículo, y `on delete set null (main_photo_id)` para volver al icono al borrarla. Bucket privado `vehicle-photos` (JPEG, PNG y WebP, 5 MB). Funciones:
  - `add_vehicle_photos`: de 1 a 10 fotos ya subidas, con la misma fecha y nota; con `p_main`, la primera pasa a principal. Un solo evento `vehicle_photos_added`.
  - `set_vehicle_main_photo`: elige o quita la principal (`null`). Si no cambia nada no deja evento.
  - `delete_vehicle_photo`: elimina y devuelve la ruta del fichero para borrarlo del bucket.
- **Subida**: las fotos se comprimen en el navegador (`app/lib/compress-image.ts`, compartido con las fotos de los trabajos) y la Server Action las sube con la sesión del administrador. Antes de enviar se comprueba que el envío cabe en los 6 MB de las Server Actions. Si el registro en la base falla, los ficheros subidos se borran.
- **Enlaces firmados**: `getFleetOverview` firma en una sola llamada las fotos principales de toda la frota y todas las fotos del vehículo abierto o en edición (`signPhotosOf`).
- **Pantallas**:
  - página de edición: sección "Fotos" con la foto principal ("Escolher foto" o "Trocar foto" sube una foto nueva y la marca como principal; "Remover" la quita sin borrarla), caja para añadir varias fotos con fecha, nota y "Usar a primeira como foto principal", y cuadrícula con "Usar como principal" y "Eliminar" en dos pasos; el índice muestra cuántas hay y la vista previa usa la principal
  - lista, tarjetas y cabecera del panel: la foto principal en lugar del icono
  - panel: tira con las cuatro más recientes (cada una se abre en grande) y "Gerir fotos"
  - Novo veículo: Fotos pasa a "Na ficha"
- **Sin hacer**: la foto en la agenda (no muestra icono de vehículo) y abrir la foto en grande dentro de la página (hoy abre el enlace firmado en otra pestaña).
