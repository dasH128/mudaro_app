import { z } from "zod";

import { LOCALES } from "@/app/i18n/config";
import { LIMITS, VEHICLE_TYPES } from "../../domain/new-vehicle";
import { INACTIVE_REASONS, type InactiveReason, type VehicleEdit } from "../../domain/types";
import { capacityField, costField, maxLoadField, type ErrorCode } from "./new-vehicle";

// RF-05: editar un vehículo desde su página de edición (docs/plan-vehicle-edit-page.md) y activarlo o desactivarlo
// desde su panel. Los errores son códigos: la página los traduce con el diccionario del idioma de la URL.

export type EditField = "name" | "type" | "capacity" | "maxLoad" | "cost" | "reason";
export type EditFieldErrors = Partial<Record<EditField, ErrorCode>>;

/** Lo que el servidor puede contestar además de los errores de cada campo. */
export type FormError = "notFound" | "failed";

export type VehicleEditState =
  | { status: "idle" }
  | { status: "saved"; at: number }
  | { status: "error"; fieldErrors: EditFieldErrors; formError?: FormError };

export type VehicleActiveState = { status: "idle" } | { status: "error"; formError: FormError };

const editSchema = z
  .object({
    lang: z.enum(LOCALES),
    vehicleId: z.uuid(),
    name: z.string().trim().max(LIMITS.nameMax, "tooLong"),
    type: z.enum(VEHICLE_TYPES, "invalid"),
    capacity: capacityField,
    maxLoad: maxLoadField,
    cost: costField,
    active: z.enum(["true", "false"], "invalid"),
    reason: z.string(),
  })
  // Desactivar exige motivo (taller u otro), como el interruptor del panel
  .refine((value) => value.active === "true" || INACTIVE_REASONS.some((r) => r === value.reason), { path: ["reason"], message: "invalid" });

const field = (formData: FormData, name: string) => {
  const raw = formData.get(name);
  return typeof raw === "string" ? raw : "";
};

export function parseVehicleEdit(
  formData: FormData,
):
  | { ok: true; lang: (typeof LOCALES)[number]; vehicleId: string; data: VehicleEdit }
  | { ok: false; fieldErrors: EditFieldErrors; formError?: FormError } {
  const result = editSchema.safeParse({
    lang: field(formData, "lang"),
    vehicleId: field(formData, "vehicleId"),
    name: field(formData, "name"),
    type: field(formData, "type"),
    capacity: field(formData, "capacity"),
    maxLoad: field(formData, "maxLoad"),
    cost: field(formData, "cost"),
    active: field(formData, "active"),
    reason: field(formData, "reason"),
  });
  if (!result.success) {
    const fieldErrors: EditFieldErrors = {};
    let formError: FormError | undefined;
    for (const issue of result.error.issues) {
      const name = issue.path[0];
      if (name === "lang" || name === "vehicleId") formError = "notFound";
      else if (name === "active") formError = "failed";
      else if (typeof name === "string") fieldErrors[name as EditField] ??= issue.message as ErrorCode;
    }
    return { ok: false, fieldErrors, formError };
  }
  const { lang, vehicleId, name, type, capacity, maxLoad, cost, active, reason } = result.data;
  const isActive = active === "true";
  return {
    ok: true,
    lang,
    vehicleId,
    data: {
      name: name === "" ? null : name,
      type,
      capacityM3: capacity,
      maxLoadKg: maxLoad,
      costPerKmCents: cost,
      active: isActive,
      reason: isActive ? null : (reason as InactiveReason),
    },
  };
}

const activeSchema = z.discriminatedUnion("active", [
  z.object({ lang: z.enum(LOCALES), vehicleId: z.uuid(), active: z.literal("true") }),
  z.object({ lang: z.enum(LOCALES), vehicleId: z.uuid(), active: z.literal("false"), reason: z.enum(INACTIVE_REASONS) }),
]);

export function parseVehicleActive(
  formData: FormData,
): { ok: true; lang: (typeof LOCALES)[number]; vehicleId: string; active: boolean; reason: InactiveReason | null } | { ok: false } {
  const result = activeSchema.safeParse({
    lang: field(formData, "lang"),
    vehicleId: field(formData, "vehicleId"),
    active: field(formData, "active"),
    reason: field(formData, "reason"),
  });
  if (!result.success) return { ok: false };
  const value = result.data;
  return value.active === "true"
    ? { ok: true, lang: value.lang, vehicleId: value.vehicleId, active: true, reason: null }
    : { ok: true, lang: value.lang, vehicleId: value.vehicleId, active: false, reason: value.reason };
}
