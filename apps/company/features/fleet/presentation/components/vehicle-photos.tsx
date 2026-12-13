"use client";

import { DateField } from "@mudaro/ui";
import { startTransition, useActionState, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";

import { Icon } from "@/app/components/app-icon";
import type { Locale } from "@/app/i18n/config";
import { interpolate, pluralize } from "@/app/i18n/interpolate";
import { compressImage } from "@/app/lib/compress-image";
import { formatDate } from "@/app/lib/format";
import {
  addVehiclePhotosAction,
  deleteVehiclePhotoAction,
  setVehicleMainPhotoAction,
} from "../../application/actions/vehicle-photos";
import {
  MAX_PHOTO_BYTES,
  MAX_PHOTOS,
  MAX_SUBMIT_BYTES,
  NOTE_MAX,
  PHOTO_FILE_TYPES,
  type PhotoError,
  type PhotoState,
} from "../../application/schemas/vehicle-photos";
import type { VehicleKind, VehiclePhoto } from "../../domain/types";
import type { FleetText } from "../fleet-text";

// "Fotos" de la página de edición del vehículo (RF-73 foto principal, RF-74 fotos del estado). Solo la ve el
// administrador. Las fotos se comprimen en el navegador (1600 px, JPEG) antes de enviarse, y los formularios se envían
// sin el restablecimiento automático de React 19.

export type PhotosText = FleetText["edit"]["photos"];

type Props = {
  lang: Locale;
  vehicleId: string;
  vehicleName: string;
  kind: VehicleKind;
  photos: VehiclePhoto[];
  mainPhotoId: string | null;
  /** aaaa-mm-dd de Lisboa, calculado en servidor. */
  today: string;
  t: PhotosText;
};

const IDLE: PhotoState = { status: "idle" };
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const input = `h-10.5 rounded-xl border border-field-border bg-surface px-3 text-[15px] font-normal text-foreground ${focusRing}`;
const label = "flex flex-col gap-1 text-[13px] font-bold";
const smallPrimary = `inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-foreground px-4.5 text-sm font-bold text-background disabled:cursor-wait disabled:opacity-70 ${focusRing}`;
const smallSecondary = `inline-flex h-10 cursor-pointer items-center rounded-full border border-field-border bg-surface px-4 text-sm font-bold text-foreground disabled:cursor-wait disabled:opacity-70 ${focusRing}`;
const linkButton = `cursor-pointer text-[13px] font-bold underline disabled:cursor-wait ${focusRing}`;

function ErrorText({ error, t }: { error: PhotoError | null; t: PhotosText }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-[13px] font-bold text-danger-foreground">
      {t.errors[error]}
    </p>
  );
}

const errorOf = (state: PhotoState): PhotoError | null => (state.status === "error" ? state.error : null);

/** Solo imágenes que el bucket acepta (antes de comprimir, HEIC también pasa: si el navegador no la abre, lo dirá el envío). */
const isImage = (file: File) => file.type.startsWith("image/");

/**
 * Comprime las fotos y comprueba lo que el servidor rechazaría: tipo, 5 MB por foto y lo que cabe en un envío (una
 * Server Action de más de 6 MB tiraría la página entera al error genérico).
 */
async function prepare(files: File[]): Promise<{ ok: true; files: File[] } | { ok: false; error: PhotoError }> {
  if (files.length === 0) return { ok: false, error: "noPhotos" };
  if (files.length > MAX_PHOTOS) return { ok: false, error: "tooMany" };
  const compressed: File[] = [];
  for (const file of files) compressed.push(await compressImage(file));
  if (compressed.some((file) => !PHOTO_FILE_TYPES.includes(file.type))) return { ok: false, error: "fileType" };
  if (compressed.some((file) => file.size > MAX_PHOTO_BYTES)) return { ok: false, error: "fileTooBig" };
  if (compressed.reduce((sum, file) => sum + file.size, 0) > MAX_SUBMIT_BYTES) return { ok: false, error: "tooBig" };
  return { ok: true, files: compressed };
}

/** Foto elegida y su vista previa local (blob:). */
type Picked = { file: File; url: string };

