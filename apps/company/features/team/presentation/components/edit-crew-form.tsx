"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";

import { ActiveSwitch } from "@/app/components/active-switch";
import { Icon } from "@/app/components/app-icon";
import { Field, describedBy, inputClass } from "@/app/components/form/field";
import { Spinner } from "@/app/components/spinner";
import type { Locale } from "@/app/i18n/config";
import { interpolate, pluralize } from "@/app/i18n/interpolate";
import { formatPhone } from "@/app/lib/format";
import { ROUTES, localePath } from "@/app/lib/routes";
import { setCrewActiveAction, updateCrewAction } from "../../application/actions/crew";
import { NAME_MAX, type CrewFormState, type CrewFormValues } from "../../application/schemas/crew";
import { INACTIVE_REASONS, POSITIONS, type Member } from "../../domain/types";
import { teamHref } from "../team-href";
import type { TeamText } from "../team-text";
import { CrewPhoto } from "./crew-photo";
import { PersonAvatar, StatusPill, focusRing } from "./team-parts";

// Página de edición de la persona (docs/plan-crew-edit-page.md). "Guardar alterações" envía nombre, telemóvel y función
// juntos (`update_crew_member`, todo o nada). El interruptor Ativo/Inativo guarda al momento, como en el panel, porque
// pide antes el motivo. Invitar a la app se queda en el panel (T3).

export type EditCrewText = {
  teamTitle: string;
  edit: TeamText["edit"];
  newPerson: Pick<TeamText["newPerson"], "phoneHint" | "positionHint">;
  panel: Pick<TeamText["panel"], "on" | "off" | "deactivate" | "activate" | "deactivation" | "data" | "errors">;
  positions: TeamText["positions"];
};

type Props = {
  lang: Locale;
  t: EditCrewText;
  member: Member;
};

const IDLE: CrewFormState = { status: "idle" };
const FORM_ID = "edit-crew-form";

const card = "flex min-w-0 scroll-mt-6 flex-col gap-4 rounded-[22px] border border-line bg-surface p-6";
const heading = "font-display text-[22px] font-extrabold";
const link = `font-bold text-foreground underline ${focusRing}`;
const secondary = `inline-flex h-12 cursor-pointer items-center rounded-full border border-field-border bg-surface px-5 text-[15px] font-bold text-foreground disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;
const primary =
  "inline-flex h-12 cursor-pointer items-center gap-2 rounded-full bg-primary px-6 text-[15px] font-bold text-primary-foreground shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none";

function initialValues(member: Member): CrewFormValues {
  return { name: member.name, phone: member.phone ? formatPhone(member.phone) : "", position: member.position };
}

/** Índice lateral, como en la ficha del vehículo. */
function EditSectionNav({ t }: { t: EditCrewText }) {
  const n = t.edit.nav;
  const sections = [
    { key: "photo", label: n.photo },
    { key: "data", label: n.data },
    { key: "availability", label: n.availability },
  ];

  return (
    <nav aria-label={n.label} className="flex flex-col gap-1 rounded-[20px] border border-line bg-surface p-3 lg:sticky lg:top-6 lg:flex-[0_0_246px]">
      <span className="px-2.5 pt-1.5 pb-2 text-[11px] font-bold tracking-[0.16em] text-muted uppercase">{n.title}</span>
      {sections.map((section) => (
        <a key={section.key} href={`#section-${section.key}`} className={`flex items-center gap-2.5 rounded-xl p-2.5 text-sm font-bold hover:bg-surface-soft ${focusRing}`}>
          <span aria-hidden className="size-1.5 flex-none rounded-full bg-accent" />
          <span className="flex-1">{section.label}</span>
        </a>
      ))}
    </nav>
  );
}

