import type { Metadata } from "next";
import { lang } from "next/root-params";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { hasLocale } from "@/app/i18n/config";
import { requireCompanySession } from "@/features/auth/application/require-session";
import { getDictionary } from "@/app/i18n/get-dictionary";
import { pluralize } from "@/app/i18n/interpolate";
import { todayLisbon } from "@/app/lib/format";
import {
  DEFAULT_FILTER,
  DEFAULT_SORT,
  DEFAULT_VIEW,
  arrangeFleet,
  countByFilter,
  fleetAlerts,
  isFilter,
  isSort,
  isView,
  summarize,
} from "@/features/fleet/domain/fleet";
import { getFleetOverview } from "@/features/fleet/infrastructure/fleet.repo";
import { getVehicleDocumentUrls } from "@/features/fleet/infrastructure/vehicle-documents.repo";
import { FleetAlertsSection } from "@/features/fleet/presentation/components/fleet-alerts";
import { FleetCards } from "@/features/fleet/presentation/components/fleet-cards";
import { FleetEmpty } from "@/features/fleet/presentation/components/fleet-empty";
import { FleetHeader } from "@/features/fleet/presentation/components/fleet-header";
import { FleetTable } from "@/features/fleet/presentation/components/fleet-table";
import { FleetToolbar } from "@/features/fleet/presentation/components/fleet-toolbar";
import { VehiclePanel } from "@/features/fleet/presentation/components/vehicle-panel";
import { fleetHref } from "@/features/fleet/presentation/fleet-href";

export async function generateMetadata(): Promise<Metadata> {
  const dict = await getDictionary();
  return { title: dict.metadata.fleetTitle };
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function FleetPage({ searchParams }: PageProps<"/[lang]/fleet">) {
  const locale = await lang();
  if (!hasLocale(locale)) notFound();
  const session = await requireCompanySession(locale);
  // Solo el administrador ve el coste por km (RNF-03); además vehicle_costs solo le deja leerlo a él.
  const canSeeCost = session.role === "administrator";

  const t = (await getDictionary()).app.fleet;

  const params = await searchParams;
  const filterParam = first(params.filter);
  const sortParam = first(params.sort);
  const viewParam = first(params.view);
  const filter = isFilter(filterParam) ? filterParam : DEFAULT_FILTER;
  const sort = isSort(sortParam) ? sortParam : DEFAULT_SORT;
  const view = isView(viewParam) ? viewParam : DEFAULT_VIEW;
  const q = first(params.q)?.trim() ?? "";

  // "Parado há 23 dias", los trabajos de hoy y el gráfico de la semana dependen de hoy
  await connection();
  const today = todayLisbon();
  // Las fotos del vehículo abierto se firman todas (tira del panel); del resto, solo la principal
  const { vehicles, metrics } = await getFleetOverview({ includeCost: canSeeCost, signPhotosOf: first(params.vehicle) });

  // Primer uso: la empresa aún no tiene ningún vehículo (ni activo ni inactivo)
  if (vehicles.length === 0) return <FleetEmpty lang={locale} t={t} />;

  const arranged = arrangeFleet(vehicles, { filter, q, sort }, today);

  // El vehículo abierto sigue visible aunque el filtro lo excluya: se añade al final, como en el diseño
  const requested = first(params.vehicle);
  const opened = vehicles.find((v) => v.id === requested);
  const order = opened && !arranged.all.includes(opened) ? [...arranged.all, opened] : arranged.all;
  const index = opened ? order.indexOf(opened) : -1;
  // Enlaces firmados (10 minutos) solo de los ficheros del vehículo abierto, y solo para el administrador (RF-70).
  const documentUrls = opened && canSeeCost ? await getVehicleDocumentUrls(opened.id) : {};

  const base = { filter, q, sort, view };
  const hrefFor = (position: number) => fleetHref(locale, { ...base, vehicle: order[(position + order.length) % order.length]?.id });
  const emptyMessage = q !== "" ? t.table.emptySearch : t.table.emptyFilter;

  return (
    <>
      <FleetHeader lang={locale} t={t} summary={summarize(vehicles)} />
      <FleetAlertsSection lang={locale} t={t} alerts={fleetAlerts(vehicles, metrics, today)} showCost={canSeeCost} />
      <FleetToolbar
        lang={locale}
        t={t}
        filter={filter}
        q={q}
        sort={sort}
        view={view}
        vehicle={opened?.id}
        counts={countByFilter(vehicles, today)}
      />

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
          {view === "list" ? (
            <FleetTable
              lang={locale}
              t={t}
              active={arranged.active}
              inactive={arranged.inactive}
              selectedId={opened?.id}
              params={base}
              today={today}
              compact={opened !== undefined}
              canEdit={canSeeCost}
              emptyMessage={emptyMessage}
            />
          ) : (
            <FleetCards
              lang={locale}
              t={t}
              vehicles={arranged.all}
              selectedId={opened?.id}
              params={base}
              today={today}
              emptyMessage={emptyMessage}
            />
          )}
          <p className="sr-only" aria-live="polite">
            {pluralize(locale, arranged.all.length, t.resultsCount)}
          </p>
        </div>

        {opened ? (
          <VehiclePanel
            lang={locale}
            t={t}
            vehicle={opened}
            today={today}
            position={index + 1}
            total={order.length}
            previousHref={hrefFor(index - 1)}
            nextHref={hrefFor(index + 1)}
            closeHref={fleetHref(locale, base)}
            showCost={canSeeCost}
            documentUrls={documentUrls}
          />
        ) : null}
      </div>
    </>
  );
}
