import "server-only";

import { createSupabaseServerClient } from "@mudaro/supabase/server";

// Fotos del vehículo (RF-73 foto principal, RF-74 fotos del estado). Lee y escribe con la sesión del administrador: la
// RLS, las políticas del bucket y las funciones de la base vuelven a comprobar empresa y rol. Los ficheros van al
// bucket privado vehicle-photos, ruta <company_id>/<vehicle_id>/<archivo>, y se ven con enlaces firmados de 10 minutos
// (RNF-05).

const BUCKET = "vehicle-photos";
const SIGNED_URL_SECONDS = 600;

/** Enlaces firmados por ruta del fichero, en una sola llamada. Las rutas que no se pudieron firmar no salen. */
export async function signVehiclePhotoPaths(paths: string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error) console.error(`fleet: no se pudieron firmar las fotos (${error.message})`);
  return new Map((data ?? []).flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : [])));
}

export type PhotoResult<T = void> = { ok: true; value: T } | { ok: false; error: "notFound" | "invalid" | "upload" | "failed" };

function errorOf(error: { code?: string } | null): PhotoResult<never> {
  switch (error?.code) {
    case "P0002":
      return { ok: false, error: "notFound" };
    case "22023":
    case "23514":
      return { ok: false, error: "invalid" };
    default:
      console.error(`fleet: la base rechazó la foto (${error?.code ?? "sin código"})`);
      return { ok: false, error: "failed" };
  }
}

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Borra ficheros del bucket: los de una foto eliminada o los subidos si el guardado falló. */
export async function removeVehiclePhotoFiles(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) console.error(`fleet: no se pudieron borrar fotos del vehículo (${error.message})`);
}

/** Sube las fotos con la sesión del administrador, en orden. Si una falla, borra las ya subidas. Devuelve sus rutas. */
export async function uploadVehiclePhotoFiles(companyId: string, vehicleId: string, files: File[]): Promise<PhotoResult<string[]>> {
  const supabase = await createSupabaseServerClient();
  const paths: string[] = [];
  for (const file of files) {
    const extension = EXTENSIONS[file.type];
    if (!extension) {
      await removeVehiclePhotoFiles(paths);
      return { ok: false, error: "invalid" };
    }
    const path = `${companyId}/${vehicleId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (error) {
      console.error(`fleet: no se pudo subir la foto del vehículo (${error.message})`);
      await removeVehiclePhotoFiles(paths);
      return { ok: false, error: "upload" };
    }
    paths.push(path);
  }
  return { ok: true, value: paths };
}

export type AddPhotosInput = {
  vehicleId: string;
  /** Rutas ya subidas, en el orden en que se eligieron. */
  filePaths: string[];
  /** aaaa-mm-dd; `null`: hoy (lo pone la base, en hora de Lisboa). */
  takenOn: string | null;
  note: string | null;
  /** La primera foto pasa a ser la principal. */
  main: boolean;
};

/** Registra fotos ya subidas con `add_vehicle_photos` (un solo evento en el histórico). */
export async function addVehiclePhotos(input: AddPhotosInput): Promise<PhotoResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("add_vehicle_photos", {
    p_vehicle_id: input.vehicleId,
    p_file_paths: input.filePaths,
    // Fecha y nota aceptan null en la función; el generador de tipos los marca como no nulos.
    p_taken_on: input.takenOn as string,
    p_note: input.note as string,
    p_main: input.main,
  });
  if (error) return errorOf(error);
  return { ok: true, value: undefined };
}

/** Elige la foto principal con `set_vehicle_main_photo`; `null` la quita (la foto sigue en la ficha). */
export async function setVehicleMainPhoto(vehicleId: string, photoId: string | null): Promise<PhotoResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_vehicle_main_photo", {
    p_vehicle_id: vehicleId,
    // Quitar la principal es null; el generador de tipos marca el argumento como no nulo.
    p_photo_id: photoId as string,
  });
  if (error) return errorOf(error);
  return { ok: true, value: undefined };
}

/** Elimina una foto con `delete_vehicle_photo`. Devuelve la ruta de su fichero, para borrarlo del bucket. */
export async function deleteVehiclePhoto(photoId: string): Promise<PhotoResult<string>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("delete_vehicle_photo", { p_photo_id: photoId });
  if (error) return errorOf(error);
  return { ok: true, value: data };
}
