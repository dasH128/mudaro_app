import "server-only";

import { createSupabaseServerClient } from "@mudaro/supabase/server";

import type { VehicleDocumentType } from "../domain/documents";

// Documentos y plazos del vehículo (RF-70). Lee y escribe con la sesión del administrador: la RLS y las funciones
// de la base vuelven a comprobar empresa y rol. Los ficheros van al bucket privado vehicle-documents, ruta
// <company_id>/<vehicle_id>/<archivo>, y se abren con enlaces firmados de 10 minutos (RNF-05).

const BUCKET = "vehicle-documents";
const SIGNED_URL_SECONDS = 600;

/** Enlaces firmados de los ficheros de los documentos de un vehículo, por id del documento. */
export async function getVehicleDocumentUrls(vehicleId: string): Promise<Record<string, string>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("vehicle_documents")
    .select("id, file_path")
    .eq("vehicle_id", vehicleId)
    .not("file_path", "is", null);
  if (error) throw new Error(`fleet: no se pudieron leer los ficheros de los documentos (${error.code})`);

  const rows = data.flatMap((row) => (row.file_path ? [{ id: row.id, path: row.file_path }] : []));
  if (rows.length === 0) return {};
  const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(
    rows.map((row) => row.path),
    SIGNED_URL_SECONDS,
  );
  const byPath = new Map((signed ?? []).flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : [])));
  return Object.fromEntries(rows.flatMap((row) => (byPath.has(row.path) ? [[row.id, byPath.get(row.path) as string]] : [])));
}

export type DocumentResult<T = void> =
  | { ok: true; value: T }
  | { ok: false; error: "notFound" | "duplicate" | "invalid" | "upload" | "failed" };

function errorOf(error: { code?: string } | null): DocumentResult<never> {
  switch (error?.code) {
    case "P0002":
      return { ok: false, error: "notFound" };
    case "23505":
      return { ok: false, error: "duplicate" };
    case "22023":
    case "23514":
      return { ok: false, error: "invalid" };
    default:
      console.error(`fleet: la base rechazó el documento (${error?.code ?? "sin código"})`);
      return { ok: false, error: "failed" };
  }
}

const EXTENSIONS: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

/** Sube el fichero de un documento con la sesión del administrador. Devuelve su ruta. */
export async function uploadVehicleDocumentFile(companyId: string, vehicleId: string, file: File): Promise<DocumentResult<string>> {
  const extension = EXTENSIONS[file.type];
  if (!extension) return { ok: false, error: "invalid" };
  const path = `${companyId}/${vehicleId}/${crypto.randomUUID()}.${extension}`;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) {
    console.error(`fleet: no se pudo subir el fichero del documento (${error.message})`);
    return { ok: false, error: "upload" };
  }
  return { ok: true, value: path };
}

/** Borra ficheros del bucket: el sustituido al renovar, el de un documento eliminado o uno subido si el guardado falló. */
export async function removeVehicleDocumentFiles(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) console.error(`fleet: no se pudieron borrar ficheros de documentos (${error.message})`);
}

export type SaveDocumentInput = {
  vehicleId: string;
  /** `null`: documento nuevo. */
  documentId: string | null;
  type: VehicleDocumentType;
  name: string | null;
  expiresOn: string | null;
  notes: string | null;
  /** Ruta de un fichero nuevo ya subido. */
  filePath: string | null;
  removeFile: boolean;
};

/** Crea o actualiza un documento con `save_vehicle_document`. Devuelve la ruta del fichero que deja de usarse. */
export async function saveVehicleDocument(input: SaveDocumentInput): Promise<DocumentResult<{ replacedFilePath: string | null }>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("save_vehicle_document", {
    p_vehicle_id: input.vehicleId,
    // Los opcionales aceptan null en la función; el generador de tipos los marca como no nulos.
    p_document_id: input.documentId as string,
    p_type: input.type,
    p_name: input.name as string,
    p_expires_on: input.expiresOn as string,
    p_notes: input.notes as string,
    p_file_path: input.filePath as string,
    p_remove_file: input.removeFile,
  });
  if (error) return errorOf(error);
  return { ok: true, value: { replacedFilePath: data?.[0]?.replaced_file_path ?? null } };
}

/** Elimina un documento con `delete_vehicle_document`. Devuelve la ruta de su fichero, si tenía. */
export async function deleteVehicleDocument(documentId: string): Promise<DocumentResult<string | null>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("delete_vehicle_document", { p_document_id: documentId });
  if (error) return errorOf(error);
  return { ok: true, value: data ?? null };
}
