# Mudaro · Propuesta: documentos y plazos del vehículo

Fecha: 12/12/2026
Estado: implementada el 12/12/2026 (RF-70 y RF-71). Migración `20261212150000_vehicle_documents.sql` aplicada a mano en `mudaro_app`; sección "Documentos e prazos" en la ficha del vehículo y aviso en Frota. Pruebas en `docs/test-plan-vehicle-documents.md`. Pendientes: RF-72 (P2) y D5.
Objetivo: que la empresa guarde los documentos de cada vehículo (inspección, seguro, revisiones y los que quiera) con su fecha de caducidad, y que Mudaro le avise antes de que caduquen. Es el apartado "Documentos e prazos" que hoy sale como "Em breve" en la página de nuevo vehículo (prototipo P7-2).

## Punto de partida

- `vehicles` guarda tipo, matrícula, nombre, capacidad (m³), carga máxima (kg) y estado. No guarda el peso bruto ni la fecha de primera matrícula.
- No hay ningún requisito sobre documentos del vehículo en `requirement-mvp.md` ni tablas en `mudaro-model.dbml`. Solo existe en el prototipo.
- Ya hay un patrón para ficheros: el bucket privado `job-evidence` (`20261120400000_job_execution.sql`), con rutas `company_id/...`, políticas por `current_company_id()` y URLs firmadas.
- Decisión abierta en `requirement-mvp.md` (sección 11): qué exige el IMT según el tipo de vehículo.

## Qué exige la ley (búsqueda del 12/12/2026)

Lo he buscado en internet. Hay partes confirmadas en fuentes oficiales y partes que solo vienen de fuentes secundarias. Hay que confirmarlo con el IMT o con una empresa del piloto antes de tratarlo como regla.

| Documento | A quién se aplica | Plazo | Fuente | Confianza |
| --- | --- | --- | --- | --- |
| Licencia de transporte por cuenta ajena (alvará y copia certificada por vehículo) | Vehículos de peso bruto igual o superior a 2500 kg | Según la licencia | DL 257/2007, art. 3.º; gov.pt | Confirmado que hace falta licencia. No he confirmado la lista de lo que va a bordo |
| Inspección periódica (IPO) | Todos | Pesados de mercancías: la primera al año de la matrícula y después cada año | IMT | Confirmado para pesados |
| Inspección periódica (IPO) | Ligeros de mercancías | La primera a los 2 años y después cada año | Fuentes secundarias | Por confirmar |
| Seguro obligatorio de responsabilidad civil | Todos | Según la póliza | Conocido, no lo he verificado en esta búsqueda | Alta, por confirmar la fuente |
| Revisión del tacógrafo | Vehículos con tacógrafo (en general, más de 3,5 t) | Creo que cada 2 años (Reglamento UE 165/2014), lo hacen entidades reconocidas | Despachos del DR sobre entidades de verificación | Plazo por confirmar |
| Guía de transporte | Cada transporte, no el vehículo | Por viaje | DL 257/2007 | Confirmado. Fuera de esta propuesta |

Consecuencia para el producto: **qué documentos hacen falta depende del peso bruto del vehículo, y Mudaro no lo guarda.** El tipo (`small-van`, `van`, `medium-truck`, `large-truck`) no basta para saber si pasa de 2500 kg o de 3500 kg.

## Documentos genéricos o tipos fijos

La idea de partida es que todo son documentos y no importa cuál sea. Estoy de acuerdo en el modelo de datos: una sola tabla, la misma pantalla y el mismo aviso para cualquier documento. Así la empresa puede subir lo que use (alvará, carta verde, contrato de leasing) sin esperar a que Mudaro lo añada.

Pero recomiendo que el documento lleve un **tipo de una lista corta, con "Outro" y nombre libre**, en lugar de un nombre libre siempre. Sale casi gratis y aporta cuatro cosas que un nombre libre no da:

1. **Saber qué falta.** Con tipos, Frota puede decir "3 vehículos sin seguro registrado". Con nombres libres ("Seguro", "seguro Fidelidade", "Apólice") no se puede contar.
2. **Proponer la siguiente fecha.** Al renovar una IPO de un pesado, la nueva caducidad es un año después. Con el tipo se puede sugerir. Sigue siendo editable.
3. **Avisar con la antelación adecuada.** La IPO se marca con poca antelación; un seguro conviene verlo antes para comparar precios.
4. **Mostrarlo en la agenda.** Si el día de la mudanza el vehículo tiene la IPO o el seguro caducados, la agenda puede avisar al asignarlo. Para eso hace falta saber cuáles son esos documentos.

Lo que **no** recomiendo en el piloto es que Mudaro decida qué documentos son obligatorios según el peso. La tabla anterior no está confirmada y no guardamos el peso bruto. Mejor que sea la empresa quien añade lo que tiene, y Mudaro solo avisa de lo que caduca y de lo que nunca se ha registrado entre los tipos principales.

## Propuesta de requisitos

Nuevos IDs a continuación de RF-69, en M2 · Configuración.

| ID | Requisito | Prioridad propuesta | Criterio de aceptación |
| --- | --- | --- | --- |
| RF-70 | Registrar documentos de un vehículo: tipo, fecha de caducidad opcional, notas y fichero opcional (PDF, JPEG o PNG) | P1 | El administrador añade, edita y elimina documentos desde la ficha del vehículo. Cada cambio queda en el historial (RNF-08). El operario no los ve |
| RF-71 | Aviso de documentos que caducan | P1 | Frota y la ficha del vehículo muestran los documentos caducados y los que caducan en los próximos 30 días. Un vehículo con un documento caducado sigue disponible: es un aviso, no un bloqueo |
| RF-72 | Aviso en la agenda | P2 | Al asignar un vehículo a un trabajo cuya fecha cae después de la caducidad de su IPO o su seguro, la pantalla lo avisa |

