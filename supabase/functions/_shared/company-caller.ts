import { createClient } from "npm:@supabase/supabase-js@2.118.0";

/**
 * Comprueba que quien llama es administrador activo de una empresa activa: JWT válido, is_company_administrator()
 * y current_company_id(). Usa el JWT del llamante, así que las dos comprobaciones las hace la propia base de datos.
 * La empresa sale de la sesión, nunca del cuerpo de la petición.
 * Devuelve el id del usuario y el de su empresa, o null si no cumple.
 */
export async function requireCompanyAdministratorCaller(
  request: Request,
): Promise<{ id: string; companyId: string } | null> {
  const authorization = request.headers.get("Authorization");
  if (!authorization) return null;

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return null;

  const { data: isAdministrator, error: roleError } = await supabase.rpc("is_company_administrator");
  if (roleError || isAdministrator !== true) return null;

  const { data: companyId, error: companyError } = await supabase.rpc("current_company_id");
  if (companyError || typeof companyId !== "string") return null;

  return { id: userData.user.id, companyId };
}
