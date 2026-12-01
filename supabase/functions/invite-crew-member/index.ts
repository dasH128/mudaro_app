import { z } from "npm:zod@4.6.7";

import { requireCompanyAdministratorCaller } from "../_shared/company-caller.ts";
import { generateInviteLink, sendInvitationEmail } from "../_shared/invitation.ts";
import { createServiceClient } from "../_shared/platform-caller.ts";

// RF-03: el administrador invita a una persona de su equipo a la app del operario. Dos modos:
//   email: Auth genera el enlace y Resend lo envía.
//   link:  Auth genera el enlace y se devuelve para copiarlo (WhatsApp), sin enviar nada.
// Pasa el JWT del administrador (verificación de JWT activa). La empresa sale de su sesión, no del cuerpo.
// Las reglas (persona activa y sin cuenta, email libre) las aplica create_crew_invitation en una transacción.
// El enlace no se guarda en la base: solo existe en esta respuesta o en el email.

const PAYLOAD = z.object({
  crewMemberId: z.uuid(),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  mode: z.enum(["email", "link"]),
});

// Códigos que lanza create_crew_invitation (en el mensaje de la excepción) y su respuesta HTTP.
const RPC_ERRORS: Record<string, number> = {
  not_allowed: 403,
  company_deactivated: 409,
  crew_member_not_found: 404,
  crew_member_inactive: 409,
  already_has_account: 409,
  invalid_email: 400,
  email_in_use: 409,
  email_pending_elsewhere: 409,
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ code: "method_not_allowed" }, 405);

  const caller = await requireCompanyAdministratorCaller(request);
  if (!caller) return json({ code: "unauthorized" }, 401);

  const parsed = PAYLOAD.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ code: "invalid_input" }, 400);
  const { crewMemberId, email, mode } = parsed.data;

  const supabase = createServiceClient();

  // 1. Invitación y auditoría: una sola transacción en la base de datos.
  const { data: created, error: createError } = await supabase.rpc("create_crew_invitation", {
    p_company_id: caller.companyId,
    p_crew_member_id: crewMemberId,
    p_email: email,
    p_actor_id: caller.id,
  });

  if (createError) {
    const status = RPC_ERRORS[createError.message];
    if (status) return json({ code: createError.message }, status);
    console.error("[invite-crew-member] rpc failed:", createError);
    return json({ code: "internal_error" }, 500);
  }

  const { invitation_id, name, company_name } = created as {
    invitation_id: string;
    name: string;
    company_name: string;
  };

  // 2. Enlace. Si falla, la invitación queda pendiente sin enviar: al reintentar, la base revoca esta y crea otra.
  const link = await generateInviteLink(supabase, email, name);
  if (!link) return json({ code: "invitation_failed" }, 502);

  if (mode === "email") {
    const sent = await sendInvitationEmail(email, name, link, { role: "operator", companyName: company_name });
    if (!sent) return json({ code: "email_failed" }, 502);

    // Si falla el registro, el email ya salió: se deja en el log y se responde igual.
    const { error: markError } = await supabase
      .from("invitations")
      .update({ sent_at: new Date().toISOString() })
      .eq("id", invitation_id);
    if (markError) console.error("[invite-crew-member] mark sent failed:", markError);
  }

  const { error: auditError } = await supabase.from("audit_log").insert({
    actor_id: caller.id,
    actor_type: "company",
    company_id: caller.companyId,
    action: mode === "email" ? "crew_invitation_sent" : "crew_invitation_link_generated",
    entity: "crew_member",
    entity_id: crewMemberId,
    data: { invitationId: invitation_id },
  });
  if (auditError) console.error("[invite-crew-member] audit failed:", auditError);

  return json(mode === "email" ? { invitationId: invitation_id } : { invitationId: invitation_id, link }, 200);
});