P1 (D3) porque no forma parte del recorrido de la llamada al presupuesto aceptado.

## Propuesta de datos

```
Enum vehicle_document_type {
  inspection        // IPO
  insurance         // seguro obligatorio
  tachograph        // revisión del tacógrafo
  transport_license // copia certificada del alvará o licencia
  service           // revisión del taller
  other             // con nombre libre
}

Table vehicle_documents {
  id uuid [pk]
  company_id uuid [not null]
  vehicle_id uuid [not null]    // clave compuesta (vehicle_id, company_id) como en el resto del esquema
  type vehicle_document_type [not null]
  name text                     // obligatorio solo si type = other
  expires_on date               // opcional: hay documentos sin caducidad
  notes text
  file_path text                // <company_id>/<vehicle_id>/<archivo> en el bucket vehicle-documents
  created_by uuid
  updated_by uuid
  created_at timestamptz
  updated_at timestamptz
}
```

- **Un documento vigente por tipo y vehículo, salvo `other`** (D2). Índice único parcial `(vehicle_id, type) where type <> 'other'`. Renovar sustituye la fecha y el fichero; la fecha anterior queda en el historial (`audit_log`), no como otra fila.
- `name` obligatorio cuando `type = 'other'` y vacío en el resto (restricción `check`).
- **RLS por `company_id`** (RNF-01). Leen y escriben solo los administradores. Las escrituras van por funciones (`save_vehicle_document`, `delete_vehicle_document`) que dejan el evento en `audit_log`, igual que `update_vehicle_data`.
- **Bucket privado `vehicle-documents`** con rutas `company_id/vehicle_id/<archivo>` (sin el id del documento, que no existe todavía al subir), la misma forma de políticas que `job-evidence` y URLs firmadas. PDF, JPEG o PNG, hasta 5 MB: el mismo límite que `job-evidence`, que cabe en el tamaño máximo de las Server Actions (6 MB).
- **Sin tareas programadas en el piloto.** El aviso se calcula al abrir la pantalla comparando `expires_on` con la fecha de hoy en Lisboa. El email de aviso queda para M12 · Notificaciones.
- **Sin peso bruto por ahora.** Si más adelante se quiere sugerir qué documentos hacen falta, se añade `vehicles.gross_weight_kg`.

## Pantallas

- **Nuevo vehículo (P7-2):** los documentos se añaden solo desde la ficha, con el vehículo ya creado, porque el fichero necesita su id (decidido el 12/12/2026). "Documentos" deja de ser "Em breve" y avisa de que se juntan en la ficha después de guardar. Fotos y Manutenção siguen en "Em breve".
- **Ficha del vehículo:** sección "Documentos e prazos" con una fila por documento (tipo, caducidad, estado vigente, a caducar o caducado, enlace al fichero) y el botón para añadir.
- **Frota:** una alerta más en `fleet-alerts.tsx`, junto a la de coste por km que falta: "2 documentos caducam nos próximos 30 dias".
- No hay prototipo de la sección ni de la alerta. Hace falta diseñarlas o seguir el estilo de las secciones actuales de la ficha.

## Decisiones

| # | Qué | Decisión | Estado |
| --- | --- | --- | --- |
| D1 | Tipos fijos o nombre libre | Tipos fijos de `vehicle_document_type`, con `other` y nombre libre | Decidido el 12/12/2026 |
| D2 | Una fila por tipo o por renovación | Un documento vigente por tipo y vehículo (salvo `other`). Renovar sustituye fecha y fichero; lo anterior queda en `audit_log` | Decidido el 12/12/2026 |
| D3 | Prioridad | P1 para RF-70 y RF-71, P2 para RF-72 | Decidido el 12/12/2026 |
| D4 | Antelación del aviso | 30 días fijos para todos los tipos | Decidido el 12/12/2026 |
| D5 | Obligaciones legales | Confirmar con el IMT o con una empresa del piloto la tabla de obligaciones antes de usarla en textos de ayuda | Pendiente |

Consecuencia de D2: el fichero anterior se sustituye en el bucket y no se conserva. Si alguna vez hace falta el PDF de una IPO antigua, habrá que pasar a una fila por renovación.

## Fuentes

- [Decreto-Lei 257/2007, versión consolidada](https://diariodarepublica.pt/dr/legislacao-consolidada/decreto-lei/2007-222366917)
- [gov.pt · Licencia para transporte de mercancías](https://www.gov.pt/servicos/veiculo-de-transporte-de-mercadorias-licenca-para-o-exercicio-da-atividade)
- [IMT · Inspecciones de vehículos](https://www.imt-ip.pt/sites/IMTT/Portugues/Inspecoes/Paginas/Inspecoes.aspx)
- [IMT · Tipos de inspecciones](https://www.imt-ip.pt/veiculos/inspecao-de-veiculos/tipos-de-inspecoes/)
- [gov.pt · Llevar el coche a la inspección](https://www.gov.pt/servicos/levar-o-carro-a-inspecao)
- [Caetano · Inspección 2026 (secundaria)](https://caetano.pt/blog/inspecao-automovel/)
- [IMT · Tacógrafo digital](https://www.imt-ip.pt/?p=1664)