/** Libera las vistas previas que dejan de estar en la selección, y todas al salir de la página. */
function useReleasePreviews(picked: Picked[]) {
  const previous = useRef<Picked[]>([]);
  useEffect(() => {
    for (const item of previous.current) if (!picked.includes(item)) URL.revokeObjectURL(item.url);
    previous.current = picked;
  }, [picked]);
  useEffect(() => () => previous.current.forEach((item) => URL.revokeObjectURL(item.url)), []);
}

function PhotoImage({ photo, alt, className }: { photo: VehiclePhoto; alt: string; className: string }) {
  if (!photo.url) return <span className={`block bg-surface-head ${className}`} />;
  return (
    <a href={photo.url} target="_blank" rel="noopener noreferrer" className={`block overflow-hidden ${focusRing} ${className}`}>
      {/* Enlace firmado y temporal de Storage: next/image no aporta nada aquí */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.url} alt={alt} className="size-full object-cover" />
    </a>
  );
}

type MainProps = Omit<Props, "photos" | "today"> & { main: VehiclePhoto | null };

/** Foto principal: elegir una nueva (se sube y pasa a principal) o quitarla (la foto sigue en el estado). */
function MainPhoto({ lang, vehicleId, vehicleName, kind, main, t }: MainProps) {
  const [addState, addAction, adding] = useActionState(addVehiclePhotosAction, IDLE);
  const [removeState, removeAction, removing] = useActionState(setVehicleMainPhotoAction, IDLE);
  const [preparing, setPreparing] = useState(false);
  const [localError, setLocalError] = useState<PhotoError | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = adding || preparing;

  async function upload(files: FileList | null) {
    const chosen = Array.from(files ?? []).slice(0, 1);
    if (fileRef.current) fileRef.current.value = "";
    if (chosen.length === 0) return;
    setPreparing(true);
    const prepared = await prepare(chosen);
    setPreparing(false);
    if (!prepared.ok) {
      setLocalError(prepared.error);
      return;
    }
    setLocalError(null);
    const formData = new FormData();
    formData.set("lang", lang);
    formData.set("vehicleId", vehicleId);
    formData.set("main", "true");
    formData.append("photos", prepared.files[0] as File);
    startTransition(() => addAction(formData));
  }

  function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => removeAction(formData));
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-5 rounded-2xl bg-surface-soft p-4">
        {main ? (
          <PhotoImage photo={main} alt={interpolate(t.mainAlt, { name: vehicleName })} className="h-36 w-48 flex-none rounded-2xl" />
        ) : (
          <span aria-hidden className="grid h-36 w-48 flex-none place-items-center rounded-2xl border-2 border-dashed border-field-border bg-surface text-muted">
            <Icon name={kind} size={44} strokeWidth={1.6} />
          </span>
        )}
        <span className="flex min-w-56 flex-1 flex-col gap-1.5">
          <strong className="text-base">{t.main}</strong>
          <span className="text-[13px] text-muted">{main ? t.mainHint : t.noMain}</span>
          <span className="mt-1.5 flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept={PHOTO_FILE_TYPES.join(",")}
              tabIndex={-1}
              aria-hidden
              onChange={(event) => upload(event.target.files)}
              className="sr-only"
            />
            <button type="button" disabled={busy} aria-busy={busy} onClick={() => fileRef.current?.click()} className={smallPrimary}>
              <Icon name="camera" size={16} />
              {preparing ? t.preparing : adding ? t.saving : main ? t.change : t.choose}
            </button>
            {main ? (
              <form onSubmit={remove}>
                <input type="hidden" name="lang" value={lang} />
                <input type="hidden" name="vehicleId" value={vehicleId} />
                <input type="hidden" name="photoId" value="" />
                <button type="submit" disabled={removing} className={smallSecondary}>
                  {removing ? t.removing : t.remove}
                </button>
              </form>
            ) : null}
          </span>
        </span>
      </div>
      <ErrorText error={localError ?? errorOf(addState) ?? errorOf(removeState)} t={t} />
    </div>
  );
}

type AddProps = { lang: Locale; vehicleId: string; today: string; t: PhotosText };

/**
 * Caja para añadir fotos del estado: se pulsa o se arrastran encima, varias a la vez. Con fotos elegidas se piden
 * fecha (por defecto, hoy), nota y si la primera pasa a ser la principal.
 */
