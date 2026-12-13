import type { Locale } from "@/app/i18n/config";
import type { Dictionary } from "@/app/i18n/get-dictionary";
import { interpolate, pluralize } from "@/app/i18n/interpolate";
import { formatCompact, formatDate, formatDayMonth, formatEuro, formatInteger } from "@/app/lib/format";
import type { VehicleDocumentType } from "../domain/documents";
import { daysSinceLastUse, nextJob, stateOf, type VehicleState } from "../domain/fleet";
import type { Vehicle, VehicleEvent } from "../domain/types";

export type FleetText = Dictionary["app"]["fleet"];

/** Motivo y "desde 20/10 · Gema" de un vehículo inactivo. */
export function describeInactive(vehicle: Vehicle, t: FleetText): { reason: string; since: string } {
  const inactive = vehicle.inactive;
  if (!inactive) return { reason: t.status.inactive, since: "" };
  return {
    reason: t.inactiveReasons[inactive.reason],
    since: interpolate(t.since, { date: formatDayMonth(inactive.since), by: inactive.by }),
  };
}

export type StatusText = { state: VehicleState; label: string; note: string };

/** Pasa el estado del vehículo a los textos: etiqueta de la insignia y la línea de detalle. */
export function describeStatus(vehicle: Vehicle, t: FleetText): StatusText {
  const state = stateOf(vehicle);
  const label = t.status[state];

  if (!vehicle.active) {
    const { reason, since } = describeInactive(vehicle, t);
    return { state, label, note: since ? `${reason} · ${since}` : t.inactiveNote };
  }
  const { live } = vehicle;
  const note =
    live.kind === "busy"
      ? interpolate(t.live.busyUntil, { time: live.until, orderId: live.orderId })
      : live.returnedAt
        ? interpolate(t.live.returned, { time: live.returnedAt })
        : t.live.noJobsToday;
  return { state, label, note };
}

export type DateText = { title: string; sub: string };

/** "Hoje · em uso agora", "22/10 · há 8 dias". */
export function describeLastUse(vehicle: Vehicle, t: FleetText, locale: Locale, today: string): DateText {
  const days = daysSinceLastUse(vehicle, today);
  if (days === null || vehicle.lastUseOn === null) return { title: "—", sub: t.lastUse.never };
  if (days === 0) {
    const { live } = vehicle;
    const sub =
      live.kind === "busy"
        ? t.lastUse.inUse
        : live.returnedAt
          ? interpolate(t.lastUse.until, { time: live.returnedAt })
          : "";
    return { title: t.lastUse.today, sub };
  }
  return { title: formatDayMonth(vehicle.lastUseOn), sub: pluralize(locale, days, t.lastUse.daysAgo) };
}

/** "31/10 · 09:00" y el cliente; sin trabajos, "Sem data". */
export function describeNextUse(vehicle: Vehicle, t: FleetText, today: string): DateText {
  const job = nextJob(vehicle, today);
  if (!vehicle.active) return { title: "—", sub: "" };
  if (!job) return { title: t.nextUse.none, sub: t.nextUse.nothing };
  return { title: `${formatDayMonth(job.date)} · ${job.start}`, sub: job.client };
}

/** Nombre visible de un documento: el tipo traducido, o el nombre libre en "Outro". */
export function documentLabel(document: { type: VehicleDocumentType; name: string | null }, t: FleetText): string {
  return document.type === "other" && document.name ? document.name : t.documentTypes[document.type];
}

const dateOrDash = (value: string | null) => (value === null ? "—" : formatDate(value));

/** Título de cada entrada del histórico del vehículo. */
export function describeEvent(event: VehicleEvent, t: FleetText): { title: string; meta: string } {
  const h = t.panel.history;
  const meta = `${formatDate(event.at)} · ${event.by}`;
  switch (event.kind) {
    case "added":
      return { title: event.withoutCost ? h.addedNoCost : h.added, meta };
    case "renamed":
      return {
        title: interpolate(h.renamed, { from: event.from ?? h.noName, to: event.to ?? h.noName }),
        meta,
      };
    case "type-changed":
      return { title: interpolate(h.typeChanged, { from: t.new.types[event.from].label, to: t.new.types[event.to].label }), meta };
    case "capacity-changed":
      return { title: interpolate(h.capacityChanged, { from: formatCompact(event.fromM3), to: formatCompact(event.toM3) }), meta };
    case "cost-changed":
      return {
        title:
          event.fromCents === null
            ? interpolate(h.costSet, { to: formatEuro(event.toCents) })
            : interpolate(h.costChanged, { from: formatEuro(event.fromCents), to: formatEuro(event.toCents) }),
        meta,
      };
    case "max-load-changed":
      return {
        title: interpolate(h.maxLoadChanged, {
          from: event.fromKg === null ? "—" : formatInteger(event.fromKg),
          to: event.toKg === null ? "—" : formatInteger(event.toKg),
        }),
        meta,
      };
    case "deactivated":
      return { title: interpolate(h.deactivated, { reason: t.inactiveReasons[event.reason].toLowerCase() }), meta };
    case "reactivated":
      return { title: h.reactivated, meta };
    case "document-added":
      return { title: interpolate(h.documentAdded, { document: documentLabel({ type: event.documentType, name: event.name }, t) }), meta };
    case "document-deleted":
      return { title: interpolate(h.documentDeleted, { document: documentLabel({ type: event.documentType, name: event.name }, t) }), meta };
    case "document-updated": {
      const document = documentLabel({ type: event.documentType, name: event.name }, t);
      if (event.fromExpiresOn !== event.toExpiresOn) {
        return { title: interpolate(h.documentRenewed, { document, from: dateOrDash(event.fromExpiresOn), to: dateOrDash(event.toExpiresOn) }), meta };
      }
      return { title: interpolate(event.fileChanged ? h.documentFile : h.documentEdited, { document }), meta };
    }
    case "photos-added":
      if (event.main && event.count === 1) return { title: h.mainPhotoAdded, meta };
      return { title: event.count === 1 ? h.photoAdded : interpolate(h.photosAdded, { count: event.count }), meta };
    case "main-photo-changed":
      return { title: event.removed ? h.mainPhotoRemoved : h.mainPhotoChanged, meta };
    case "photo-deleted":
      return { title: event.wasMain ? h.mainPhotoDeleted : h.photoDeleted, meta };
  }
}
