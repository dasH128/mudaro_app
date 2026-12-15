# Mudaro · Propuesta: Equipa con panel de consulta, página de edición y foto de la persona

Fecha: 15/12/2026
Estado: plan confirmado el 15/12/2026 (decisiones T1 a T6). Implementado el 15/12/2026: listas y página de edición (commits 1 y 2) y la foto (commit 3, migración `20261215154950_crew_photos`, probada con rollback). Pruebas en `docs/test-plan-crew-edit-page.md`.
Objetivo: que Equipa se comporte igual que Frota (ojo para consultar, lápiz para editar, página de edición completa) y que cada persona del equipo pueda tener una foto, que el administrador gestiona y que el operario ve en la app móvil.
Relacionado: `docs/plan-vehicle-edit-page.md` (el patrón que se copia) y `docs/plan-vehicle-photos.md` (mismo patrón de ficheros).

## Punto de partida

- Cada fila de Equipa (tabla y tarjetas) tiene un solo botón, la flecha, que abre el panel lateral (`person-panel.tsx`).
- El panel mezcla consulta y edición: "Dados" (nombre, telemóvel y función, se guardan al salir de cada campo con `update_crew_member`), el interruptor Ativo/Inativo y "Acesso à app" (invitar, reenviar). Además tiene estado, semana, trabajos, números de 30 días e histórico.
- No existe página de edición ni `ROUTES.team.edit`.
- `crew_members` no tiene foto. El avatar (`PersonAvatar`) pinta iniciales con un color estable por id, y lo usan la tabla, las tarjetas y el panel.
- Frota ya hizo este cambio el 12/12/2026 (panel de consulta, `/fleet/[id]/edit`, fotos) y el 14/12/2026 (ojo y lápiz en la lista).
- En `plan-vehicle-edit-page.md` la decisión E5 dejó Equipa para más adelante. Esta propuesta la retoma: se aplica el mismo patrón para que las dos listas se comporten igual.

## Decisiones (15/12/2026)

| # | Qué | Decisión |
| --- | --- | --- |
| T1 | Vista de Equipa | Igual que Frota: panel de consulta, ojo y lápiz en la lista y página de edición |
| T2 | Quién tiene foto | Solo las personas del equipo (`crew_members`). Los administradores no |
| T3 | Dónde se invita a la app del operario (RF-03) | En el panel, completo, como el interruptor Ativo/Inativo de Frota. No se mueve a la página de edición |
| T4 | Tamaño de la foto | 512 px de lado máximo. Es un avatar: ahorra espacio y tiempo de subida |
| T5 | Plazo de conservación (RNF-04) | Se decide con el resto de fotos y firmas, no aquí. Ya figura como pendiente en `requirement-mvp.md` y afecta a todas las fotos |
| T6 | Foto en la app del operario | El operario ve su propia foto. La sube y la cambia solo el administrador. La app móvil está en otro repo; este repo solo pone la base de datos que la app consume |

## Propuesta

### Lista: ojo y lápiz

- Tabla (`team-table.tsx`): el chevron se sustituye por el ojo (abre el panel, `?person=<id>`) y el lápiz (va a la página de edición). La última columna pasa de 44 a 88 px en `COLS_FULL` y `COLS_COMPACT`.
- Tarjetas (`team-cards.tsx`): los mismos dos botones.
- Los convites pendientes (`kind: "invite"`) no son personas editables: solo llevan el ojo. Hoy el filtro "Convites" no sale (cada persona es una sola fila), así que en la práctica el caso no aparece; se contempla por si vuelve.
- No hace falta `canEdit`: Equipa ya es solo para administradores.
- Iconos `eye` y `pencil` ya existen en `packages/ui`. Textos nuevos `table.edit` en los tres diccionarios.

### Panel lateral: consulta y acciones rápidas

- Cabecera con avatar o foto, nombre, función y estado, y un botón **"Editar pessoa"** que lleva a la página.
- Estado, semana, trabajos, números de 30 días e histórico, como hoy.
- **Dados en lectura:** nombre, telemóvel (con el aviso si falta, que enlaza a la página de edición) y función, como texto.
- **Acesso à app completo, como hoy (T3):** "Sem conta" con el formulario para invitar por email o con un enlace para copiar, "Convite pendente" con reenviar, o "Já tem conta na app". `invite-crew-form.tsx` no se mueve.
- **Interruptor Ativo/Inativo** en el panel, y también en la página, como en Frota (E3 de vehículos).
- Criterio, igual que en Frota: el panel conserva las acciones rápidas y puntuales (activar o desactivar, invitar), y la página tiene la edición de datos y de ficheros. Los documentos de Frota se movieron a la página porque llevan fichero, validade y notas y alargaban el panel; invitar es un campo de email y dos botones.

