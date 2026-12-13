import type { Metadata } from "next";
import { lang } from "next/root-params";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { hasLocale } from "@/app/i18n/config";
import { getDictionary } from "@/app/i18n/get-dictionary";
import { todayLisbon } from "@/app/lib/format";
import { requireCompanySession } from "@/features/auth/application/require-session";
import { getFleetOverview } from "@/features/fleet/infrastructure/fleet.repo";
import { getVehicleDocumentUrls } from "@/features/fleet/infrastructure/vehicle-documents.repo";
import { EditVehicleForm } from "@/features/fleet/presentation/components/edit-vehicle-form";

export async function generateMetadata(): Promise<Metadata> {
  const dict = await getDictionary();
  return { title: dict.metadata.fleetEditTitle };
}

// Página de edición del vehículo (docs/plan-vehicle-edit-page.md). Solo los administradores entran en el panel
// (requireCompanySession), así que ven el coste por km y los documentos (RNF-03, RF-70). Un vehículo de otra
// empresa no lo devuelve RLS y se trata como inexistente. Las fotos del vehículo llegan con su enlace firmado.
export default async function EditVehiclePage({ params }: PageProps<"/[lang]/fleet/[id]/edit">) {
  const locale = await lang();
  if (!hasLocale(locale)) notFound();
  await requireCompanySession(locale);

  const { id } = await params;
  const { vehicles } = await getFleetOverview({ includeCost: true, signPhotosOf: id });
  const vehicle = vehicles.find((v) => v.id === id);
  if (!vehicle) notFound();

  const [documentUrls, dict] = await Promise.all([getVehicleDocumentUrls(vehicle.id), getDictionary()]);
  await connection();
  const today = todayLisbon();
  const t = dict.app.fleet;

  return (
    // Solo los textos que usa la página: el resto del diccionario no viaja al cliente
    <EditVehicleForm
      lang={locale}
      t={{
        fleetTitle: t.title,
        new: t.new,
        edit: t.edit,
        documents: t.panel.documents,
        deactivation: t.panel.deactivation,
        formErrors: t.panel.data.formErrors,
        documentTypes: t.documentTypes,
        status: t.status,
      }}
      vehicle={vehicle}
      documentUrls={documentUrls}
      today={today}
    />
  );
}
