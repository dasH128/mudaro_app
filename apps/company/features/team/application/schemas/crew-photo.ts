import { z } from "zod";

import { LOCALES } from "@/app/i18n/config";

// Foto de la persona del equipo (RF-76). Validación en servidor; los errores son códigos que traduce la página de edición.

export type CrewPhotoError = "noPhoto" | "fileType" | "fileTooBig" | "notFound" | "upload" | "failed";

export type CrewPhotoState = { status: "idle" } | { status: "saved"; at: number } | { status: "error"; error: CrewPhotoError };

/** Mismo límite que el bucket crew-photos. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_FILE_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Lado máximo de la foto comprimida en el navegador: es un avatar. */
export const PHOTO_MAX_SIDE = 512;

const text = (formData: FormData, name: string) => {
  const raw = formData.get(name);
  return typeof raw === "string" ? raw.trim() : "";
};

const baseSchema = z.object({ lang: z.enum(LOCALES), crewId: z.uuid() });

type Base = z.infer<typeof baseSchema>;

/** Poner o cambiar la foto: una sola imagen. */
export function parseSetPhoto(formData: FormData): { ok: true; value: Base & { file: File } } | { ok: false; error: CrewPhotoError } {
  const base = baseSchema.safeParse({ lang: text(formData, "lang"), crewId: text(formData, "crewId") });
  if (!base.success) return { ok: false, error: "failed" };

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "noPhoto" };
  if (!PHOTO_FILE_TYPES.includes(file.type)) return { ok: false, error: "fileType" };
  if (file.size > MAX_PHOTO_BYTES) return { ok: false, error: "fileTooBig" };
  return { ok: true, value: { ...base.data, file } };
}

export function parseRemovePhoto(formData: FormData) {
  return baseSchema.safeParse({ lang: text(formData, "lang"), crewId: text(formData, "crewId") });
}
