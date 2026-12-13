// Documentos y plazos del vehículo (RF-70, RF-71). Lógica pura, sin React ni Next.
// Plan: docs/plan-vehicle-documents.md.

/** Orden en que se muestran. `other` lleva nombre libre y puede repetirse; el resto, uno por vehículo (D1, D2). */
export const VEHICLE_DOCUMENT_TYPES = ["inspection", "insurance", "tachograph", "transport_license", "service", "other"] as const;
export type VehicleDocumentType = (typeof VEHICLE_DOCUMENT_TYPES)[number];

export const isVehicleDocumentType = (value: string): value is VehicleDocumentType =>
  VEHICLE_DOCUMENT_TYPES.some((type) => type === value);

// Las mismas cuentas de fechas que fleet.ts, aquí para no importar fleet.ts (que importa este módulo).
const DAY_MS = 86_400_000;
const toTime = (day: string) => Date.parse(`${day}T12:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((toTime(to) - toTime(from)) / DAY_MS);
const addDays = (day: string, days: number) => new Date(toTime(day) + days * DAY_MS).toISOString().slice(0, 10);

/** Antelación del aviso de caducidad, igual para todos los tipos (D4). */
export const EXPIRY_WARNING_DAYS = 30;

export type VehicleDocument = {
  id: string;
  type: VehicleDocumentType;
  /** Solo en `other`. */
  name: string | null;
  /** aaaa-mm-dd. `null`: sin caducidad. */
  expiresOn: string | null;
  notes: string | null;
  hasFile: boolean;
};

export type ExpiryState =
  | { kind: "none" }
  | { kind: "valid" }
  | { kind: "expiring"; days: number }
  | { kind: "expired"; days: number };

/** Caducado si la fecha ya pasó; a caducar si termina en los próximos 30 días (hoy incluido). */
export function expiryState(expiresOn: string | null, today: string): ExpiryState {
  if (expiresOn === null) return { kind: "none" };
  if (expiresOn < today) return { kind: "expired", days: daysBetween(expiresOn, today) };
  if (expiresOn <= addDays(today, EXPIRY_WARNING_DAYS)) return { kind: "expiring", days: daysBetween(today, expiresOn) };
  return { kind: "valid" };
}

export const needsAttention = (document: VehicleDocument, today: string): boolean => {
  const state = expiryState(document.expiresOn, today).kind;
  return state === "expired" || state === "expiring";
};

/** Por tipo, en el orden de la lista, y los `other` por nombre. */
export function sortDocuments(documents: readonly VehicleDocument[]): VehicleDocument[] {
  const rank = (type: VehicleDocumentType) => VEHICLE_DOCUMENT_TYPES.indexOf(type);
  return [...documents].sort((a, b) => rank(a.type) - rank(b.type) || (a.name ?? "").localeCompare(b.name ?? "", "pt"));
}

/** Tipos que todavía se pueden añadir a un vehículo: los que no tiene, y siempre `other`. */
export function availableTypes(documents: readonly VehicleDocument[]): VehicleDocumentType[] {
  return VEHICLE_DOCUMENT_TYPES.filter((type) => type === "other" || !documents.some((doc) => doc.type === type));
}
