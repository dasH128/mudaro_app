import "server-only";

import { createSupabaseServerClient } from "@mudaro/supabase/server";

import { isVehicleDocumentType, type VehicleDocument } from "../domain/documents";
import { isVehicleType, kindOf, type NewVehicle, type VehicleType } from "../domain/new-vehicle";
import {
  INACTIVE_REASONS,
  type FleetOverview,
  type InactiveReason,
  type Vehicle,
  type VehicleChange,
  type VehicleEdit,
  type VehicleEvent,
  type VehiclePhoto,
} from "../domain/types";
import { signVehiclePhotoPaths } from "./vehicle-photos.repo";

// Única puerta de entrada a los datos de la frota: las páginas importan de aquí.
// RLS por company_id (RNF-01); el coste por km vive en vehicle_costs, que solo lee el administrador (RNF-03).

type Options = {
  /**
   * Solo el administrador ve el coste por km (RNF-03) y los documentos del vehículo (RF-70). Con `false` no se
   * consultan, y la RLS tampoco se los devolvería.
   */
  includeCost: boolean;
  /**
   * Vehículo abierto o en edición: además de las fotos principales, se firman todas las suyas (RF-74). Las de los
   * demás vehículos no, para no firmar fotos que no se van a ver.
   */
  signPhotosOf?: string;
};

type CreateInput = NewVehicle;

export type CreateVehicleResult = { ok: true; vehicleId: string } | { ok: false; error: "plateTaken" };

// Un solo literal: el cliente de Supabase deduce el tipo de las filas del texto del select.
const VEHICLE_COLUMNS = "id, type, plate, name, capacity_m3, max_load_kg, active, inactive_reason, inactive_since, main_photo_id, inactive_user:company_users!vehicles_inactive_by_fkey(name)";

/** aaaa-mm-dd de Lisboa a partir de un instante. */
function lisbonDay(instant: string): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Lisbon" }).format(new Date(instant));
}

type AuditData = {
  by?: string;
  withoutCost?: boolean;
  from?: unknown;
  to?: unknown;
  fromKg?: number | null;
  toKg?: number | null;
  fromCents?: number | null;
  toCents?: number | null;
  reason?: unknown;
  documentType?: unknown;
  name?: string | null;
  expiresOn?: string | null;
  fromExpiresOn?: string | null;
  toExpiresOn?: string | null;
  fileChanged?: boolean;
  count?: number;
  main?: boolean;
  removed?: boolean;
  wasMain?: boolean;
};

const asNumber = (value: unknown): number | null => (value === null || value === undefined || value === "" ? null : Number(value));

/** Convierte un evento de audit_log en un cambio del histórico. Sin permiso de coste, sus cambios no salen (RNF-03). */
function changeOf(action: string, data: AuditData, includeCost: boolean): VehicleChange | null {
  switch (action) {
    case "vehicle_created":
      return { kind: "added", withoutCost: data.withoutCost === true };
    case "vehicle_renamed":
      return { kind: "renamed", from: typeof data.from === "string" ? data.from : null, to: typeof data.to === "string" ? data.to : null };
    case "vehicle_type_changed":
      return isVehicleType(String(data.from)) && isVehicleType(String(data.to))
        ? { kind: "type-changed", from: data.from as VehicleType, to: data.to as VehicleType }
        : null;
    case "vehicle_capacity_changed":
      return { kind: "capacity-changed", fromM3: asNumber(data.from) ?? 0, toM3: asNumber(data.to) ?? 0 };
    case "vehicle_max_load_changed":
      return { kind: "max-load-changed", fromKg: asNumber(data.fromKg), toKg: asNumber(data.toKg) };
    case "vehicle_cost_changed":
      return includeCost ? { kind: "cost-changed", fromCents: asNumber(data.fromCents), toCents: asNumber(data.toCents) ?? 0 } : null;
    case "vehicle_deactivated":
      return INACTIVE_REASONS.some((r) => r === data.reason) ? { kind: "deactivated", reason: data.reason as InactiveReason } : null;
    case "vehicle_reactivated":
      return { kind: "reactivated" };
    // Documentos (RF-70): como el coste, solo los ve el administrador.
    case "vehicle_document_added":
    case "vehicle_document_updated":
    case "vehicle_document_deleted": {
      const documentType = String(data.documentType);
      if (!includeCost || !isVehicleDocumentType(documentType)) return null;
      const name = data.name ?? null;
      if (action === "vehicle_document_added") return { kind: "document-added", documentType, name, expiresOn: data.expiresOn ?? null };
      if (action === "vehicle_document_deleted") return { kind: "document-deleted", documentType, name };
      return {
        kind: "document-updated",
        documentType,
        name,
        fromExpiresOn: data.fromExpiresOn ?? null,
        toExpiresOn: data.toExpiresOn ?? null,
        fileChanged: data.fileChanged === true,
      };
    }
    // Fotos (RF-73, RF-74): solo las ve el administrador, como los documentos.
    case "vehicle_photos_added":
      return includeCost ? { kind: "photos-added", count: asNumber(data.count) ?? 1, main: data.main === true } : null;
    case "vehicle_main_photo_changed":
      return includeCost ? { kind: "main-photo-changed", removed: data.removed === true } : null;
    case "vehicle_photo_deleted":
      return includeCost ? { kind: "photo-deleted", wasMain: data.wasMain === true } : null;
    default:
      return null;
  }
}

