# Pruebas · fotos del vehículo

Fecha: 12/12/2026
Plan: `docs/plan-vehicle-photos.md` (RF-73, RF-74). Migración: `20261212180000_vehicle_photos` (tabla `vehicle_photos`, `vehicles.main_photo_id`, bucket `vehicle-photos` y las funciones `add_vehicle_photos`, `set_vehicle_main_photo` y `delete_vehicle_photo`).
Entorno: proyecto mudaro_app y `apps/company` en local (localhost:3001), con la sesión de administrador de "Mudanzas Peru" y el vehículo AA-00-AA.

## A. Base de datos (rollback, antes de aplicar)

Se creó todo dentro de una transacción, se probó como el administrador y se deshizo. Después se comprobó que no quedaba la tabla, la columna, el bucket, las funciones ni ningún evento.

| # | Prueba | Resultado |
| --- | --- | --- |
| A1 | Tres fotos de una vez: devuelve tres ids y la primera pasa a principal | OK |
| A2 | Fecha guardada y nota recortada ("  Porta traseira  " → "Porta traseira") | OK |
| A3 | Sin fecha cuenta hoy en Lisboa; sin nota queda `null` | OK |
| A4 | Cambiar la principal | OK |
| A5 | Quitar la principal (`null`) | OK |
| A6 | Borrar la principal devuelve la ruta del fichero y el vehículo vuelve al icono | OK |
| A7 | Ruta de otra empresa: 22023 | OK |
| A8 | Sin fotos: 22023 | OK |
| A9 | Once fotos: 22023 | OK |
| A10 | Vehículo de otra empresa o inexistente: rechazado (22023 por la ruta) | OK |
| A11 | Nota de más de 300 caracteres: 23514 | OK |
| A12 | Principal que no existe: P0002 | OK |
| A13 | Borrar una foto que no existe: P0002 | OK |
| A14 | Storage: el administrador sube a la carpeta de su vehículo | OK |
| A15 | Storage: carpeta de un vehículo que no es suyo, rechazado (42501) | OK |
| A16 | Storage: carpeta de otra empresa, rechazado (42501) | OK |
| A17 | El administrador lee sus fotos por RLS | OK |
| A18 | Eventos: `vehicle_photos_added` (3 y 1), `vehicle_main_photo_changed` (con `removed`) y `vehicle_photo_deleted` | OK |
| A19 | Usuario sin empresa: 42501 y no lee ninguna foto | OK |
| A20 | `anon` no puede ejecutar ninguna de las tres funciones | OK |

Tras aplicarla (12/12/2026): registrada en `schema_migrations`, bucket privado con sus 3 políticas, `anon` sin permiso de ejecución y la app sin permiso de insertar en la tabla. Ya había una foto principal real subida desde la app, con su fichero y su evento.

## B. Navegador (los cambios se quedan en la base, como en las pruebas anteriores)

Pendiente: las hace el usuario a mano (13/12/2026).

| # | Prueba | Resultado |
| --- | --- | --- |
| B1 | Sin fotos: la sección muestra el icono, "Escolher foto", "Ainda sem fotos do estado." y el índice sin número | |
| B2 | "Escolher foto": la foto se sube comprimida, pasa a principal y sale en la vista previa, la lista, las tarjetas y el panel | |
| B3 | "Trocar foto": la nueva pasa a principal y la anterior sigue en el estado | |
| B4 | "Remover": la foto sigue en la cuadrícula y la frota vuelve al icono | |
| B5 | Añadir varias fotos arrastrándolas: miniaturas, "N fotos escolhidas", fecha de hoy por defecto | |
| B6 | Guardar con nota y fecha anterior: salen en la cuadrícula ordenadas por fecha, con "Tirada a dd/mm/aaaa" y la nota | |
| B7 | Fecha futura: "A data não pode ser depois de hoje." y no se envía nada | |
| B8 | Fecha mal escrita: aviso de dd/mm/aaaa | |
| B9 | Un fichero que no es imagen no entra en la selección | |
| B10 | Más de 10 fotos: se quedan las 10 primeras y sale el aviso | |
| B11 | "Usar a primeira como foto principal" al añadir | |
| B12 | "Usar como principal" en una foto de la cuadrícula | |
| B13 | Eliminar en dos pasos ("Não" cancela); eliminar la principal deja el icono; el fichero desaparece del bucket | |
| B14 | Histórico del panel: "Foto principal adicionada", "N fotos adicionadas", "Foto principal alterada/removida", "Foto eliminada" | |
| B15 | Panel: tira de cuatro fotos, "+N" cuando hay más, cada foto se abre en otra pestaña, "Gerir fotos" baja a la sección | |
| B16 | Vehículo inactivo con foto: la foto sale apagada en la lista | |
| B17 | Novo veículo: Fotos sale como "Na ficha" en el índice y en "Mais sobre o veículo" | |
| B18 | Consola del navegador sin errores | |
