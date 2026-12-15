"use client";

import { startTransition, useActionState, useRef, useState, type FormEvent } from "react";

import { Icon } from "@/app/components/app-icon";
import type { Locale } from "@/app/i18n/config";
import { compressImage } from "@/app/lib/compress-image";
import { removeCrewPhotoAction, setCrewPhotoAction } from "../../application/actions/crew-photo";
import {
  MAX_PHOTO_BYTES,
  PHOTO_FILE_TYPES,
  PHOTO_MAX_SIDE,
  type CrewPhotoError,
  type CrewPhotoState,
} from "../../application/schemas/crew-photo";
import type { Member } from "../../domain/types";
import type { TeamText } from "../team-text";
import { PersonAvatar, focusRing } from "./team-parts";

// "Foto" de la página de edición de la persona (RF-76). Solo la ve y la cambia el administrador; el operario ve la suya
// en la app móvil. La foto se comprime en el navegador (512 px, JPEG) y se envía sin el restablecimiento automático de
// React 19. Se guarda al elegirla, sin pasar por "Guardar alterações": lleva su fichero.

export type CrewPhotoText = TeamText["edit"]["photo"];

type Props = {
  lang: Locale;
  member: Member;
  t: CrewPhotoText;
};

const IDLE: CrewPhotoState = { status: "idle" };
const smallPrimary = `inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-foreground px-4.5 text-sm font-bold text-background disabled:cursor-wait disabled:opacity-70 ${focusRing}`;
const smallSecondary = `inline-flex h-10 cursor-pointer items-center rounded-full border border-field-border bg-surface px-4 text-sm font-bold text-foreground disabled:cursor-wait disabled:opacity-70 ${focusRing}`;

const errorOf = (state: CrewPhotoState): CrewPhotoError | null => (state.status === "error" ? state.error : null);

export function CrewPhoto({ lang, member, t }: Props) {
  const [setState, setAction, setting] = useActionState(setCrewPhotoAction, IDLE);
  const [removeState, removeAction, removing] = useActionState(removeCrewPhotoAction, IDLE);
  const [preparing, setPreparing] = useState(false);
  const [localError, setLocalError] = useState<CrewPhotoError | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = setting || preparing;
  const hasPhoto = member.photoUrl !== null;

  async function upload(files: FileList | null) {
    const chosen = files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!chosen) return;
    setPreparing(true);
    const photo = await compressImage(chosen, PHOTO_MAX_SIDE);
    setPreparing(false);
    if (!PHOTO_FILE_TYPES.includes(photo.type)) return setLocalError("fileType");
    if (photo.size > MAX_PHOTO_BYTES) return setLocalError("fileTooBig");
    setLocalError(null);
    const formData = new FormData();
    formData.set("lang", lang);
    formData.set("crewId", member.id);
    formData.set("photo", photo);
    startTransition(() => setAction(formData));
  }

  function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => removeAction(formData));
  }

  const error = localError ?? errorOf(setState) ?? errorOf(removeState);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-5 rounded-2xl bg-surface-soft p-4">
        <PersonAvatar person={member} size={96} />
        <span className="flex min-w-56 flex-1 flex-col gap-1.5">
          <span className="text-[13px] text-muted">{hasPhoto ? t.hint : t.noPhoto}</span>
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
              {preparing ? t.preparing : setting ? t.saving : hasPhoto ? t.change : t.choose}
            </button>
            {hasPhoto ? (
              <form onSubmit={remove}>
                <input type="hidden" name="lang" value={lang} />
                <input type="hidden" name="crewId" value={member.id} />
                <button type="submit" disabled={removing || busy} className={smallSecondary}>
                  {removing ? t.removing : t.remove}
                </button>
              </form>
            ) : null}
          </span>
        </span>
      </div>
      {error ? (
        <p role="alert" className="text-[13px] font-bold text-danger-foreground">
          {t.errors[error]}
        </p>
      ) : null}
    </div>
  );
}
