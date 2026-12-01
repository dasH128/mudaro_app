import type { SupabaseClient } from "npm:@supabase/supabase-js@2.118.0";

/**
 * Genera el enlace de invitación con Auth, sin enviar ningún email. Si el usuario no existe lo crea
 * (sin confirmar); si ya existe y no ha aceptado, devuelve un enlace nuevo.
 *
 * El enlace apunta a la app de empresa (`/auth/confirm?token_hash=...`), que valida el token en
 * servidor cuando la persona pulsa el botón. Así un previsualizador de correo que abra el enlace
 * no consume la invitación.
 * Devuelve null si Auth falla o si falta COMPANY_APP_URL: el detalle queda en el log y no sale hacia fuera.
 */
export async function generateInviteLink(
  supabase: SupabaseClient,
  email: string,
  name: string,
): Promise<string | null> {
  const appUrl = Deno.env.get("COMPANY_APP_URL");
  if (!appUrl) {
    console.error("[invitation] COMPANY_APP_URL is not set");
    return null;
  }

  const { data, error } = await supabase.auth.admin.generateLink({
    type: "invite",
    email,
    options: { data: { name } },
  });

  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) {
    console.error("[invitation] generateLink failed:", error);
    return null;
  }

  const url = new URL("/auth/confirm", appUrl);
  url.searchParams.set("token_hash", tokenHash);
  url.searchParams.set("type", "invite");
  return url.toString();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Quién es la persona invitada. Sin opciones, el texto es el del administrador (create-company, resend-invite). */
export type InvitationEmailOptions = { role: "administrator" | "operator"; companyName?: string };

/** Envía el convite con Resend. Devuelve false si falta configuración o si Resend rechaza el envío. */
export async function sendInvitationEmail(
  to: string,
  name: string,
  link: string,
  options: InvitationEmailOptions = { role: "administrator" },
): Promise<boolean> {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM");
  if (!apiKey || !from) {
    console.error("[invitation] RESEND_API_KEY or RESEND_FROM is not set");
    return false;
  }

  const safeName = escapeHtml(name);
  const safeLink = escapeHtml(link);

  // Frase que cambia según quién invita: la plataforma al administrador, o el administrador a su equipo.
  const reason =
    options.role === "operator"
      ? options.companyName
        ? `A empresa ${options.companyName} convidou-o a usar a app da Mudaro.`
        : "Foi convidado a usar a app da Mudaro."
      : "Foi convidado para administrar a sua empresa na Mudaro.";

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      subject: "Convite para a Mudaro",
      html: [
        `<p>Olá ${safeName},</p>`,
        `<p>${escapeHtml(reason)}</p>`,
        `<p><a href="${safeLink}">Aceitar convite</a></p>`,
        `<p>Se o botão não funcionar, copie este endereço para o navegador:<br>${safeLink}</p>`,
        "<p>Se não esperava este email, pode ignorá-lo.</p>",
      ].join("\n"),
      text: [
        `Olá ${name},`,
        "",
        reason,
        `Aceite o convite neste endereço: ${link}`,
        "",
        "Se não esperava este email, pode ignorá-lo.",
      ].join("\n"),
    }),
  });

  if (!response.ok) {
    console.error("[invitation] Resend failed:", response.status, await response.text());
    return false;
  }
  return true;
}
