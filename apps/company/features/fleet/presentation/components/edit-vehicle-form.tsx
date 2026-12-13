"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";

import { Icon } from "@/app/components/app-icon";
import { Spinner } from "@/app/components/spinner";
import { Field, describedBy, inputClass } from "@/app/components/form/field";
import type { Locale } from "@/app/i18n/config";
import { pluralize } from "@/app/i18n/interpolate";
import { formatAmount, formatCompact, formatInteger } from "@/app/lib/format";
import { ROUTES, localePath } from "@/app/lib/routes";
import { saveVehicleAction } from "../../application/actions/edit-vehicle";
import type { ErrorCode } from "../../application/schemas/new-vehicle";
import type { VehicleEditState } from "../../application/schemas/vehicle-data";
import { expiryState, needsAttention } from "../../domain/documents";
import { LIMITS, kindOf, type VehicleType } from "../../domain/new-vehicle";
import { INACTIVE_REASONS, type InactiveReason, type Vehicle } from "../../domain/types";
import { DOCUMENT_PILL, nameOf, stateLabel } from "../document-text";
import type { FleetText } from "../fleet-text";
import { fleetHref } from "../fleet-href";
import { StatusPill, focusRing } from "./fleet-parts";
import { UnitInput } from "./vehicle-details-sections";
import { VehicleDocuments } from "./vehicle-documents";
import { VehiclePhotos } from "./vehicle-photos";
import { TypeIcon, VehicleTypeSection } from "./vehicle-type-section";

// Página de edición del vehículo (docs/plan-vehicle-edit-page.md, RF-05, RF-70). "Guardar alterações" envía nombre,
// tipo, capacidad, carga, coste y disponibilidad juntos (update_vehicle, todo o nada). Los documentos van aparte,
// cada uno con su formulario y su fichero, y por eso quedan fuera del <form> de los datos. Igual las fotos (RF-73, RF-74).

export type EditVehicleText = {
  fleetTitle: string;
  new: FleetText["new"];
  edit: FleetText["edit"];
  documents: FleetText["panel"]["documents"];
  deactivation: FleetText["panel"]["deactivation"];
  formErrors: FleetText["panel"]["data"]["formErrors"];
  documentTypes: FleetText["documentTypes"];
  status: FleetText["status"];
};

type Props = {
  lang: Locale;
  t: EditVehicleText;
  vehicle: Vehicle;
  /** Enlaces firmados de los ficheros de los documentos, por id del documento. */
  documentUrls: Record<string, string>;
  /** aaaa-mm-dd de Lisboa, calculado en servidor. */
  today: string;
};

type Values = {
  type: VehicleType;
  name: string;
  capacity: string;
  maxLoad: string;
  cost: string;
  active: boolean;
  reason: InactiveReason;
};

const IDLE: VehicleEditState = { status: "idle" };
const FORM_ID = "edit-vehicle-form";

