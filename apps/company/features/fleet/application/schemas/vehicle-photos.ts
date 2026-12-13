import { parseDatePt } from "@mudaro/validation";
import { z } from "zod";

import { LOCALES } from "@/app/i18n/config";

// Fotos del vehículo (RF-73, RF-74). Validación en servidor; los errores son códigos que traduce la página de edición.

export type PhotoError =
  | "noPhotos"
  | "tooMany"
  | "fileType"
  | "fileTooBig"
  | "tooBig"
  | "dateInvalid"
  | "dateFuture"
  | "noteTooLong"
  | "notFound"
  | "upload"
  | "failed";

export type PhotoState = { status: "idle" } | { status: "saved"; at: number } | { status: "error"; error: PhotoError };

/** Mismo límite que el bucket vehicle-photos. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
/** Lo que cabe en una Server Action (6 MB en next.config.ts) con margen para el resto del formulario. */
export const MAX_SUBMIT_BYTES = 5.5 * 1024 * 1024;
export const PHOTO_FILE_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Fotos por envío, como en add_vehicle_photos y en las fotos de los trabajos. */
export const MAX_PHOTOS = 10;
export const NOTE_MAX = 300;

const text = (formData: FormData, name: string) => {
  const raw = formData.get(name);
  return typeof raw === "string" ? raw.trim() : "";
};

const baseSchema = z.object({ lang: z.enum(LOCALES), vehicleId: z.uuid() });

export type ParsedPhotos = {
  lang: (typeof LOCALES)[number];
  vehicleId: string;
  files: File[];
  /** aaaa-mm-dd; `null`: hoy. */
  takenOn: string | null;
  note: string | null;
  main: boolean;
};

/** Alta de una o varias fotos. `today` (aaaa-mm-dd de Lisboa) impide fechas futuras. */
export function parseAddPhotos(formData: FormData, today: string): { ok: true; value: ParsedPhotos } | { ok: false; error: PhotoError } {
  const base = baseSchema.safeParse({ lang: text(formData, "lang"), vehicleId: text(formData, "vehicleId") });
  if (!base.success) return { ok: false, error: "failed" };

  const files = formData.getAll("photos").filter((item): item is File => item instanceof File && item.size > 0);
  if (files.length === 0) return { ok: false, error: "noPhotos" };
  if (files.length > MAX_PHOTOS) return { ok: false, error: "tooMany" };
  if (files.some((file) => !PHOTO_FILE_TYPES.includes(file.type))) return { ok: false, error: "fileType" };
  if (files.some((file) => file.size > MAX_PHOTO_BYTES)) return { ok: false, error: "fileTooBig" };

  // Fecha opcional en dd/mm/aaaa (RNF-10); sin ella, hoy.
  const rawDate = text(formData, "takenOn");
  const takenOn = rawDate === "" ? null : parseDatePt(rawDate);
  if (rawDate !== "" && (!takenOn || takenOn < "2000-01-01")) return { ok: false, error: "dateInvalid" };
  if (takenOn && takenOn > today) return { ok: false, error: "dateFuture" };

  const note = text(formData, "note");
  if (note.length > NOTE_MAX) return { ok: false, error: "noteTooLong" };

  return {
    ok: true,
    value: {
      ...base.data,
      files,
      takenOn,
      note: note === "" ? null : note,
      main: text(formData, "main") === "true",
    },
  };
}

/** Elegir o quitar la foto principal: `photoId` vacío la quita. */
export function parseSetMainPhoto(formData: FormData) {
  return z
    .object({ lang: z.enum(LOCALES), vehicleId: z.uuid(), photoId: z.union([z.uuid(), z.literal("")]) })
    .safeParse({ lang: text(formData, "lang"), vehicleId: text(formData, "vehicleId"), photoId: text(formData, "photoId") });
}

export function parseDeletePhoto(formData: FormData) {
  return z
    .object({ lang: z.enum(LOCALES), photoId: z.uuid() })
    .safeParse({ lang: text(formData, "lang"), photoId: text(formData, "photoId") });
}