### Página de edición: `/[lang]/team/[id]/edit`

Misma estructura que `fleet/[id]/edit`: índice a la izquierda, secciones en el centro y vista previa a la derecha ("Assim aparece na equipa").

| Sección | Qué se edita | Notas |
| --- | --- | --- |
| Foto | Elegir, trocar o remover | Ver más abajo |
| Dados | Nombre, telemóvel y función | `update_crew_member`, que ya existe. Se guardan juntos con "Guardar alterações" (todo o nada), con aviso del navegador si se cierra con cambios |
| Disponibilidade | Ativo o inativo, con motivo | `set_crew_member_active`, que ya existe |

- "Voltar à equipa" vuelve a la lista con la persona abierta (`?person=<id>`).
- La página comprueba sesión y rol en servidor. Una persona de otra empresa, o un operario que intente entrar, da "não encontrado".
- Ruta nueva `ROUTES.team.edit(id)`.

### Foto de la persona

Una foto por persona, sin galería: no hace falta tabla aparte.

**Base de datos** (migración nueva, copiando el patrón de `20261212180000_vehicle_photos.sql`):

- Columna `crew_members.photo_path text null`, con check `photo_path like company_id::text || '/' || id::text || '/%'`.
- Bucket privado `crew-photos`: JPEG, PNG y WebP, 5 MB. Tres políticas de administrador (leer, subir, borrar) por carpeta de empresa. En la de subir, se comprueba que la carpeta de la persona pertenece a la empresa. `objects.name` va cualificado, como en la corrección de `20261212160000`.
- Políticas del propio operario (T6), porque la foto son dos cosas con reglas separadas, la fila y el fichero:
  - **Fichero:** política de `select` en `storage.objects` para `crew-photos`: el operario lee solo el objeto de su persona, comparando la segunda carpeta de la ruta con `current_crew_member_id()`. Con ella la app pide una URL firmada de 10 minutos de su propia foto y de ninguna otra.
  - **Fila:** función `operator_profile()`, `security definer`, que devuelve solo `name`, `position` y `photo_path` de la persona de la sesión. Sigue el patrón de `operator_history` y `operator_schedule`: nunca se concede `select` sobre `crew_members` al operario, porque la RLS filtra filas y no columnas y vería los teléfonos de sus compañeros.
  - `operator_profile()` usa `current_crew_member_id()` (ya existe). Sin sesión, con cuenta o empresa desactivadas, o con cuenta sin persona vinculada, da `42501`, como las demás funciones del operario.
  - Subir, cambiar y borrar siguen siendo solo del administrador: el operario solo lee.
- Función `set_crew_member_photo(p_id uuid, p_file_path text)`, solo administrador, `security definer`. Con `p_file_path` nulo quita la foto. Devuelve la ruta anterior para que el servidor borre el fichero viejo. Deja el evento `crew_member_photo_changed` en `audit_log` (RNF-08).
- Errores como en el resto: `42501` sin permiso, `P0002` persona de otra empresa, `22023` ruta no válida.
- Después: `pnpm db:types` (los tipos no se escriben a mano) y un test SQL con rollback, en `docs/test-plan-crew-edit-page.md`. Además de las pruebas del administrador, el test cubre al operario:
  - ve su propia foto (fichero y `operator_profile()`);
  - no ve la de un compañero de su empresa;
  - no ve la de otra empresa;
  - no puede subir ni borrar;
  - con la cuenta desactivada, `operator_profile()` da `42501`;
  - `select` directo sobre `crew_members` sigue sin devolver nada.

**Servidor** (`features/team`):

- `team.repo.ts`: subir el fichero al bucket desde el servidor, llamar a la función, borrar el fichero anterior y, si la función falla, borrar el recién subido. Las URL firmadas (10 minutos, RNF-05) se piden en lote en `getTeamOverview`, no una a una.
- Acciones de servidor "cambiar" y "quitar", con `requireCompanySession` y rol de administrador, y validación con zod (tipo y tamaño). Se revalida la lista y la página de edición.
- `changeOf` (en `team.repo.ts`) y `team-text.ts` reconocen el evento nuevo para el histórico.