const card = "flex min-w-0 scroll-mt-6 flex-col gap-4 rounded-[22px] border border-line bg-surface p-6";
const heading = "font-display text-[22px] font-extrabold";
const link = `font-bold text-foreground underline ${focusRing}`;
const secondary = `inline-flex h-12 cursor-pointer items-center rounded-full border border-field-border bg-surface px-5 text-[15px] font-bold text-foreground disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;
const primary =
  "inline-flex h-12 cursor-pointer items-center gap-2 rounded-full bg-primary px-6 text-[15px] font-bold text-primary-foreground shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none";

function initialValues(vehicle: Vehicle): Values {
  return {
    type: vehicle.type,
    // Sin nombre, la frota muestra la matrícula: el campo queda vacío
    name: vehicle.hasName ? vehicle.name : "",
    capacity: formatCompact(vehicle.capacityM3),
    maxLoad: vehicle.maxLoadKg === null ? "" : formatInteger(vehicle.maxLoadKg),
    cost: vehicle.costPerKmCents === null ? "" : formatAmount(vehicle.costPerKmCents),
    active: vehicle.active,
    reason: vehicle.inactive?.reason ?? "workshop",
  };
}

/** Índice lateral, como en Novo veículo, con los documentos que piden atención y el número de fotos. */
function EditSectionNav({ t, attention, photos, lang }: { t: EditVehicleText; attention: number; photos: number; lang: Locale }) {
  const n = t.new.nav;
  const sections = [
    { key: "type", label: n.type, badge: null },
    { key: "identification", label: n.identification, badge: null },
    { key: "capacity", label: n.capacity, badge: null },
    { key: "availability", label: n.availability, badge: null },
    { key: "documents", label: n.documents, badge: attention > 0 ? pluralize(lang, attention, t.edit.documentsAttention) : null },
    { key: "photos", label: n.photos, badge: null, count: photos > 0 ? pluralize(lang, photos, t.edit.photos.count) : null },
  ];

  return (
    <nav aria-label={n.label} className="flex flex-col gap-1 rounded-[20px] border border-line bg-surface p-3 lg:sticky lg:top-6 lg:flex-[0_0_246px]">
      <span className="px-2.5 pt-1.5 pb-2 text-[11px] font-bold tracking-[0.16em] text-muted uppercase">{n.title}</span>
      {sections.map((section) => (
        <a key={section.key} href={`#section-${section.key}`} className={`flex items-center gap-2.5 rounded-xl p-2.5 text-sm font-bold hover:bg-surface-soft ${focusRing}`}>
          <span aria-hidden className="size-1.5 flex-none rounded-full bg-accent" />
          <span className="flex-1">{section.label}</span>
          {section.badge ? (
            <span title={section.badge} className="inline-flex h-5.5 min-w-5.5 items-center justify-center rounded-full bg-warn-surface px-1.5 text-[11px] font-bold text-warn-foreground">
              {attention}
              <span className="sr-only">: {section.badge}</span>
            </span>
          ) : null}
          {"count" in section && section.count ? (
            <span title={section.count} className="inline-flex h-5.5 min-w-5.5 items-center justify-center rounded-full bg-surface-head px-1.5 text-[11px] font-bold">
              {photos}
              <span className="sr-only">: {section.count}</span>
            </span>
          ) : null}
        </a>
      ))}
    </nav>
  );
}

