"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ROUTES, localePath } from "@/app/lib/routes";
import { requireCompanySession } from "@/features/auth/application/require-session";
import { createCrewMember, inviteCrewMember, setCrewMemberActive, updateCrewMember } from "../../infrastructure/team.repo";
import {
  inviteErrorOf,
  parseCrew,
  parseCrewActive,
  parseInvite,
  readCrewId,
  type CrewActiveState,
  type CrewFormState,
  type InviteState,
} from "../schemas/crew";

// Personas del equipo (paso 6.0b). Cada acción comprueba sesión y rol en servidor (solo administradores),
// valida con zod y llama al repo; las funciones de la base de datos vuelven a comprobar el rol.

/** "Adicionar pessoa": da de alta la persona y vuelve a Equipa con su panel abierto. */
export async function createCrewAction(_previous: CrewFormState, formData: FormData): Promise<CrewFormState> {
  await requireCompanySession(formData.get("lang"));
  const parsed = parseCrew(formData);
  if (!parsed.ok) return { status: "error", fieldErrors: parsed.fieldErrors };

  const created = await createCrewMember(parsed.data);
  if (!created.ok) return { status: "error", fieldErrors: {}, formError: created.error };

  redirect(`${localePath(parsed.lang, ROUTES.team.list)}?person=${encodeURIComponent(created.id)}`);
}

/** Guarda nombre, teléfono y función desde la página de edición ("Guardar alterações"). */
export async function updateCrewAction(_previous: CrewFormState, formData: FormData): Promise<CrewFormState> {
  await requireCompanySession(formData.get("lang"));
  const crewId = readCrewId(formData);
  if (!crewId) return { status: "error", fieldErrors: {}, formError: "notFound" };
  const parsed = parseCrew(formData);
  if (!parsed.ok) return { status: "error", fieldErrors: parsed.fieldErrors };

  const saved = await updateCrewMember(crewId, parsed.data);
  if (!saved.ok) return { status: "error", fieldErrors: {}, formError: saved.error };

  revalidatePath(localePath(parsed.lang, ROUTES.team.list));
  revalidatePath(localePath(parsed.lang, ROUTES.team.edit(crewId)));
  return { status: "saved", at: Date.now() };
}

/** Activa o desactiva la persona. Desactivar exige motivo. */
export async function setCrewActiveAction(_previous: CrewActiveState, formData: FormData): Promise<CrewActiveState> {
  await requireCompanySession(formData.get("lang"));
  const parsed = parseCrewActive(formData);
  if (!parsed.ok) return { status: "error", formError: "failed" };

  const saved = await setCrewMemberActive(parsed.crewId, parsed.active, parsed.reason);
  if (!saved.ok) return { status: "error", formError: saved.error };

  revalidatePath(localePath(parsed.lang, ROUTES.team.list));
  revalidatePath(localePath(parsed.lang, ROUTES.team.edit(parsed.crewId)));
  return { status: "idle" };
}

/**
 * Invita a la persona a la app del operario (RF-03): por email o generando un enlace para copiar. La Edge Function
 * `invite-crew-member` valida otra vez sesión y rol, y la base de datos las reglas (persona activa y sin cuenta, email libre).
 */
export async function inviteCrewAction(_previous: InviteState, formData: FormData): Promise<InviteState> {
  await requireCompanySession(formData.get("lang"));
  const parsed = parseInvite(formData);
  if (!parsed.ok) return { status: "error", code: parsed.code };

  const invited = await inviteCrewMember(parsed.crewId, parsed.email, parsed.mode);
  if (!invited.ok) {
    const code = inviteErrorOf(invited.code);
    if (code === "failed") console.error(`team: no se pudo invitar a la persona (${invited.code})`);
    return { status: "error", code };
  }

  // La ficha pasa a "convite pendente" y el histórico recoge el envío
  revalidatePath(localePath(parsed.lang, ROUTES.team.list));
  if (parsed.mode === "link") return invited.link ? { status: "link", link: invited.link } : { status: "error", code: "failed" };
  return { status: "sent", email: parsed.email };
}
