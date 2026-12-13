import { parseDatePt } from "@mudaro/validation";
import { z } from "zod";

import { LOCALES } from "@/app/i18n/config";
import { VEHICLE_DOCUMENT_TYPES, type VehicleDocumentType } from "../../domain/documents";

// Documentos del vehículo (RF-70). Validación en servidor; los errores son códigos que traduce la ficha.

export type DocumentError =
  | "nameRequired"
  | "nameTooLong"
  | "dateInvalid"
  | "notesTooLong"
  | "fileType"
  | "fileTooBig"
  | "duplicate"
  | "notFound"
  | "upload"
  | "failed";

export type DocumentState = { status: "idle" } | { status: "saved"; at: number } | { status: "error"; error: DocumentError };

/** Mismo límite que el bucket vehicle-documents (y por debajo de los 6 MB de las Server Actions). */
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_FILE_TYPES = ["application/pdf", "image/jpeg", "image/png"];
export const NAME_MAX = 60;
export const NOTES_MAX = 500;

const text = (formData: FormData, name: string) => {
  const raw = formData.get(name);
  return typeof raw === "string" ? raw.trim() : "";
};

const baseSchema = z.object({
  lang: z.enum(LOCALES),
  vehicleId: z.uuid(),
  documentId: z.union([z.uuid(), z.literal("")]),
  type: z.enum(VEHICLE_DOCUMENT_TYPES),
});

export type ParsedDocument = {
  lang: (typeof LOCALES)[number];
  vehicleId: string;
  documentId: string | null;
  type: VehicleDocumentType;
  name: string | null;
  /** aaaa-mm-dd. */
  expiresOn: string | null;
  notes: string | null;
  file: File | null;
  removeFile: boolean;
};

export function parseDocument(formData: FormData): { ok: true; value: ParsedDocument } | { ok: false; error: DocumentError } {
  const base = baseSchema.safeParse({
    lang: text(formData, "lang"),
    vehicleId: text(formData, "vehicleId"),
    documentId: text(formData, "documentId"),
    type: text(formData, "type"),
  });
  if (!base.success) return { ok: false, error: "failed" };
  const { lang, vehicleId, documentId, type } = base.data;

  // El nombre solo existe en "Outro"; en el resto se ignora.
  const rawName = text(formData, "name");
  if (type === "other" && rawName === "") return { ok: false, error: "nameRequired" };
  if (rawName.length > NAME_MAX) return { ok: false, error: "nameTooLong" };

  // Caducidad opcional en dd/mm/aaaa (RNF-10).
  const rawDate = text(formData, "expiresOn");
  const expiresOn = rawDate === "" ? null : parseDatePt(rawDate);
  if (rawDate !== "" && (!expiresOn || expiresOn < "2000-01-01" || expiresOn > "2100-12-31")) return { ok: false, error: "dateInvalid" };

  const notes = text(formData, "notes");
  if (notes.length > NOTES_MAX) return { ok: false, error: "notesTooLong" };

  const upload = formData.get("file");
  const file = upload instanceof File && upload.size > 0 ? upload : null;
  if (file && !DOCUMENT_FILE_TYPES.includes(file.type)) return { ok: false, error: "fileType" };
  if (file && file.size > MAX_DOCUMENT_BYTES) return { ok: false, error: "fileTooBig" };

  return {
    ok: true,
    value: {
      lang,
      vehicleId,
      documentId: documentId === "" ? null : documentId,
      type,
      name: type === "other" ? rawName : null,
      expiresOn,
      notes: notes === "" ? null : notes,
      file,
      removeFile: text(formData, "removeFile") === "true",
    },
  };
}

export function parseDeleteDocument(formData: FormData) {
  return z
    .object({ lang: z.enum(LOCALES), documentId: z.uuid() })
    .safeParse({ lang: text(formData, "lang"), documentId: text(formData, "documentId") });
}
