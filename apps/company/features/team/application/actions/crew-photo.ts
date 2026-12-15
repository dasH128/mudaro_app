"use server";

import { revalidatePath } from "next/cache";

import { ROUTES, localePath } from "@/app/lib/routes";
import { requireCompanySession } from "@/features/auth/application/require-session";
import { removeCrewPhotoFiles, setCrewMemberPhoto, uploadCrewPhotoFile } from "../../infrastructure/team.repo";
import { parseRemovePhoto, parseSetPhoto, type CrewPhotoError, type CrewPhotoState } from "../schemas/crew-photo";

// RF-76: foto de la persona del equipo, desde su página de edición. Cada acción comprueba sesión y rol en servidor (solo
// administradores); la RLS, las políticas del bucket y `set_crew_member_photo` lo vuelven a comprobar.

const failed = (error: CrewPhotoError): CrewPhotoState => ({ status: "error", error });

function revalidate(lang: Parameters<typeof localePath>[0], crewId: string) {
  // La foto sale en la lista, las tarjetas y el panel; la gestión vive en la página de edición.
  revalidatePath(localePath(lang, ROUTES.team.list));
  revalidatePath(localePath(lang, ROUTES.team.edit(crewId)));
}

/** Pone o cambia la foto. El fichero anterior se borra del bucket cuando la base confirma el cambio. */
export async function setCrewPhotoAction(_previous: CrewPhotoState, formData: FormData): Promise<CrewPhotoState> {
  const session = await requireCompanySession(formData.get("lang"));
  if (session.role !== "administrator") return failed("failed");
  const parsed = parseSetPhoto(formData);
  if (!parsed.ok) return failed(parsed.error);
  const { lang, crewId, file } = parsed.value;

  const upload = await uploadCrewPhotoFile(session.companyId, crewId, file);
  if (!upload.ok) return failed(upload.error === "invalid" ? "fileType" : "upload");

  const saved = await setCrewMemberPhoto(crewId, upload.value);
  if (!saved.ok) {
    // El fichero subido no ha quedado ligado a ninguna persona.
    await removeCrewPhotoFiles([upload.value]);
    return failed(saved.error === "notFound" ? "notFound" : "failed");
  }
  if (saved.value) await removeCrewPhotoFiles([saved.value]);

  revalidate(lang, crewId);
  return { status: "saved", at: Date.now() };
}

/** Quita la foto: la persona vuelve a las iniciales y se borra el fichero. */
export async function removeCrewPhotoAction(_previous: CrewPhotoState, formData: FormData): Promise<CrewPhotoState> {
  const session = await requireCompanySession(formData.get("lang"));
  if (session.role !== "administrator") return failed("failed");
  const parsed = parseRemovePhoto(formData);
  if (!parsed.success) return failed("failed");

  const saved = await setCrewMemberPhoto(parsed.data.crewId, null);
  if (!saved.ok) return failed(saved.error === "notFound" ? "notFound" : "failed");
  if (saved.value) await removeCrewPhotoFiles([saved.value]);

  revalidate(parsed.data.lang, parsed.data.crewId);
  return { status: "saved", at: Date.now() };
}