export function EditVehicleForm({ lang, t, vehicle, documentUrls, today }: Props) {
  const e = t.edit;
  const n = t.new;
  const [state, formAction, pending] = useActionState(saveVehicleAction, IDLE);
  const [initial, setInitial] = useState(() => initialValues(vehicle));
  const [values, setValues] = useState<Values>(initial);
  // Valores enviados en el último "Guardar": pasan a ser los de partida si el servidor los acepta
  const sent = useRef<Values>(initial);
  const summaryRef = useRef<HTMLDivElement>(null);
  // "Descartar alterações" vuelve a los valores guardados: los errores del último envío dejan de aplicar
  const [showErrors, setShowErrors] = useState(true);

  const hasErrors = state.status === "error" && showErrors;
  const errors = state.status === "error" && showErrors ? state.fieldErrors : {};
  const formError = state.status === "error" && showErrors ? state.formError : undefined;
  const error = (code: ErrorCode | undefined) => (code ? n.errors[code] : undefined);

  useEffect(() => {
    if (state.status === "saved") setInitial(sent.current);
    if (state.status === "error") summaryRef.current?.focus();
  }, [state]);

  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((current) => ({ ...current, [key]: value }));

  const empty = (value: string) => value.trim() || e.aside.empty;
  const changes = [
    { key: "type", label: e.aside.fields.type, from: n.types[initial.type].label, to: n.types[values.type].label },
    { key: "name", label: e.aside.fields.name, from: empty(initial.name), to: empty(values.name) },
    { key: "capacity", label: e.aside.fields.capacity, from: `${empty(initial.capacity)} m³`, to: `${empty(values.capacity)} m³` },
    { key: "maxLoad", label: e.aside.fields.maxLoad, from: `${empty(initial.maxLoad)} kg`, to: `${empty(values.maxLoad)} kg` },
    { key: "cost", label: e.aside.fields.cost, from: `${empty(initial.cost)} €`, to: `${empty(values.cost)} €` },
    {
      key: "active",
      label: e.aside.fields.active,
      from: initial.active ? e.aside.active : `${e.aside.inactive} · ${t.deactivation.reasons[initial.reason]}`,
      to: values.active ? e.aside.active : `${e.aside.inactive} · ${t.deactivation.reasons[values.reason]}`,
    },
  ].filter((change) => change.from.trim() !== change.to.trim());
  const dirty = changes.length > 0;

  // Los enlaces del panel y de los avisos llegan con #section-…: la página se pinta tras el esqueleto de carga y el
  // navegador no encuentra la sección a tiempo, así que se baja a ella al montar.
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

  const attention = vehicle.documents.filter((document) => needsAttention(document, today));
  const kind = kindOf(values.type);
  const panelHref = fleetHref(lang, { vehicle: vehicle.id });
  const documentsText = { documents: t.documents, types: t.documentTypes };
  const capacityFields = [
    { key: "capacity", label: n.capacity.capacity, unit: "m³", placeholder: "0", required: true },
    { key: "maxLoad", label: n.capacity.maxLoad, unit: "kg", placeholder: "0", required: false },
    { key: "cost", label: n.capacity.cost, unit: "€", placeholder: "0,00", required: true },
  ] as const;

  return (
    <>
      <header className="flex flex-col gap-2.5">
        <nav aria-label={n.breadcrumb.label} className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <Link href={localePath(lang, ROUTES.fleet.list)} className={link}>
            {t.fleetTitle}
          </Link>
          <Icon name="chevronRight" size={14} />
          <Link href={panelHref} className={link}>
            {vehicle.name}
          </Link>
          <Icon name="chevronRight" size={14} />
          <span aria-current="page">{e.breadcrumb}</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-[40px]">{e.title}</h1>
            <span className="flex flex-wrap items-center gap-2.5 text-base text-muted">
              <strong className="text-foreground">{vehicle.name}</strong>
              <span className="inline-flex h-6.5 items-center overflow-hidden rounded-md border-2 border-foreground bg-surface font-mono text-[13px] font-bold text-foreground">
                <span aria-hidden className="flex h-full items-center bg-foreground px-1.25 text-[10px] text-background">
                  P
                </span>
                <span className="px-2">{vehicle.plate}</span>
              </span>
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
        <EditSectionNav t={t} attention={attention.length} photos={vehicle.photos.length} lang={lang} />

        <div className="flex min-w-0 flex-[999_1_480px] flex-col gap-5">
          <form id={FORM_ID} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="vehicleId" value={vehicle.id} />

            {hasErrors ? (
              <div
                ref={summaryRef}
                tabIndex={-1}
                role="alert"
                className="flex items-center gap-2.5 rounded-xl border border-danger-border bg-danger-surface px-4 py-3 text-sm font-bold text-danger-foreground outline-none"
              >
                <Icon name="alert" size={18} />
                {formError ? t.formErrors[formError] : n.errorSummary}
              </div>
            ) : null}

            <VehicleTypeSection t={n} value={values.type} onChange={(type) => set("type", type)} subtitle={e.typeSubtitle} />

            <section id="section-identification" aria-labelledby="identification-title" className={card}>
              <h2 id="identification-title" className={heading}>
                {n.identification.title}
              </h2>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <span className="text-sm font-bold">{n.identification.plate}</span>
                  <span className="flex h-12 items-center gap-2.5 rounded-xl border border-line-soft bg-surface-soft px-3 font-mono text-[17px] font-bold tracking-[0.04em]">
                    {vehicle.plate}
                    <Icon name="lock" size={14} strokeWidth={2.2} className="ml-auto text-muted" />
                  </span>
                  <span className="text-xs text-muted">{e.plateLocked}</span>
                </div>
                <Field
                  id="name"
                  label={
                    <>
                      {n.identification.name} <span className="font-normal text-muted">{n.identification.optional}</span>
                    </>
                  }
                  hint={e.nameHint}
                  error={error(errors.name)}
                >
                  <input
                    id="name"
                    name="name"
                    type="text"
                    autoComplete="off"
                    value={values.name}
                    maxLength={LIMITS.nameMax}
                    placeholder={vehicle.plate}
                    aria-invalid={errors.name ? true : undefined}
                    aria-describedby={describedBy("name", { hint: true, error: Boolean(errors.name) })}
                    onChange={(event) => set("name", event.target.value)}
                    className={inputClass}
                  />
                </Field>
              </div>
            </section>

            <section id="section-capacity" aria-labelledby="capacity-title" className={card}>
              <div className="flex flex-col gap-1">
                <h2 id="capacity-title" className={heading}>
                  {n.capacity.title}
                </h2>
                <span className="text-sm text-muted">{n.capacity.subtitle}</span>
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3.5">
                {capacityFields.map(({ key, label, unit, placeholder, required }) => {
                  const message = error(errors[key]);
                  return (
                    <Field key={key} id={key} label={label} required={required} error={message}>
                      <UnitInput
                        id={key}
                        value={values[key]}
                        onChange={(value) => set(key, value)}
                        unit={unit}
                        placeholder={placeholder}
                        invalid={Boolean(message)}
                        describedby={describedBy(key, { error: Boolean(message) })}
                      />
                    </Field>
                  );
                })}
              </div>
              <div className="flex gap-2.5 rounded-[14px] bg-surface-head px-3.5 py-3 text-[13px] leading-snug">
                <Icon name="info" size={18} className="flex-none" />
                <span>{e.capacityNote}</span>
              </div>
              <p className="flex gap-2 text-xs leading-snug text-muted">
                <Icon name="lock" size={14} strokeWidth={2.2} className="mt-px flex-none" />
                {n.capacity.privacy}
              </p>
            </section>

            <section id="section-availability" aria-labelledby="availability-title" className={card}>
              <h2 id="availability-title" className={heading}>
                {n.availability.title}
              </h2>
              <input type="hidden" name="active" value={String(values.active)} />
              <button
                type="button"
                role="switch"
                aria-checked={values.active}
                onClick={() => set("active", !values.active)}
                className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-surface-soft px-4 py-3.5 text-left text-sm ${focusRing}`}
              >
                <span className="flex flex-col gap-0.5">
                  <strong>{n.availability.label}</strong>
                  <span className="text-[13px] text-muted">{values.active ? e.availabilityOn : e.availabilityOff}</span>
                </span>
                <span aria-hidden className={`relative h-7 w-11.5 flex-none rounded-full ${values.active ? "bg-foreground" : "bg-status-off-border"}`}>
                  <span className={`absolute top-1 size-5 rounded-full ${values.active ? "left-5.5 bg-background" : "left-1 bg-surface"}`} />
                </span>
              </button>
              {!values.active ? (
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-2 text-sm font-bold">{t.deactivation.title}</legend>
                  <span className="flex flex-wrap gap-2">
                    {INACTIVE_REASONS.map((reason) => (
                      <label
                        key={reason}
                        className={`inline-flex h-10 cursor-pointer items-center rounded-full px-4 text-sm font-bold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${values.reason === reason ? "bg-foreground text-background" : "border border-field-border bg-surface"}`}
                      >
                        <input type="radio" name="reason" value={reason} checked={values.reason === reason} onChange={() => set("reason", reason)} className="sr-only" />
                        {t.deactivation.reasons[reason]}
                      </label>
                    ))}
                  </span>
                  <span className="text-[13px] text-muted">{t.deactivation.note}</span>
                </fieldset>
              ) : null}
            </section>
          </form>

          <VehicleDocuments
            lang={lang}
            vehicleId={vehicle.id}
            documents={vehicle.documents}
            fileUrls={documentUrls}
            today={today}
            t={documentsText}
          />

          <VehiclePhotos
            lang={lang}
            vehicleId={vehicle.id}
            vehicleName={vehicle.name}
            kind={vehicle.kind}
            photos={vehicle.photos}
            mainPhotoId={vehicle.mainPhotoId}
            today={today}
            t={e.photos}
          />
        </div>

        <aside aria-labelledby="edit-preview" className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 lg:sticky lg:top-6">
          <section className="flex flex-col gap-3.5 rounded-[22px] border border-line bg-surface p-5.5">
            <h2 id="edit-preview" className="text-[13px] font-bold tracking-[0.14em] text-muted uppercase">
              {n.preview.title}
            </h2>
            <div className="flex items-center gap-3 rounded-2xl border border-line-soft bg-surface-soft p-3.5">
              {vehicle.mainPhotoUrl ? (
                <span aria-hidden className="size-10 flex-none overflow-hidden rounded-xl bg-surface-head">
                  {/* Enlace firmado y temporal de Storage: next/image no aporta nada aquí */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={vehicle.mainPhotoUrl} alt="" className={`size-full object-cover ${values.active ? "" : "opacity-60 grayscale"}`} />
                </span>
              ) : (
                <span
                  aria-hidden
                  className={`grid size-10 flex-none place-items-center rounded-xl ${!values.active ? "bg-line-soft text-muted" : kind === "truck" ? "bg-foreground text-background" : "bg-status-config-surface text-foreground"}`}
                >
                  <TypeIcon type={values.type === "other" ? "van" : values.type} size={20} />
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <strong className="truncate text-[15px]">{values.name.trim() || vehicle.plate}</strong>
                <span className="text-xs text-muted">
                  <span className="font-mono font-bold text-foreground">{vehicle.plate}</span> · {values.capacity.trim() || "—"} m³
                </span>
              </span>
              <StatusPill state={values.active ? "free" : "inactive"} label={t.status[values.active ? "free" : "inactive"]} />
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

          <section className="flex flex-col gap-2.5 rounded-[22px] border border-line bg-surface px-5.5 py-4.5">
            <h2 className="text-[15px] font-bold">{e.aside.documents}</h2>
            {vehicle.documents.length === 0 ? (
              <span className="text-sm text-muted">{e.aside.documentsNone}</span>
            ) : attention.length === 0 ? (
              <span className="flex items-center gap-2 text-sm font-bold text-success-foreground">
                <Icon name="check" size={14} strokeWidth={2.6} />
                {e.aside.documentsOk}
              </span>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {attention.map((document) => {
                  const state = expiryState(document.expiresOn, today);
                  return (
                    <li key={document.id} className="flex items-center justify-between gap-2">
                      <a href="#section-documents" className={`font-bold underline ${focusRing}`}>
                        {nameOf(document, documentsText)}
                      </a>
                      <span className={`inline-flex h-6 items-center rounded-full px-2 text-[11px] font-bold whitespace-nowrap ${DOCUMENT_PILL[state.kind]}`}>
                        {stateLabel(state, lang, documentsText)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {/* Barra fija de acciones, como en Novo veículo: compensa el padding del <main>. Los botones envían el formulario de los datos. */}
      <div className="sticky bottom-0 z-10 -mx-4 -mb-7 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-4 py-4 sm:-mx-8 sm:px-8 lg:-mx-10 lg:-mb-10 lg:px-10">
        <Link href={panelHref} className={`text-sm ${link}`}>
          {e.actions.back}
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" disabled={!dirty || pending} onClick={() => {
              setValues(initial);
              setShowErrors(false);
            }} className={secondary}>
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
