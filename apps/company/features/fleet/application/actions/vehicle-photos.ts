"use server";

import { revalidatePath } from "next/cache";

import { todayLisbon } from "@/app/lib/format";
import { ROUTES, localePath } from "@/app/lib/routes";
import { requireCompanySession } from "@/features/auth/application/require-session";
import {
  addVehiclePhotos,
  deleteVehiclePhoto,
  removeVehiclePhotoFiles,
  setVehicleMainPhoto,
  uploadVehiclePhotoFiles,
} from "../../infrastructure/vehicle-photos.repo";
import { parseAddPhotos, parseDeletePhoto, parseSetMainPhoto, type PhotoState } from "../schemas/vehicle-photos";

// RF-73 y RF-74: fotos del vehículo desde su página de edición. Cada acción comprueba sesión y rol en servidor (solo
// administradores); la RLS, las políticas del bucket y las funciones de la base lo vuelven a comprobar.

const failed = (error: Extract<PhotoState, { status: "error" }>["error"]): PhotoState => ({ status: "error", error });

function revalidate(lang: Parameters<typeof localePath>[0]) {
  // La foto principal sale en la lista, las tarjetas y el panel; la gestión vive en la página de edición.
  revalidatePath(localePath(lang, ROUTES.fleet.list));
  revalidatePath("/[lang]/fleet/[id]/edit", "page");
}

/** Añade una o varias fotos con la misma fecha y nota. Con `main`, la primera pasa a ser la principal. */
export async function addVehiclePhotosAction(_previous: PhotoState, formData: FormData): Promise<PhotoState> {
  const session = await requireCompanySession(formData.get("lang"));
  if (session.role !== "administrator") return failed("failed");
  const parsed = parseAddPhotos(formData, todayLisbon());
  if (!parsed.ok) return failed(parsed.error);
  const input = parsed.value;

  const upload = await uploadVehiclePhotoFiles(session.companyId, input.vehicleId, input.files);
  if (!upload.ok) return failed(upload.error === "invalid" ? "fileType" : "upload");

  const saved = await addVehiclePhotos({
    vehicleId: input.vehicleId,
    filePaths: upload.value,
    takenOn: input.takenOn,
    note: input.note,
    main: input.main,
  });
  if (!saved.ok) {
    // Los ficheros subidos no han quedado ligados a ninguna foto.
    await removeVehiclePhotoFiles(upload.value);
    return failed(saved.error === "notFound" ? "notFound" : "failed");
  }

  revalidate(input.lang);
  return { status: "saved", at: Date.now() };
}

/** Elige la foto principal o la quita (`photoId` vacío). */
export async function setVehicleMainPhotoAction(_previous: PhotoState, formData: FormData): Promise<PhotoState> {
  const session = await requireCompanySession(formData.get("lang"));
  if (session.role !== "administrator") return failed("failed");
  const parsed = parseSetMainPhoto(formData);
  if (!parsed.success) return failed("failed");

  const saved = await setVehicleMainPhoto(parsed.data.vehicleId, parsed.data.photoId === "" ? null : parsed.data.photoId);
  if (!saved.ok) return failed(saved.error === "notFound" ? "notFound" : "failed");

  revalidate(parsed.data.lang);
  return { status: "saved", at: Date.now() };
}

/** Elimina una foto y su fichero. Si era la principal, el vehículo vuelve al icono. */
export async function deleteVehiclePhotoAction(_previous: PhotoState, formData: FormData): Promise<PhotoState> {
  const session = await requireCompanySession(formData.get("lang"));
  if (session.role !== "administrator") return failed("failed");
  const parsed = parseDeletePhoto(formData);
  if (!parsed.success) return failed("failed");

  const deleted = await deleteVehiclePhoto(parsed.data.photoId);
  if (!deleted.ok) return failed(deleted.error === "notFound" ? "notFound" : "failed");
  await removeVehiclePhotoFiles([deleted.value]);

  revalidate(parsed.data.lang);
  return { status: "saved", at: Date.now() };
}
