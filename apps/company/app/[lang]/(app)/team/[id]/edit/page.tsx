import type { Metadata } from "next";
import { lang } from "next/root-params";
import { notFound } from "next/navigation";

import { hasLocale } from "@/app/i18n/config";
import { getDictionary } from "@/app/i18n/get-dictionary";
import { requireCompanySession } from "@/features/auth/application/require-session";
import { getTeamOverview } from "@/features/team/infrastructure/team.repo";
import { EditCrewForm } from "@/features/team/presentation/components/edit-crew-form";

export async function generateMetadata(): Promise<Metadata> {
  const dict = await getDictionary();
  return { title: dict.metadata.teamEditTitle };
}

// Página de edición de la persona (docs/plan-crew-edit-page.md). Solo los administradores entran
// (requireCompanySession) y RLS de crew_members solo les deja leer; una persona de otra empresa no se devuelve y se
// trata como inexistente.
export default async function EditCrewPage({ params }: PageProps<"/[lang]/team/[id]/edit">) {
  const locale = await lang();
  if (!hasLocale(locale)) notFound();
  const session = await requireCompanySession(locale);

  const { id } = await params;
  const { people } = await getTeamOverview({ userId: session.userId });
  const person = people.find((p) => p.id === id);
  if (!person || person.kind !== "member") notFound();

  const t = (await getDictionary()).app.team;

  return (
    // Solo los textos que usa la página: el resto del diccionario no viaja al cliente
    <EditCrewForm
      lang={locale}
      t={{
        teamTitle: t.title,
        edit: t.edit,
        newPerson: { phoneHint: t.newPerson.phoneHint, positionHint: t.newPerson.positionHint },
        panel: {
          on: t.panel.on,
          off: t.panel.off,
          deactivate: t.panel.deactivate,
          activate: t.panel.activate,
          deactivation: t.panel.deactivation,
          data: t.panel.data,
          errors: t.panel.errors,
        },
        positions: t.positions,
      }}
      member={person}
    />
  );
}
