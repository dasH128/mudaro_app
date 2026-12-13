"use client";

import { DateField } from "@mudaro/ui";
import { startTransition, useActionState, useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";

import { Icon } from "@/app/components/app-icon";
import type { Locale } from "@/app/i18n/config";
import { interpolate } from "@/app/i18n/interpolate";
import { formatCompact, formatDate, formatInteger } from "@/app/lib/format";
import { deleteVehicleDocumentAction, saveVehicleDocumentAction } from "../../application/actions/vehicle-documents";
import {
  DOCUMENT_FILE_TYPES,
  MAX_DOCUMENT_BYTES,
  NAME_MAX,
  NOTES_MAX,
  type DocumentState,
} from "../../application/schemas/vehicle-document";
import {
  availableTypes,
  expiryState,
  sortDocuments,
  type VehicleDocument,
  type VehicleDocumentType,
} from "../../domain/documents";
import { DOCUMENT_PILL, nameOf, stateLabel, type DocumentsText } from "../document-text";

// "Documentos e prazos" de la página de edición del vehículo (RF-70, RF-71). Solo la ve el administrador. Los formularios se
// envían sin el restablecimiento automático de React 19: tras un error, lo escrito sigue en pantalla.

type Text = DocumentsText;

type Props = {
  lang: Locale;
  vehicleId: string;
  documents: VehicleDocument[];
  /** Enlaces firmados de los ficheros, por id del documento. */
  fileUrls: Record<string, string>;
  /** aaaa-mm-dd de Lisboa, calculado en servidor. */
  today: string;
  t: Text;
};

const IDLE: DocumentState = { status: "idle" };
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const input = `h-10.5 rounded-xl border border-field-border bg-surface px-3 text-[15px] font-normal text-foreground ${focusRing}`;
const label = "flex flex-col gap-1 text-[13px] font-bold";
const primary = `inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-foreground px-4.5 text-sm font-bold text-background disabled:cursor-wait disabled:opacity-70 ${focusRing}`;
const secondary = `inline-flex h-10 cursor-pointer items-center rounded-full border border-field-border bg-surface px-4 text-sm font-bold text-foreground ${focusRing}`;
const linkButton = `cursor-pointer text-[13px] font-bold underline ${focusRing}`;

/** Tipo o tamaño no válidos. El servidor lo vuelve a comprobar. */
function fileProblem(file: File | null): "fileType" | "fileTooBig" | null {
  if (!file || file.size === 0) return null;
  if (!DOCUMENT_FILE_TYPES.includes(file.type)) return "fileType";
  return file.size > MAX_DOCUMENT_BYTES ? "fileTooBig" : null;
}

/**
 * Envía el formulario a la acción sin que React lo vacíe. Con un fichero no válido no se envía: uno de más de 6 MB
 * superaría el límite de las Server Actions y la página entera caería en el error genérico.
 */
function useSubmit(action: (formData: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const file = formData.get("file");
    if (fileProblem(file instanceof File ? file : null)) {
      // El aviso ya se ve bajo el fichero; se lleva el foco allí.
      event.currentTarget.querySelector<HTMLInputElement>('input[type="file"]')?.focus();
      return;
    }
    startTransition(() => action(formData));
  };
}

function ErrorText({ state, t }: { state: DocumentState; t: Text }) {
  if (state.status !== "error") return null;
  return (
    <p role="alert" className="text-[13px] font-bold text-danger-foreground">
      {t.documents.errors[state.error]}
    </p>
  );
}

/** "1,2 MB" o "240 KB". */
function fileSize(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  return megabytes >= 0.1 ? `${formatCompact(Math.round(megabytes * 10) / 10)} MB` : `${formatInteger(Math.max(1, Math.ceil(bytes / 1024)))} KB`;
}

type FileDropProps = { id: string; replacing: boolean; t: Text };

/**
 * Zona para elegir el fichero: se pulsa en toda la caja o se arrastra encima. El input real sigue en el formulario
 * (oculto a la vista pero accesible con teclado) y es el que se envía. Tipo y tamaño se avisan al elegir; el
 * servidor lo vuelve a comprobar.
 */
function FileDrop({ id, replacing, t }: FileDropProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<"fileType" | "fileTooBig" | null>(null);
  const d = t.documents;
  const hintId = `${id}-hint`;

  function pick(files: FileList | null) {
    const chosen = files?.[0] ?? null;
    setFile(chosen);
    setError(fileProblem(chosen));
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const files = event.dataTransfer.files;
    if (files.length === 0 || !inputRef.current) return;
    // El fichero arrastrado pasa al input, que es lo que se envía con el formulario.
    inputRef.current.files = files;
    pick(files);
  }

  function clear() {
    if (inputRef.current) inputRef.current.value = "";
    pick(null);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <input
        ref={inputRef}
        id={id}
        name="file"
        type="file"
        accept={DOCUMENT_FILE_TYPES.join(",")}
        onChange={(event) => pick(event.target.files)}
        aria-describedby={hintId}
        aria-invalid={error ? true : undefined}
        className="peer sr-only"
      />
      {file ? (
        <div className="flex items-center gap-3 rounded-[14px] border border-field-border bg-surface p-3 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
          <span aria-hidden className="grid size-10 flex-none place-items-center rounded-xl bg-status-config-surface text-foreground">
            <Icon name="filePlus" size={20} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <strong className="truncate text-sm">{file.name}</strong>
            <span className="text-xs text-muted">{fileSize(file.size)}</span>
          </span>
          <label htmlFor={id} className={linkButton}>
            {d.changeFile}
          </label>
          <button type="button" onClick={clear} className={linkButton}>
            {d.clearFile}
          </button>
        </div>
      ) : (
        <label
          htmlFor={id}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-[14px] border-2 border-dashed px-4 py-5 text-center transition-colors hover:border-primary hover:bg-surface peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary ${dragging ? "border-primary bg-surface" : "border-field-border bg-surface-soft"}`}
        >
          <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-status-config-surface text-foreground">
            <Icon name="filePlus" size={20} />
          </span>
          <span className="inline-flex h-9 items-center rounded-full bg-foreground px-4 text-sm font-bold text-background">{d.chooseFile}</span>
          <span className="text-[13px] font-normal text-muted">{d.dropHint}</span>
        </label>
      )}
      <span id={hintId} className="text-xs font-normal text-muted">
        {d.fileHint}
        {replacing ? ` ${d.replaceHint}` : ""}
      </span>
      {error ? (
        <span role="alert" className="text-xs font-bold text-danger-foreground">
          {d.errors[error]}
        </span>
      ) : null}
    </div>
  );
}

type FormProps = {
  lang: Locale;
  vehicleId: string;
  /** Documento que se edita; sin él, alta. */
  document?: VehicleDocument;
  /** Tipos que se pueden elegir en el alta. */
  types: VehicleDocumentType[];
  t: Text;
  onDone: () => void;
};

/** Alta o edición de un documento. Al editar, el tipo no cambia: otro tipo es otro documento. */
function DocumentForm({ lang, vehicleId, document, types, t, onDone }: FormProps) {
  const [state, action, pending] = useActionState(saveVehicleDocumentAction, IDLE);
  const [type, setType] = useState<VehicleDocumentType>(document?.type ?? types[0] ?? "other");
  const onSubmit = useSubmit(action);
  const d = t.documents;
  const prefix = `document-${document?.id ?? "new"}`;

  // Guardado: la ficha se vuelve a pintar con los datos nuevos y el formulario se cierra.
  useEffect(() => {
    if (state.status === "saved") onDone();
  }, [state, onDone]);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-[18px] border border-line bg-surface-soft p-4">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="vehicleId" value={vehicleId} />
      <input type="hidden" name="documentId" value={document?.id ?? ""} />

      {document ? (
        <input type="hidden" name="type" value={document.type} />
      ) : (
        <label className={label} htmlFor={`${prefix}-type`}>
          {d.type}
          <select
            id={`${prefix}-type`}
            name="type"
            value={type}
            onChange={(event) => setType(event.target.value as VehicleDocumentType)}
            className={input}
          >
            {types.map((value) => (
              <option key={value} value={value}>
                {t.types[value]}
              </option>
            ))}
          </select>
        </label>
      )}

      {type === "other" ? (
        <label className={label} htmlFor={`${prefix}-name`}>
          {d.name}
          <input
            id={`${prefix}-name`}
            name="name"
            defaultValue={document?.name ?? ""}
            maxLength={NAME_MAX}
            placeholder={d.namePlaceholder}
            autoComplete="off"
            aria-invalid={state.status === "error" && state.error === "nameRequired" ? true : undefined}
            className={input}
          />
        </label>
      ) : null}

      <label className={label} htmlFor={`${prefix}-expires`}>
        {d.expiresOn}
        <DateField
          id={`${prefix}-expires`}
          name="expiresOn"
          defaultValue={document?.expiresOn ? formatDate(document.expiresOn) : ""}
          aria-describedby={`${prefix}-expires-hint`}
          aria-invalid={state.status === "error" && state.error === "dateInvalid" ? true : undefined}
          className={input}
        />
        <span id={`${prefix}-expires-hint`} className="text-xs font-normal text-muted">
          {d.expiresHint}
        </span>
      </label>

      <label className={label} htmlFor={`${prefix}-notes`}>
        {d.notes}
        <textarea
          id={`${prefix}-notes`}
          name="notes"
          rows={2}
          maxLength={NOTES_MAX}
          defaultValue={document?.notes ?? ""}
          className={`${input} h-auto py-2`}
        />
      </label>

      <div className={label}>
        {/* El título va aparte: dentro de FileDrop hay otro label y no se pueden anidar. */}
        <label htmlFor={`${prefix}-file`}>{document?.hasFile ? d.replaceFile : d.file}</label>
        <FileDrop id={`${prefix}-file`} replacing={document?.hasFile ?? false} t={t} />
      </div>
      {document?.hasFile ? (
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" name="removeFile" value="true" />
          {d.removeFile}
        </label>
      ) : null}

      <ErrorText state={state} t={t} />
      <span className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className={secondary}>
          {d.cancel}
        </button>
        <button type="submit" disabled={pending} className={primary}>
          {pending ? d.saving : d.save}
        </button>
      </span>
    </form>
  );
}

/** Eliminar en dos pasos: el enlace pide confirmación antes de enviar. */
function DeleteDocument({ lang, documentId, t }: { lang: Locale; documentId: string; t: Text }) {
  const [state, action, pending] = useActionState(deleteVehicleDocumentAction, IDLE);
  const [confirming, setConfirming] = useState(false);
  const onSubmit = useSubmit(action);
  const d = t.documents;

  return (
    <form onSubmit={onSubmit} className="flex flex-col items-start gap-1">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="documentId" value={documentId} />
      {confirming ? (
        <span className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-muted">{d.confirmDelete}</span>
          <button type="submit" disabled={pending} className={`${linkButton} text-danger-foreground`}>
            {pending ? d.deleting : d.yesDelete}
          </button>
          <button type="button" onClick={() => setConfirming(false)} className={linkButton}>
            {d.no}
          </button>
        </span>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className={`${linkButton} text-danger-foreground`}>
          {d.delete}
        </button>
      )}
      <ErrorText state={state} t={t} />
    </form>
  );
}

/**
 * "Documentos e prazos" de la página de edición del vehículo: lista ancha con estado, "Renovar" en los caducados o
 * a punto de caducar, ver ficheiro, editar y eliminar. El panel lateral solo los muestra (vehicle-panel).
 */
export function VehicleDocuments({ lang, vehicleId, documents, fileUrls, today, t }: Props) {
  // "new", el id del documento que se edita o null
  const [open, setOpen] = useState<string | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const d = t.documents;
  const sorted = sortDocuments(documents);

  return (
    <section
      id="section-documents"
      aria-labelledby="documents-title"
      className="flex min-w-0 scroll-mt-6 flex-col gap-4 rounded-[22px] border border-line bg-surface p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="documents-title" className="font-display text-[22px] font-extrabold">
            {d.title}
          </h2>
          <span className="text-sm text-muted">{d.subtitle}</span>
        </div>
        {open !== "new" ? (
          <button type="button" onClick={() => setOpen("new")} className={`${secondary} gap-2`}>
            <Icon name="plus" size={16} strokeWidth={2.4} />
            {d.add}
          </button>
        ) : null}
      </div>

      {open === "new" ? <DocumentForm lang={lang} vehicleId={vehicleId} types={availableTypes(documents)} t={t} onDone={close} /> : null}

      {sorted.length === 0 && open !== "new" ? <p className="rounded-[14px] bg-surface-soft p-3.5 text-sm text-muted">{d.empty}</p> : null}

      {sorted.length > 0 ? (
        <ul className="flex flex-col">
          {sorted.map((document) => {
            if (open === document.id) {
              return (
                <li key={document.id} className="py-2">
                  <DocumentForm lang={lang} vehicleId={vehicleId} document={document} types={[document.type]} t={t} onDone={close} />
                </li>
              );
            }
            const state = expiryState(document.expiresOn, today);
            const late = state.kind === "expired" || state.kind === "expiring";
            const url = fileUrls[document.id];
            return (
              <li key={document.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line-soft py-3.5 last:border-b-0">
                <span aria-hidden className="grid size-10 flex-none place-items-center rounded-xl bg-surface-head text-foreground">
                  <Icon name="filePlus" size={18} />
                </span>
                <span className="flex min-w-48 flex-1 flex-col gap-0.5">
                  <strong className="text-[15px]">{nameOf(document, t)}</strong>
                  <span className="text-[13px] text-muted">
                    {document.expiresOn ? interpolate(d.validUntil, { date: formatDate(document.expiresOn) }) : d.noExpiry}
                    {" · "}
                    {document.hasFile ? d.file : d.noFile}
                  </span>
                  {document.notes ? <span className="text-[13px] whitespace-pre-line text-muted">{document.notes}</span> : null}
                </span>
                <span className={`inline-flex h-6.5 items-center rounded-full px-2.5 text-xs font-bold whitespace-nowrap ${DOCUMENT_PILL[state.kind]}`}>
                  {stateLabel(state, lang, t)}
                </span>
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {late ? (
                    <button type="button" onClick={() => setOpen(document.id)} className={`${primary} h-8.5 px-3.5 text-[13px]`}>
                      {d.renew}
                    </button>
                  ) : null}
                  {url ? (
                    <a href={url} target="_blank" rel="noopener noreferrer" className={linkButton}>
                      {d.openFile}
                    </a>
                  ) : null}
                  {!late ? (
                    <button type="button" onClick={() => setOpen(document.id)} className={linkButton}>
                      {d.edit}
                    </button>
                  ) : null}
                  <DeleteDocument key={document.id} lang={lang} documentId={document.id} t={t} />
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      <p className="flex gap-2 text-xs leading-snug text-muted">
        <Icon name="lock" size={14} strokeWidth={2.2} className="mt-px flex-none" />
        {d.privacy}
      </p>
    </section>
  );
}