**Navegador:**

- Las fotos se comprimen antes de subir. `compressImage` (`app/lib/compress-image.ts`) usa 1600 px fijos, demasiado para un avatar. Se le añade un parámetro opcional de lado máximo (propongo 512 px) sin cambiar su uso actual en trabajos y vehículos.
- Componente nuevo `crew-photo.tsx` en la página de edición, con vista previa, "Escolher", "Trocar" y "Remover".

**Mostrar la foto:**

- `Member.photoUrl: string | null` en `domain/types.ts`.
- `PersonAvatar` pinta la imagen redonda cuando hay URL, y las iniciales cuando no. Es el único sitio que hay que tocar para la tabla, las tarjetas y el panel.
- La imagen lleva `alt=""` porque el nombre ya está al lado.

## Lo que queda para la app móvil (otro repo)

Este repo deja listo el acceso; el resto es de la app Flutter:

- Llamar a `operator_profile()` y, con el `photo_path` recibido, pedir la URL firmada al bucket `crew-photos` (`createSignedUrl`, 10 minutos).
- Mostrar la foto donde corresponda y las iniciales si `photo_path` es nulo.
- No guardar la URL firmada más tiempo del que dura; pedirla de nuevo al abrir la pantalla.
- Sin pantalla de edición de la foto: la gestiona el administrador.

Lo que no he podido comprobar es si la app ya tiene una pantalla de perfil ni cómo pide hoy los ficheros; hay que revisarlo en ese repo antes de cerrar el contrato de `operator_profile()` (campos y nombres).

## Requisitos

Se añadirían a `requirement-mvp.md`, justo después de RF-74 (los números libres siguientes son RF-75 y RF-76; hay que comprobarlo al escribirlos):

- **RF-75 (P2)**: Equipa con panel de consulta y página de edición. El administrador edita nombre, telemóvel y función en `/team/[id]/edit`; el panel muestra los datos en lectura.
- **RF-76 (P2)**: Foto de la persona del equipo. El administrador sube, cambia o quita la foto desde la página de edición. Sustituye a las iniciales en la lista, las tarjetas y el panel. La ven los administradores y la propia persona en la app del operario, nadie más. Cada cambio queda en el historial (RNF-08).

## Archivos que tocaría

- `supabase/migrations/<fecha>_crew_photos.sql` (columna, bucket, políticas del administrador y del operario, `set_crew_member_photo` y `operator_profile`) y `packages/supabase/src/database.types.ts` (regenerado).
- `app/lib/routes.ts`, `app/lib/compress-image.ts`.
- `app/[lang]/(app)/team/[id]/edit/page.tsx` y `loading.tsx`.
- `features/team/`:
  - `domain/types.ts`: `photoUrl` y el cambio `photo-changed`.
  - `infrastructure/team.repo.ts`: `getCrewMember`, URL firmadas, subir y borrar.
  - `application/actions/`: acciones de foto y de guardado de la página.
  - `application/schemas/`: zod de la foto.
  - `presentation/components/`: `team-table.tsx`, `team-cards.tsx`, `team-parts.tsx`, `person-panel.tsx` (consulta), `crew-data-form.tsx` (pasa a la página con botón de guardar), y `edit-crew-form.tsx`, `edit-crew-aside.tsx` y `crew-photo.tsx` nuevos. `invite-crew-form.tsx` no cambia.
  - `presentation/team-text.ts`.
- Diccionarios `en.json`, `es.json` y `pt.json`.
- `apps/company/CLAUDE.md` (filas de Equipa y la nueva página), `requirement-mvp.md` y `docs/test-plan-crew-edit-page.md`.

## Orden de trabajo (un tema por commit)

1. Ojo y lápiz en la lista, con la ruta ya declarada. Hasta el paso 2 el lápiz llevaría a una página que aún no existe, así que 1 y 2 conviene revisarlos juntos.
2. Página de edición y panel de consulta (sin foto).
3. Foto: migración, tipos, servidor, componente y avatar.
4. Documentación (requisitos, CLAUDE.md y plan de pruebas).

Al terminar cada paso se ejecutan `pnpm lint` y `pnpm typecheck`. La migración se prueba con rollback antes de aplicarla; no la aplico sin que lo confirmes.