function AddPhotos({ lang, vehicleId, today, t }: AddProps) {
  const [state, action, pending] = useActionState(addVehiclePhotosAction, IDLE);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [dragging, setDragging] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [localError, setLocalError] = useState<PhotoError | null>(null);
  const [seen, setSeen] = useState(state);
  const inputRef = useRef<HTMLInputElement>(null);
  useReleasePreviews(picked);
  const busy = pending || preparing;

  // Guardado: la página se vuelve a pintar con las fotos nuevas y la selección se vacía (durante el render, sin efecto).
  if (state !== seen) {
    setSeen(state);
    if (state.status === "saved") setPicked([]);
  }

  function pick(list: FileList | null) {
    const chosen = Array.from(list ?? []).filter(isImage);
    if (inputRef.current) inputRef.current.value = "";
    setLocalError(chosen.length > MAX_PHOTOS ? "tooMany" : null);
    setPicked(chosen.slice(0, MAX_PHOTOS).map((file) => ({ file, url: URL.createObjectURL(file) })));
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    pick(event.dataTransfer.files);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setPreparing(true);
    const prepared = await prepare(picked.map((item) => item.file));
    setPreparing(false);
    if (!prepared.ok) {
      setLocalError(prepared.error);
      return;
    }
    setLocalError(null);
    for (const file of prepared.files) formData.append("photos", file);
    startTransition(() => action(formData));
  }

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={inputRef}
        id="photos-add"
        type="file"
        multiple
        accept={PHOTO_FILE_TYPES.join(",")}
        onChange={(event) => pick(event.target.files)}
        className="peer sr-only"
      />
      <label
        htmlFor="photos-add"
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-[14px] border-2 border-dashed px-4 py-5 text-center transition-colors hover:border-primary hover:bg-surface peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary ${dragging ? "border-primary bg-surface" : "border-field-border bg-surface-soft"}`}
      >
        <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-status-config-surface text-foreground">
          <Icon name="camera" size={20} />
        </span>
        <span className="inline-flex h-9 items-center rounded-full bg-foreground px-4 text-sm font-bold text-background">{t.add}</span>
        <span className="text-[13px] text-muted">{t.dropHint}</span>
      </label>

      {picked.length > 0 ? (
        <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-[18px] border border-line bg-surface-soft p-4">
          <input type="hidden" name="lang" value={lang} />
          <input type="hidden" name="vehicleId" value={vehicleId} />
          <strong className="text-sm">{pluralize(lang, picked.length, t.selected)}</strong>
          <ul className="flex flex-wrap gap-2">
            {picked.map((item) => (
              <li key={item.url} className="size-16 overflow-hidden rounded-xl bg-surface-head">
                {/* Vista previa local (blob:), sin pasar por el servidor */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.url} alt={item.file.name} className="size-full object-cover" />
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
            <label className={label} htmlFor="photos-date">
              {t.date}
              <DateField id="photos-date" name="takenOn" defaultValue={formatDate(today)} aria-describedby="photos-date-hint" className={input} />
              <span id="photos-date-hint" className="text-xs font-normal text-muted">
                {t.dateHint}
              </span>
            </label>
            <label className={label} htmlFor="photos-note">
              {t.note}
              <input id="photos-note" name="note" maxLength={NOTE_MAX} placeholder={t.notePlaceholder} autoComplete="off" className={input} />
            </label>
          </div>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" name="main" value="true" />
            {t.asMain}
          </label>
          <ErrorText error={localError ?? errorOf(state)} t={t} />
          <span className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPicked([]);
                setLocalError(null);
              }}
              className={smallSecondary}
            >
              {t.cancel}
            </button>
            <button type="submit" disabled={busy} aria-busy={busy} className={smallPrimary}>
              {preparing ? t.preparing : pending ? t.saving : t.save}
            </button>
          </span>
        </form>
      ) : (
        <ErrorText error={localError} t={t} />
      )}
    </div>
  );
}

/** "Usar como principal" de una foto del estado. */
function UseAsMain({ lang, vehicleId, photoId, t }: { lang: Locale; vehicleId: string; photoId: string; t: PhotosText }) {
  const [state, action, pending] = useActionState(setVehicleMainPhotoAction, IDLE);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => action(formData));
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col items-start gap-1">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="vehicleId" value={vehicleId} />
      <input type="hidden" name="photoId" value={photoId} />
      <button type="submit" disabled={pending} className={linkButton}>
        {pending ? t.saving : t.useAsMain}
      </button>
      <ErrorText error={errorOf(state)} t={t} />
    </form>
  );
}

/** Eliminar en dos pasos: el enlace pide confirmación antes de enviar. */
function DeletePhoto({ lang, photoId, t }: { lang: Locale; photoId: string; t: PhotosText }) {
  const [state, action, pending] = useActionState(deleteVehiclePhotoAction, IDLE);
  const [confirming, setConfirming] = useState(false);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => action(formData));
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col items-start gap-1">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="photoId" value={photoId} />
      {confirming ? (
        <span className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-muted">{t.confirmDelete}</span>
          <button type="submit" disabled={pending} className={`${linkButton} text-danger-foreground`}>
            {pending ? t.deleting : t.yesDelete}
          </button>
          <button type="button" onClick={() => setConfirming(false)} className={linkButton}>
            {t.no}
          </button>
        </span>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className={`${linkButton} text-danger-foreground`}>
          {t.delete}
        </button>
      )}
      <ErrorText error={errorOf(state)} t={t} />
    </form>
  );
}

/** Sección "Fotos" de la página de edición: foto principal, caja para añadir y fotos del estado por fecha. */
export function VehiclePhotos({ lang, vehicleId, vehicleName, kind, photos, mainPhotoId, today, t }: Props) {
  const main = photos.find((photo) => photo.id === mainPhotoId) ?? null;

  return (
    <section
      id="section-photos"
      aria-labelledby="photos-title"
      className="flex min-w-0 scroll-mt-6 flex-col gap-4 rounded-[22px] border border-line bg-surface p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id="photos-title" className="font-display text-[22px] font-extrabold">
          {t.title}
        </h2>
        <span className="text-sm text-muted">{t.subtitle}</span>
      </div>

      <MainPhoto lang={lang} vehicleId={vehicleId} vehicleName={vehicleName} kind={kind} main={main} mainPhotoId={mainPhotoId} t={t} />

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-bold">{t.condition}</h3>
          <span className="text-[13px] text-muted">{pluralize(lang, photos.length, t.count)}</span>
        </div>

        <AddPhotos lang={lang} vehicleId={vehicleId} today={today} t={t} />

        {photos.length === 0 ? (
          <p className="rounded-[14px] bg-surface-soft p-3.5 text-sm text-muted">{t.empty}</p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
            {photos.map((photo) => {
              const isMain = photo.id === mainPhotoId;
              const date = formatDate(photo.takenOn);
              return (
                <li key={photo.id} className="flex flex-col overflow-hidden rounded-2xl border border-line-soft">
                  <span className="relative">
                    <PhotoImage photo={photo} alt={interpolate(t.photoAlt, { date })} className="aspect-4/3 w-full" />
                    {isMain ? (
                      <span className="absolute top-2 left-2 inline-flex h-6 items-center gap-1 rounded-full bg-foreground px-2.5 text-[11px] font-bold text-background">
                        <Icon name="check" size={12} strokeWidth={3} />
                        {t.isMain}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex flex-1 flex-col gap-1 p-3">
                    <strong className="text-[13px]">{interpolate(t.takenOn, { date })}</strong>
                    {photo.note ? <span className="text-[13px] leading-snug break-words text-muted">{photo.note}</span> : null}
                    <span className="mt-auto flex flex-wrap items-start gap-x-3.5 gap-y-1 pt-1.5">
                      {!isMain ? <UseAsMain lang={lang} vehicleId={vehicleId} photoId={photo.id} t={t} /> : null}
                      <DeletePhoto key={photo.id} lang={lang} photoId={photo.id} t={t} />
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        <p className="flex gap-2 text-xs leading-snug text-muted">
          <Icon name="lock" size={14} strokeWidth={2.2} className="mt-px flex-none" />
          {t.conditionHint}
        </p>
      </div>
    </section>
  );
}
