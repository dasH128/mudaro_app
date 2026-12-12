// Entidades de la frota (RF-05). Importes en céntimos y fechas ISO (aaaa-mm-dd), nunca texto formateado.

import type { VehicleDocument, VehicleDocumentType } from "./documents";
import type { VehicleType } from "./new-vehicle";

export type VehicleKind = "truck" | "van";

/** Estado en directo de un vehículo activo. `until` y `returnedAt` son horas hh:mm de Lisboa. */
export type LiveStatus =
  | { kind: "busy"; until: string; orderId: string }
  | { kind: "free"; returnedAt?: string };

export const INACTIVE_REASONS = ["workshop", "other"] as const;
export type InactiveReason = (typeof INACTIVE_REASONS)[number];

export type VehicleJob = {
  orderId: string;
  client: string;
  /** Día del trabajo, aaaa-mm-dd. */
  date: string;
  /** Horas hh:mm. */
  start: string;
  end: string;
  from: string;
  to: string;
};

export type VehicleChange =
  | { kind: "added"; withoutCost: boolean }
  | { kind: "type-changed"; from: VehicleType; to: VehicleType }
  | { kind: "capacity-changed"; fromM3: number; toM3: number }
  /** `null`: sin carga máxima indicada. */
  | { kind: "max-load-changed"; fromKg: number | null; toKg: number | null }
  /** `fromCents` es `null` si el vehículo no tenía coste por km. */
  | { kind: "cost-changed"; fromCents: number | null; toCents: number }
  | { kind: "deactivated"; reason: InactiveReason }
  | { kind: "reactivated" }
  /** Documentos (RF-70). `name` solo en `other`. Fechas aaaa-mm-dd; `null`: sin caducidad. */
  | { kind: "document-added"; documentType: VehicleDocumentType; name: string | null; expiresOn: string | null }
  | {
      kind: "document-updated";
      documentType: VehicleDocumentType;
      name: string | null;
      fromExpiresOn: string | null;
      toExpiresOn: string | null;
      fileChanged: boolean;
    }
  | { kind: "document-deleted"; documentType: VehicleDocumentType; name: string | null };

/** Una entrada del histórico: qué cambió, cuándo (aaaa-mm-dd) y quién. `id` es único (sirve de clave en la lista). */
export type VehicleEvent = { id: string; at: string; by: string } & VehicleChange;

export type Vehicle = {
  id: string;
  name: string;
  /** Tipo de la lista cerrada; el texto ("Furgão pequeno") sale del diccionario del idioma de la URL. */
  type: VehicleType;
  kind: VehicleKind;
  plate: string;
  capacityM3: number;
  /** Opcional al dar de alta el vehículo. */
  maxLoadKg: number | null;
  /** Solo lo devuelve el repo con `includeCost` (RNF-03); si no, `null`. */
  costPerKmCents: number | null;
  /** Falta el coste por km. Se sabe aunque el importe esté oculto. */
  costMissing: boolean;
  active: boolean;
  /** Presente solo en vehículos inactivos. */
  inactive?: { reason: InactiveReason; since: string; by: string };
  live: LiveStatus;
  /** Último día en que salió, aaaa-mm-dd. `null` si todavía no ha salido (vehículo recién añadido). */
  lastUseOn: string | null;
  /** Trabajos marcados, por orden de fecha. */
  jobs: VehicleJob[];
  /** Horas ocupadas por día, empezando hoy (7 valores). */
  weekHours: number[];
  /** Presupuestos de los últimos 30 días en que el cálculo eligió el vehículo. */
  quotes30d: { total: number; accepted: number };
  /** Uso del mes en curso. */
  usage: { jobs: number; km: number; hours: number };
  /** Del más reciente al más antiguo. */
  history: VehicleEvent[];
  /** Documentos y plazos (RF-70). Solo los lee el administrador; para el resto, vacío. */
  documents: VehicleDocument[];
};

/** Datos que se editan desde el panel del vehículo (RF-05). La matrícula y el nombre no se editan. */
export type VehicleData = {
  type: VehicleType;
  capacityM3: number;
  maxLoadKg: number | null;
  costPerKmCents: number;
};

export type FleetMetrics = {
  /** Presupuestos del mes que necesitaron viaje extra por falta de capacidad. */
  extraTripQuotes: number;
};

export type FleetOverview = { vehicles: Vehicle[]; metrics: FleetMetrics };
