"use server";

import { revalidatePath } from "next/cache";

import { ROUTES, localePath } from "@/app/lib/routes";
import { requireCompanySession } from "@/features/auth/application/require-session";
import {
  deleteVehicleDocument,
  removeVehicleDocumentFiles,
  saveVehicleDocument,
  uploadVehicleDocumentFile,
} from "../../infrastructure/vehicle-documents.repo";
import { parseDeleteDocument, parseDocument, type DocumentState } from "../schemas/vehicle-document";

// RF-70: documentos del vehículo desde su ficha. Cada acción comprueba sesión y rol en servidor (solo
// administradores); la RLS, las políticas del bucket y las funciones de la base lo vuelven a comprobar.

const failed = (error: Extract<DocumentState, { status: "error" }>["error"]): DocumentState => ({ status: "error", error });

/** Alta, edición o renovación de un documento, con el fichero opcional. */
export async function saveVehicleDocumentAction(_previous: DocumentState, formData: FormData): Promise<DocumentState> {
  const session = await requireCompanySession(formData.get("lang"));
  if (session.role !== "administrator") return failed("failed");
  const parsed = parseDocument(formData);
  if (!parsed.ok) return failed(parsed.error);
  const input = parsed.value;

  let filePath: string | null = null;
  if (input.file) {
    const upload = await uploadVehicleDocumentFile(session.companyId, input.vehicleId, input.file);
    if (!upload.ok) return failed(upload.error === "invalid" ? "fileType" : "upload");
    filePath = upload.value;
  }

  const saved = await saveVehicleDocument({
    vehicleId: input.vehicleId,
    documentId: input.documentId,
    type: input.type,
    name: input.name,
    expiresOn: input.expiresOn,
    notes: input.notes,
    filePath,
    removeFile: input.removeFile,
  });
  if (!saved.ok) {
    // El fichero subido no ha quedado ligado a ningún documento.
    if (filePath) await removeVehicleDocumentFiles([filePath]);
    return failed(saved.error === "invalid" ? "failed" : saved.error);
  }
  if (saved.value.replacedFilePath) await removeVehicleDocumentFiles([saved.value.replacedFilePath]);

  revalidatePath(localePath(input.lang, ROUTES.fleet.list));
  // La gestión vive en la página de edición; el borrado no trae el vehículo, así que se revalidan todas
  revalidatePath("/[lang]/fleet/[id]/edit", "page");
  return { status: "saved", at: Date.now() };
}

/** Elimina un documento y su fichero. */
export async function deleteVehicleDocumentAction(_previous: DocumentState, formData: FormData): Promise<DocumentState> {
  const session = await requireCompanySession(formData.get("lang"));
  if (session.role !== "administrator") return failed("failed");
  const parsed = parseDeleteDocument(formData);
  if (!parsed.success) return failed("failed");

  const deleted = await deleteVehicleDocument(parsed.data.documentId);
  if (!deleted.ok) return failed(deleted.error === "notFound" ? "notFound" : "failed");
  if (deleted.value) await removeVehicleDocumentFiles([deleted.value]);

  revalidatePath(localePath(parsed.data.lang, ROUTES.fleet.list));
  // La gestión vive en la página de edición; el borrado no trae el vehículo, así que se revalidan todas
  revalidatePath("/[lang]/fleet/[id]/edit", "page");
  return { status: "saved", at: Date.now() };
}
