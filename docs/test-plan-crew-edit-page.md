# Pruebas · Equipa con página de edición y foto de la persona

Fecha: 15/12/2026
Plan: `docs/plan-crew-edit-page.md` (RF-75, RF-76). Migración: `20261215154950_crew_photos` (columna `crew_members.photo_path`, bucket `crew-photos` con sus políticas y las funciones `set_crew_member_photo` y `operator_profile`).
Entorno: proyecto mudaro_app y `apps/company` en local (localhost:3001), con la sesión de administrador de "Mudanzas Peru".

## A. Base de datos (rollback, antes de aplicar)

Se aplicó la migración dentro de un bloque que termina en error a propósito, se probó como cada usuario (`set local role` y claims del JWT) y se deshizo. Después se comprobó que no quedaban la columna, el bucket, las funciones ni las políticas, y que el rol y el estado del usuario de prueba eran los de antes.

| # | Prueba | Resultado |
| --- | --- | --- |
| A1 | Poner una foto: devuelve la ruta anterior (nula) | OK |
| A2 | Cambiarla: devuelve la ruta del fichero anterior, para borrarlo del bucket | OK |
| A3 | Misma ruta otra vez: no hace nada y devuelve nulo (el fichero vigente no se borra) | OK |
| A4 | Quitarla (`null`): devuelve la ruta anterior | OK |
| A5 | Ruta de otra persona de la misma empresa: 22023 | OK |
| A6 | Ruta de otra empresa: 22023 | OK |
| A7 | El administrador lee los ficheros de su empresa (2) | OK |
| A8 | Storage: el administrador sube a la carpeta de una persona suya | OK |
| A9 | Storage: carpeta de una persona que no existe, rechazado (42501) | OK |
| A10 | Storage: carpeta de otra empresa, rechazado (42501) | OK |
| A11 | Eventos `crew_member_photo_changed`: 3 (poner, cambiar, quitar) | OK |
| A12 | El de quitar lleva `removed = true` | OK |
| B1 | Administrador de otra empresa sobre una persona ajena: P0002 | OK |
| B2 | Administrador de otra empresa solo lee los ficheros de la suya | OK |
| B3 | Administrador de otra empresa no ve las personas de la primera (RLS) | OK |
| O1 | Operario: `operator_profile()` devuelve su nombre, función y ruta de foto | OK |
| O2 | Operario: `select` directo sobre `crew_members` no devuelve filas | OK |
| O3 | Operario: lee un solo fichero del bucket, el suyo (no el de un compañero ni el de otra empresa) | OK |
| O4 | Ese fichero es el de su carpeta | OK |
| O5 | Operario intenta cambiar su foto: 42501 | OK |
| O6 | Operario intenta subir un fichero: 42501 | OK |
| O8 | Cuenta desactivada: `operator_profile()` da 42501 | OK |
| O9 | Cuenta desactivada: no lee ningún fichero | OK |
| O10 | Administrador sin persona del equipo: `operator_profile()` da 42501 | OK |
| O11 | `anon` no puede ejecutar `operator_profile()` (42501) | OK |
| O12 | `anon` no puede ejecutar `set_crew_member_photo` (42501) | OK |
| C1 | La restricción de la tabla rechaza una ruta que no es de la persona (23514) | OK |

No se pudo probar el borrado de ficheros por SQL (O7): Storage lo bloquea con un disparador ("Direct deletion from storage tables is not allowed"), también para el administrador. La política de borrado es la misma que la de `vehicle-photos`; se comprueba en el navegador (B8).

## B. Navegador

Migración aplicada el 15/12/2026 con el conector de Supabase (versión `20261215154950`). Ese mismo día se probaron B7, B9 y parte de B1 y B4 en el navegador; el resto lo hace el usuario a mano.

| # | Prueba | Resultado |
| --- | --- | --- |
| B1 | Lista: cada fila lleva ojo y lápiz; el ojo abre el panel y el lápiz la página de edición | Tabla: OK (15/12/2026). Tarjetas: pendiente |
| B2 | Tarjetas: el lápiz arriba a la derecha no tapa el nombre y la tarjeta sigue abriendo el panel | |
| B3 | Panel: datos en lectura, "Editar pessoa" y "Editar datos" llevan a la página; el interruptor y "Acesso à app" siguen en el panel | |
| B4 | Editar nombre, móvil y función y "Guardar alterações": vuelve a "Sem alterações", la lista y el panel muestran lo nuevo y el histórico recoge los cambios | Cambios sin guardar y lista de cambios: OK. Guardar: pendiente |
| B5 | Móvil mal escrito: aviso bajo el campo y no se guarda nada; nombre vacío: aviso | |
| B6 | Cambios sin guardar: contador, lista de cambios, "Descartar alterações" y aviso del navegador al recargar | |
| B7 | Foto: "Escolher foto" sube una imagen comprimida; sale en la página, la lista, las tarjetas y el panel | Página, vista previa y lista: OK (15/12/2026). Tarjetas y panel: pendiente |
| B8 | "Trocar foto": la nueva sustituye a la anterior y el fichero anterior desaparece del bucket | |
| B9 | "Remover": vuelven las iniciales y el fichero desaparece del bucket | OK (15/12/2026): sin `photo_path`, bucket vacío y dos eventos (`removed` falso y verdadero) |
| B10 | Un fichero que no es imagen o pesa más de 5 MB: aviso y no se envía | |
| B11 | Histórico del panel: "Foto cambiada" y "Foto eliminada" | |
| B12 | Persona inactiva con foto: la foto sale apagada | |
| B13 | Persona de otra empresa por URL (`/team/<id>/edit`): "não encontrado" | |
| B14 | Consola del navegador sin errores | |

## C. App del operario (otro repo)

Pendiente de la app móvil: pedir `operator_profile()`, firmar la ruta recibida en `crew-photos` (10 minutos) y mostrar la foto, o las iniciales si la ruta es nula.
