# Pruebas · página de edición del vehículo

Fecha: 12/12/2026
Plan: `docs/plan-vehicle-edit-page.md`. Migración: `20261212170000_vehicle_edit_page` (función `update_vehicle`).
Entorno: proyecto mudaro_app y `apps/company` en local (localhost:3001), con la sesión de administrador de "Mudanzas Peru" y el vehículo AA-00-AA.

## A. Base de datos (rollback, antes de aplicar)

Se creó la función dentro de una transacción, se probó como el administrador y se deshizo todo. Después se comprobó que no quedaba la función ni ningún cambio.

| # | Prueba | Resultado |
| --- | --- | --- |
| A1 | Guardar sin cambios no deja eventos | OK |
| A2 | Nombre con espacios se guarda recortado, junto con la capacidad | OK |
| A3 | Dos datos cambiados dejan dos eventos (`vehicle_renamed` y `vehicle_capacity_changed`) | OK |
| A4 | Nombre vacío se guarda como `null` (la frota muestra la matrícula) | OK |
| A5 | Desactivar con motivo guarda activo, motivo y fecha | OK |
| A6 | Un coste fuera de límites falla (23514) y no cambia el nombre: todo o nada | OK |
| A7 | Nombre de más de 60 caracteres falla (23514) | OK |
| A8 | Vehículo inexistente: P0002 | OK |
| A9 | Desactivar sin motivo: 22023 | OK |
| A10 | Usuario sin empresa: 42501 | OK |
| A11 | `anon` no puede ejecutarla | OK |

Tras aplicarla: registrada en `schema_migrations` y `anon` sin permiso de ejecución.

## B. Navegador (los cambios se quedan en la base, a petición del usuario)

| # | Prueba | Resultado |
| --- | --- | --- |
| B1 | El panel es de consulta: datos en lectura, "Editar dados", "Gerir documentos", botón "Editar veículo" e interruptor Ativo | OK |
| B2 | "Gerir documentos" abre la página en la sección Documentos | OK tras el fallo 1 |
| B3 | Cambiar nombre y capacidad: la columna derecha lista los dos cambios y se activan los botones | OK |
| B4 | "Descartar alterações" vuelve a los valores guardados | OK |
| B5 | "Guardar alterações": "Alterações guardadas", título y camino con el nombre nuevo; en la base, `Bonbonli 1 teste`, 8,5 m³ y dos eventos | OK |
| B6 | Desactivar con "Outro motivo" desde la página y guardar | OK |
| B7 | Añadir IPO con validade 22/12/2026 y PDF: "Caduca em 10 dias", "Renovar", "Ver ficheiro", aviso en el índice y en la columna derecha | OK |
| B8 | Renovar la IPO a 22/12/2027: "Em dia", "Todos em dia" y sin aviso en el índice | OK |
| B9 | Capacidad vacía: resumen de errores arriba y "Indica a capacidade em m³." en el campo | OK |
| B10 | Descartar tras un error quita los errores | OK tras el fallo 2 |
| B11 | "Voltar à frota": la lista muestra el vehículo inactivo, con el nombre y la capacidad nuevos | OK |
| B12 | Reactivar desde el interruptor del panel; el histórico muestra todos los cambios, también "Nome: Bonbonli 1 → Bonbonli 1 teste" | OK |
| B13 | El panel lista la IPO en lectura, con "Em dia" y "Ver ficheiro" | OK |
| B14 | Sin errores en la consola | OK |

Estado final en la base: nombre `Bonbonli 1 teste`, 8,5 m³, activo, una IPO válida hasta 22/12/2027 con su fichero.

## Fallos encontrados

1. Los enlaces con `#section-…` no bajaban a la sección: la página se pinta después del esqueleto de carga y el navegador no la encuentra a tiempo. Arreglado: la página baja a la sección al montarse.
2. Tras un error de validación, "Descartar alterações" devolvía los valores pero dejaba los errores en pantalla. Arreglado: descartar oculta los errores del último envío.
3. El subtítulo de Tipo era el del alta ("Usamos o tipo para sugerir valores habituais"). Cambiado por uno propio de la edición.

## Pendiente de revisar

- Al editar un documento, el formulario no dice de qué documento se trata (el tipo no se muestra porque no cambia). En la lista ancha se entiende por la posición, pero estaría bien repetir el nombre.
- El aviso de cambios sin guardar es el del navegador: cubre cerrar y recargar, no los enlaces internos de la app.
- Sin probar en tema oscuro ni en móvil.