/** Vehículos de la empresa de la sesión y los indicadores del mes. */
export async function getFleetOverview({ includeCost, signPhotosOf }: Options): Promise<FleetOverview> {
  const supabase = await createSupabaseServerClient();

  const [vehiclesResult, costsResult, auditResult, documentsResult, photosResult] = await Promise.all([
    supabase.from("vehicles").select(VEHICLE_COLUMNS).order("created_at", { ascending: true }),
    // Con includeCost a false la consulta ni se hace: el importe no sale de esta capa.
    includeCost ? supabase.from("vehicle_costs").select("vehicle_id, cost_per_km_cents") : Promise.resolve(null),
    supabase
      .from("audit_log")
      .select("id, entity_id, action, occurred_at, data")
      .eq("entity", "vehicle")
      .order("occurred_at", { ascending: false }),
    includeCost
      ? supabase.from("vehicle_documents").select("id, vehicle_id, type, name, expires_on, notes, file_path")
      : Promise.resolve(null),
    // Fotos del vehículo: la RLS solo se las devuelve al administrador.
    includeCost
      ? supabase
          .from("vehicle_photos")
          .select("id, vehicle_id, file_path, taken_on, note")
          .order("taken_on", { ascending: false })
          .order("created_at", { ascending: false })
      : Promise.resolve(null),
  ]);

  if (vehiclesResult.error) throw new Error(`fleet: no se pudieron leer los vehículos (${vehiclesResult.error.code})`);
  if (documentsResult?.error) throw new Error(`fleet: no se pudieron leer los documentos (${documentsResult.error.code})`);
  if (photosResult?.error) throw new Error(`fleet: no se pudieron leer las fotos (${photosResult.error.code})`);

  const costs = new Map((costsResult?.data ?? []).map((row) => [row.vehicle_id, row.cost_per_km_cents]));

  // Documentos por vehículo. La ruta del fichero no sale de esta capa: solo si existe.
  const documents = new Map<string, VehicleDocument[]>();
  for (const row of documentsResult?.data ?? []) {
    const document: VehicleDocument = {
      id: row.id,
      type: row.type,
      name: row.name,
      expiresOn: row.expires_on,
      notes: row.notes,
      hasFile: row.file_path !== null,
    };
    documents.set(row.vehicle_id, [...(documents.get(row.vehicle_id) ?? []), document]);
  }

  // Fotos: se firman las principales y, si se pide, todas las de un vehículo. Las rutas no salen de esta capa.
  const photoRows = photosResult?.data ?? [];
  const mainIds = new Set(vehiclesResult.data.flatMap((row) => (row.main_photo_id ? [row.main_photo_id] : [])));
  const toSign = photoRows.filter((row) => mainIds.has(row.id) || row.vehicle_id === signPhotosOf);
  const signed = await signVehiclePhotoPaths(toSign.map((row) => row.file_path));
  const photos = new Map<string, VehiclePhoto[]>();
  for (const row of photoRows) {
    const photo: VehiclePhoto = { id: row.id, takenOn: row.taken_on, note: row.note, url: signed.get(row.file_path) ?? null };
    photos.set(row.vehicle_id, [...(photos.get(row.vehicle_id) ?? []), photo]);
  }

  // Histórico por vehículo, del más reciente al más antiguo. Las acciones que no conoce este módulo se ignoran.
  const history = new Map<string, VehicleEvent[]>();
  for (const row of auditResult.data ?? []) {
    const change = changeOf(row.action, (row.data ?? {}) as AuditData, includeCost);
    if (!change) continue;
    const event = { ...change, id: String(row.id), at: lisbonDay(row.occurred_at), by: (row.data as AuditData | null)?.by ?? "" } as VehicleEvent;
    history.set(row.entity_id, [...(history.get(row.entity_id) ?? []), event]);
  }

  const vehicles: Vehicle[] = vehiclesResult.data.map((row) => {
    const cost = costs.get(row.id) ?? null;
    return {
      id: row.id,
      name: row.name ?? row.plate,
      hasName: row.name !== null,
      type: row.type,
      kind: kindOf(row.type),
      plate: row.plate,
      capacityM3: Number(row.capacity_m3),
      maxLoadKg: row.max_load_kg,
      costPerKmCents: cost,
      // Sin permiso de coste no se sabe si falta: solo el administrador entra en el panel.
      costMissing: includeCost && cost === null,
      active: row.active,
      inactive:
        !row.active && row.inactive_reason && row.inactive_since
          ? { reason: row.inactive_reason, since: row.inactive_since, by: row.inactive_user?.name ?? "" }
          : undefined,
      // TODO(agenda): estado en directo, trabajos, uso y presupuestos dependen de los pasos 5 y 6 del modelo.
      live: { kind: "free" },
      lastUseOn: null,
      jobs: [],
      weekHours: [0, 0, 0, 0, 0, 0, 0],
      quotes30d: { total: 0, accepted: 0 },
      usage: { jobs: 0, km: 0, hours: 0 },
      history: history.get(row.id) ?? [],
      documents: documents.get(row.id) ?? [],
      mainPhotoId: row.main_photo_id,
      mainPhotoUrl: photos.get(row.id)?.find((photo) => photo.id === row.main_photo_id)?.url ?? null,
      photos: photos.get(row.id) ?? [],
    };
  });

  // TODO(presupuestos): sin presupuestos todavía no hay viajes extra que contar.
  return { vehicles, metrics: { extraTripQuotes: 0 } };
}

