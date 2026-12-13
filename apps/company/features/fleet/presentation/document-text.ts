import type { Locale } from "@/app/i18n/config";
import { pluralize } from "@/app/i18n/interpolate";
import type { ExpiryState, VehicleDocument } from "../domain/documents";
import type { FleetText } from "./fleet-text";

// Textos y colores de los documentos del vehículo (RF-70). Los usan el panel y la página de edición.

export type DocumentsText = { documents: FleetText["panel"]["documents"]; types: FleetText["documentTypes"] };
type Text = DocumentsText;

export const DOCUMENT_PILL: Record<ExpiryState["kind"], string> = {
  expired: "bg-danger-surface text-danger-foreground",
  expiring: "bg-warn-surface text-warn-foreground",
  valid: "bg-success-surface text-success-foreground",
  none: "bg-surface-head text-muted",
};

export const nameOf = (document: Pick<VehicleDocument, "type" | "name">, t: Text) =>
  document.type === "other" && document.name ? document.name : t.types[document.type];

export function stateLabel(state: ExpiryState, lang: Locale, t: Text): string {
  const s = t.documents.state;
  switch (state.kind) {
    case "expired":
      return pluralize(lang, state.days, s.expired);
    case "expiring":
      return state.days === 0 ? s.expiringToday : pluralize(lang, state.days, s.expiring);
    case "valid":
      return s.valid;
    case "none":
      return t.documents.noExpiry;
  }
}
