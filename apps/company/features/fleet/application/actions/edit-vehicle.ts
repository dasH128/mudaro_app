"use server";

import { revalidatePath } from "next/cache";

import { ROUTES, localePath } from "@/app/lib/routes";
import { requireCompanySession } from "@/features/auth/application/require-session";
import { setVehicleActive, updateVehicle } from "../../infrastructure/fleet.repo";
import {
  parseVehicleActive,
  parseVehicleEdit,
  type VehicleActiveState,
  type VehicleEditState,
} from "../schemas/vehicle-data";

// RF-05: editar un vehículo desde su página de edición y desactivarlo o reactivarlo desde su panel. Cada acción
// comprueba sesión y rol en servidor (solo administradores, RNF-03); las funciones de la base de datos lo vuelven a comprobar.

/** "Guardar alterações": nombre, tipo, capacidad, carga, coste y disponibilidad, todo o nada (update_vehicle). */
export async function saveVehicleAction(_previous: VehicleEditState, formData: FormData): Promise<VehicleEditState> {
  await requireCompanySession(formData.get("lang"));
  const parsed = parseVehicleEdit(formData);
  if (!parsed.ok) return { status: "error", fieldErrors: parsed.fieldErrors, formError: parsed.formError };

  const saved = await updateVehicle(parsed.vehicleId, parsed.data);
  if (!saved.ok) return { status: "error", fieldErrors: {}, formError: saved.error };

  revalidatePath(localePath(parsed.lang, ROUTES.fleet.list));
  revalidatePath(localePath(parsed.lang, ROUTES.fleet.edit(parsed.vehicleId)));
  return { status: "saved", at: Date.now() };
}

/** Activa o desactiva el vehículo. Desactivar exige motivo (taller u otro). */
export async function setVehicleActiveAction(_previous: VehicleActiveState, formData: FormData): Promise<VehicleActiveState> {
  await requireCompanySession(formData.get("lang"));
  const parsed = parseVehicleActive(formData);
  if (!parsed.ok) return { status: "error", formError: "failed" };

  const saved = await setVehicleActive(parsed.vehicleId, parsed.active, parsed.reason);
  if (!saved.ok) return { status: "error", formError: saved.error };

  revalidatePath(localePath(parsed.lang, ROUTES.fleet.list));
  return { status: "idle" };
}