/** Da de alta un vehículo con la función `create_vehicle` (valida sesión y rol en la base de datos). */
export async function createVehicle(input: CreateInput): Promise<CreateVehicleResult> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_vehicle", {
    p_type: input.type,
    p_plate: input.plate,
    p_name: input.name ?? "",
    p_capacity_m3: input.capacityM3,
    // La carga máxima es opcional y la función acepta null, pero el generador de tipos marca todos los argumentos como no nulos.
    p_max_load_kg: input.maxLoadKg as number,
    p_cost_per_km_cents: input.costPerKmCents,
    p_active: input.active,
  });

  // 23505: unique_violation de (company_id, plate)
  if (error?.code === "23505") return { ok: false, error: "plateTaken" };
  if (error || !data) throw new Error(`fleet: no se pudo crear el vehículo (${error?.code ?? "sin id"})`);
  return { ok: true, vehicleId: data };
}

export type EditVehicleResult = { ok: true } | { ok: false; error: "notFound" | "failed" };

/** Traduce el error de una función de edición: P0002 es un vehículo que no existe o es de otra empresa. */
function editResult(error: { code?: string } | null): EditVehicleResult {
  if (!error) return { ok: true };
  if (error.code === "P0002") return { ok: false, error: "notFound" };
  // 23514: un valor fuera de los límites de la tabla. zod ya los comprueba, así que llegar aquí es un fallo.
  console.error(`fleet: no se pudo editar el vehículo (${error.code ?? "sin código"})`);
  return { ok: false, error: "failed" };
}

/**
 * Guarda nombre, tipo, capacidad, carga, coste y disponibilidad con `update_vehicle`, en una sola transacción
 * (valida sesión y rol en la base de datos y deja un evento por dato cambiado).
 */
export async function updateVehicle(vehicleId: string, data: VehicleEdit): Promise<EditVehicleResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_vehicle", {
    p_vehicle_id: vehicleId,
    // El generador de tipos marca todos los argumentos como no nulos; la función acepta null en estos tres.
    p_name: data.name as string,
    p_type: data.type,
    p_capacity_m3: data.capacityM3,
    p_max_load_kg: data.maxLoadKg as number,
    p_cost_per_km_cents: data.costPerKmCents,
    p_active: data.active,
    p_reason: data.reason as InactiveReason,
  });
  return editResult(error);
}

/** Activa o desactiva el vehículo con `set_vehicle_active`. Desactivar exige motivo. */
export async function setVehicleActive(vehicleId: string, active: boolean, reason: InactiveReason | null): Promise<EditVehicleResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_vehicle_active", {
    p_vehicle_id: vehicleId,
    p_active: active,
    // Al activar no hay motivo; el generador de tipos marca el argumento como no nulo.
    p_reason: reason as InactiveReason,
  });
  return editResult(error);
}
