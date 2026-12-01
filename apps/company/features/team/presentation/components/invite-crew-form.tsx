"use client";

import { useActionState, useState } from "react";

import { CopyButton } from "@/app/components/copy-button";
import type { Locale } from "@/app/i18n/config";
import { interpolate } from "@/app/i18n/interpolate";
import { inviteCrewAction } from "../../application/actions/crew";
import type { InviteErrorCode, InviteState } from "../../application/schemas/crew";
import type { TeamText } from "../team-text";
import { focusRing } from "./team-parts";

type Props = {
  lang: Locale;
  crewId: string;
  /** Email del convite pendiente, o vacío si todavía no hay. */
  defaultEmail: string;
  /** Con un convite pendiente los botones dicen "Reenviar" y "Gerar link novo". */
  invited: boolean;
  /** Solo los textos de esta sección: el resto del diccionario no viaja al cliente. */
  t: TeamText["panel"]["app"];
};

const IDLE: InviteState = { status: "idle" };

const field =
  "h-10.5 rounded-xl border bg-surface px-3 text-[15px] font-normal text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const primaryButton = `h-10 cursor-pointer rounded-full bg-foreground px-4 text-sm font-bold text-background disabled:cursor-wait disabled:opacity-60 ${focusRing}`;
const secondaryButton = `h-10 cursor-pointer rounded-full border border-field-border bg-surface px-4 text-sm font-bold text-foreground disabled:cursor-wait disabled:opacity-60 ${focusRing}`;

/** Errores que se pintan junto al campo del email: los demás van en un aviso del formulario. */
const EMAIL_ERRORS: readonly InviteErrorCode[] = ["emailInvalid", "emailInUse", "emailPendingElsewhere"];

/**
 * Invitar a la app del operario (RF-03): email y dos acciones, enviar por email o generar un enlace para copiar.
 * El enlace solo vive en el estado de esta acción: no se guarda en la base ni en el navegador.
 */
export function InviteCrewForm({ lang, crewId, defaultEmail, invited, t }: Props) {
  const [state, formAction, pending] = useActionState(inviteCrewAction, IDLE);
  // Controlado: React vacía los campos sin controlar al terminar la acción, y con un error se perdería lo escrito
  const [email, setEmail] = useState(defaultEmail);

  const errorCode = state.status === "error" ? state.code : null;
  const emailError = errorCode && EMAIL_ERRORS.includes(errorCode) ? errorCode : null;
  const formError = errorCode && !emailError ? errorCode : null;

  return (
    <form action={formAction} noValidate className="flex flex-col gap-3">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="crewId" value={crewId} />

      <label className="flex flex-col gap-1 text-[13px] font-bold" htmlFor="invite-email">
        {t.email}
        <input
          id="invite-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="off"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t.emailPlaceholder}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "invite-email-error" : undefined}
          className={`${field} ${emailError ? "border-2 border-danger-border" : "border-field-border"}`}
        />
        {emailError ? (
          <span id="invite-email-error" className="text-xs font-normal text-danger-foreground">
            {t.errors[emailError]}
          </span>
        ) : null}
      </label>

      <div className="flex flex-wrap gap-2">
        <button type="submit" name="mode" value="email" disabled={pending} className={primaryButton}>
          {pending ? t.pending : invited ? t.resendEmail : t.sendEmail}
        </button>
        <button type="submit" name="mode" value="link" disabled={pending} className={secondaryButton}>
          {invited ? t.regenerateLink : t.generateLink}
        </button>
      </div>

      <div role="status" aria-live="polite" className="flex flex-col gap-2">
        {state.status === "sent" ? (
          <p className="text-[13px] font-bold">{interpolate(t.sent, { email: state.email })}</p>
        ) : null}

        {state.status === "link" ? (
          <>
            <span className="text-[13px] font-bold">{t.linkTitle}</span>
            <div className="flex h-11 items-center gap-2 rounded-full border border-field-border bg-surface pr-1.5 pl-3.5">
              <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-muted">{state.link}</span>
              <CopyButton text={state.link} label={t.copy} copiedLabel={t.copied} />
            </div>
            <p className="text-xs leading-snug text-muted">{t.linkNote}</p>
          </>
        ) : null}
      </div>

      {formError ? (
        <p role="alert" className="text-[13px] font-bold text-danger-foreground">
          {t.errors[formError]}
        </p>
      ) : null}
    </form>
  );
}