export function EditCrewForm({ lang, t, member }: Props) {
  const e = t.edit;
  const p = t.panel;
  const [state, formAction, pending] = useActionState(updateCrewAction, IDLE);
  const [initial, setInitial] = useState(() => initialValues(member));
  const [values, setValues] = useState<CrewFormValues>(initial);
  // Valores enviados en el último "Guardar": pasan a ser los de partida si el servidor los acepta
  const sent = useRef<CrewFormValues>(initial);
  const summaryRef = useRef<HTMLDivElement>(null);
  // "Descartar alterações" vuelve a los valores guardados: los errores del último envío dejan de aplicar
  const [showErrors, setShowErrors] = useState(true);

  const hasErrors = state.status === "error" && showErrors;
  const errors = state.status === "error" && showErrors ? state.fieldErrors : {};
  const formError = state.status === "error" && showErrors ? state.formError : undefined;

  useEffect(() => {
    if (state.status === "saved") setInitial(sent.current);
    if (state.status === "error") summaryRef.current?.focus();
  }, [state]);

  const set = <K extends keyof CrewFormValues>(key: K, value: CrewFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const empty = (value: string) => value.trim() || e.aside.empty;
  const changes = [
    { key: "name", label: e.aside.fields.name, from: empty(initial.name), to: empty(values.name) },
    { key: "phone", label: e.aside.fields.phone, from: empty(initial.phone), to: empty(values.phone) },
    { key: "position", label: e.aside.fields.position, from: t.positions[initial.position], to: t.positions[values.position] },
  ].filter((change) => change.from.trim() !== change.to.trim());
  const dirty = changes.length > 0;

  // Los enlaces del panel llegan con #section-…: la página se pinta tras el esqueleto de carga y el navegador no
  // encuentra la sección a tiempo, así que se baja a ella al montar.
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash.startsWith("section-")) document.getElementById(hash)?.scrollIntoView({ block: "start" });
  }, []);

  // Aviso del navegador al cerrar o recargar con cambios sin guardar
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    sent.current = values;
    setShowErrors(true);
    const formData = new FormData(event.currentTarget);
    // Sin el restablecimiento automático de React 19: tras un error, lo escrito sigue en pantalla
    startTransition(() => formAction(formData));
  }

  const panelHref = teamHref(lang, { person: member.id });
  const previewName = values.name.trim() || member.name;

  return (
    <>
      <header className="flex flex-col gap-2.5">
        <nav aria-label={e.nav.label} className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <Link href={localePath(lang, ROUTES.team.list)} className={link}>
            {t.teamTitle}
          </Link>
          <Icon name="chevronRight" size={14} />
          <Link href={panelHref} className={link}>
            {member.name}
          </Link>
          <Icon name="chevronRight" size={14} />
          <span aria-current="page">{e.breadcrumb}</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-[40px]">{e.title}</h1>
            <span className="text-base text-muted">
              <strong className="text-foreground">{member.name}</strong> · {t.positions[member.position]}
            </span>
          </div>
          <span
            role="status"
            className={`inline-flex h-8.5 items-center gap-2 rounded-full px-3.5 text-[13px] ${dirty ? "bg-warn-surface font-bold text-warn-foreground" : "border border-line bg-surface text-muted"}`}
          >
            {dirty ? (
              <>
                <span aria-hidden className="size-2 rounded-full bg-primary" />
                {pluralize(lang, changes.length, e.unsaved)}
              </>
            ) : (
              <>
                <Icon name="check" size={14} strokeWidth={2.6} className="text-success-foreground" />
                {state.status === "saved" ? e.saved : e.noChanges}
              </>
            )}
          </span>
        </div>
      </header>

      <div className="flex flex-wrap items-start gap-6">
        <EditSectionNav t={t} />

        <div className="flex min-w-0 flex-[999_1_480px] flex-col gap-5">
          <section id="section-photo" aria-labelledby="photo-title" className={card}>
            <div className="flex flex-col gap-1">
              <h2 id="photo-title" className={heading}>
                {e.photo.title}
              </h2>
              <span className="text-sm text-muted">{e.photo.subtitle}</span>
            </div>
            <CrewPhoto lang={lang} member={member} t={e.photo} />
          </section>

          <form id={FORM_ID} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="crewId" value={member.id} />

            {hasErrors ? (
              <div
                ref={summaryRef}
                tabIndex={-1}
                role="alert"
                className="flex items-center gap-2.5 rounded-xl border border-danger-border bg-danger-surface px-4 py-3 text-sm font-bold text-danger-foreground outline-none"
              >
                <Icon name="alert" size={18} />
                {formError ? p.data.formErrors[formError] : e.errorSummary}
              </div>
            ) : null}

            <section id="section-data" aria-labelledby="data-title" className={card}>
              <div className="flex flex-col gap-1">
                <h2 id="data-title" className={heading}>
                  {p.data.title}
                </h2>
                <span className="text-sm text-muted">{e.dataSubtitle}</span>
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
                <Field id="name" label={p.data.name} required error={errors.name ? p.errors[errors.name] : undefined}>
                  <input
                    id="name"
                    name="name"
                    type="text"
                    autoComplete="off"
                    value={values.name}
                    maxLength={NAME_MAX}
                    aria-invalid={errors.name ? true : undefined}
                    aria-describedby={describedBy("name", { error: Boolean(errors.name) })}
                    onChange={(event) => set("name", event.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field
                  id="phone"
                  label={p.data.phone}
                  hint={t.newPerson.phoneHint}
                  error={errors.phone ? p.errors[errors.phone] : undefined}
                >
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="off"
                    value={values.phone}
                    placeholder={p.data.phonePlaceholder}
                    aria-invalid={errors.phone ? true : undefined}
                    aria-describedby={describedBy("phone", { hint: true, error: Boolean(errors.phone) })}
                    onChange={(event) => set("phone", event.target.value)}
                    className={inputClass}
                  />
                </Field>
              </div>
              {values.phone.trim() === "" && !errors.phone ? (
                <p className="flex gap-2.5 rounded-[14px] border border-warn-border bg-warn-surface px-3.5 py-3 text-[13px] leading-snug text-warn-foreground">
                  <Icon name="info" size={18} className="flex-none" />
                  {p.data.phoneMissing}
                </p>
              ) : null}

              <fieldset className="flex flex-col gap-2" aria-describedby="edit-position-hint">
                <legend className="mb-1.5 text-sm font-bold">{p.data.position}</legend>
                <div className="flex flex-wrap gap-2">
                  {POSITIONS.map((position) => (
                    <label
                      key={position}
                      className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-field-border bg-surface px-4 text-sm font-bold has-checked:border-foreground has-checked:bg-foreground has-checked:text-background has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
                    >
                      <input
                        type="radio"
                        name="position"
                        value={position}
                        checked={values.position === position}
                        onChange={() => set("position", position)}
                        className="sr-only"
                      />
                      {t.positions[position]}
                    </label>
                  ))}
                </div>
                <span id="edit-position-hint" className="text-[13px] text-muted">
                  {t.newPerson.positionHint}
                </span>
              </fieldset>
            </section>
          </form>

          <section id="section-availability" aria-labelledby="availability-title" className={card}>
            <h2 id="availability-title" className={heading}>
              {e.nav.availability}
            </h2>
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-surface-soft px-4 py-3.5">
              <span className="flex flex-col gap-0.5 text-sm">
                <strong>{member.active ? p.on : p.off}</strong>
                <span className="text-[13px] text-muted">{member.active ? e.availabilityOn : e.availabilityOff}</span>
              </span>
              {/* La clave reinicia la pregunta del motivo cuando el estado cambia */}
              <ActiveSwitch
                key={`${member.id}-${member.active}`}
                action={setCrewActiveAction}
                fields={{ lang, crewId: member.id }}
                active={member.active}
                reasons={INACTIVE_REASONS.map((value) => ({ value, label: p.deactivation.reasons[value] }))}
                t={{
                  on: p.on,
                  off: p.off,
                  deactivateLabel: interpolate(p.deactivate, { name: member.name }),
                  activateLabel: interpolate(p.activate, { name: member.name }),
                  title: p.deactivation.title,
                  note: member.account.status === "none" ? p.deactivation.note : `${p.deactivation.note} ${p.deactivation.accountNote}`,
                  confirm: p.deactivation.confirm,
                  cancel: p.deactivation.cancel,
                  formErrors: p.data.formErrors,
                }}
              />
            </div>
          </section>
        </div>

        <aside aria-labelledby="edit-preview" className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 lg:sticky lg:top-6">
          <section className="flex flex-col gap-3.5 rounded-[22px] border border-line bg-surface p-5.5">
            <h2 id="edit-preview" className="text-[13px] font-bold tracking-[0.14em] text-muted uppercase">
              {e.preview}
            </h2>
            <div className="flex items-center gap-3 rounded-2xl border border-line-soft bg-surface-soft p-3.5">
              <PersonAvatar person={{ ...member, name: previewName }} size={40} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <strong className="truncate text-[15px]">{previewName}</strong>
                <span className="text-xs text-muted">{t.positions[values.position]}</span>
              </span>
              <StatusPill state={member.active ? "free" : "inactive"} label={member.active ? p.on : p.off} />
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-[22px] bg-foreground p-5.5 text-background">
            <h2 className="text-[15px] font-bold">{e.aside.changes}</h2>
            {!dirty ? (
              <span className="text-sm opacity-80">{e.aside.none}</span>
            ) : (
              <ul className="flex flex-col gap-2.5 text-sm">
                {changes.map((change) => (
                  <li key={change.key} className="flex flex-col gap-0.5">
                    <span className="text-xs opacity-70">{change.label}</span>
                    <span>
                      <span className="line-through opacity-70">{change.from}</span>
                      <span aria-hidden> → </span>
                      <strong>{change.to}</strong>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {/* Barra fija de acciones, como en la ficha del vehículo: compensa el padding del <main>. Los botones envían el formulario de los datos. */}
      <div className="sticky bottom-0 z-10 -mx-4 -mb-7 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-4 py-4 sm:-mx-8 sm:px-8 lg:-mx-10 lg:-mb-10 lg:px-10">
        <Link href={panelHref} className={`text-sm ${link}`}>
          {e.actions.back}
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!dirty || pending}
            onClick={() => {
              setValues(initial);
              setShowErrors(false);
            }}
            className={secondary}
          >
            {e.actions.discard}
          </button>
          <button type="submit" form={FORM_ID} disabled={!dirty || pending} aria-busy={pending} className={primary}>
            {pending ? <Spinner /> : null}
            {pending ? e.actions.saving : e.actions.save}
          </button>
        </div>
      </div>
    </>
  );
}
