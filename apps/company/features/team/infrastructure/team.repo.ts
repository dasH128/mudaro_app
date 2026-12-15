import "server-only";

import { createSupabaseServerClient } from "@mudaro/supabase/server";

import {
  INACTIVE_REASONS,
  POSITIONS,
  type Admin,
  type CrewData,
  type InactiveReason,
  type InviteChange,
  type Member,
  type MemberAccount,
  type MemberChange,
  type Position,
  type TeamEvent,
  type TeamOverview,
} from "../domain/types";

// Única puerta de entrada a los datos del equipo: las páginas importan de aquí.
// Las personas del equipo son `crew_members` (paso 6.0b): las gestiona el administrador. Pueden tener cuenta en la app del
// operario (RF-03): `user_id` vinculado, o un convite pendiente en `invitations`. RLS por company_id y solo administradores (RNF-01).

type Options = {
  /** Usuario de la sesión, para marcar "Tu" entre los administradores. */
  userId: string;
};

type AuditData = {
  by?: string;
  withoutPhone?: boolean;
  from?: unknown;
  to?: unknown;
  reason?: unknown;
  removed?: boolean;
};

const CREW_COLUMNS =
  "id, name, phone, position, photo_path, active, user_id, inactive_reason, inactive_since, inactive_user:company_users!crew_members_inactive_by_fkey(name)";

/** aaaa-mm-dd de Lisboa a partir de un instante. */
function lisbonDay(instant: string): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Lisbon" }).format(new Date(instant));
}

const isPosition = (value: unknown): value is Position => POSITIONS.some((p) => p === value);
const isReason = (value: unknown): value is InactiveReason => INACTIVE_REASONS.some((r) => r === value);
const textOrNull = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

/** Convierte un evento de audit_log en un cambio del histórico. Las acciones desconocidas se ignoran. */
function changeOf(action: string, data: AuditData): MemberChange | InviteChange | null {
  switch (action) {
    case "crew_member_created":
      return { kind: "added", withoutPhone: data.withoutPhone === true };
    case "crew_member_renamed":
      return { kind: "renamed", from: String(data.from ?? ""), to: String(data.to ?? "") };
    case "crew_member_phone_changed":
      return { kind: "phone-changed", from: textOrNull(data.from), to: textOrNull(data.to) };
    case "crew_member_position_changed":
      return isPosition(data.from) && isPosition(data.to) ? { kind: "position-changed", from: data.from, to: data.to } : null;
    case "crew_member_deactivated":
      return isReason(data.reason) ? { kind: "deactivated", reason: data.reason } : null;
    case "crew_member_reactivated":
      return { kind: "reactivated" };
    case "crew_member_photo_changed":
      return { kind: "photo-changed", removed: data.removed === true };
    case "crew_member_linked":
      return { kind: "accepted", withoutPhone: false };
    case "crew_invitation_sent":
      return { kind: "invite-sent", channel: "email" };
    case "crew_invitation_link_generated":
      return { kind: "invite-link-copied" };
    default:
      return null;
  }
}

/** Personas y administradores de la empresa de la sesión. */
export async function getTeamOverview({ userId }: Options): Promise<TeamOverview> {
  const supabase = await createSupabaseServerClient();

  const [crewResult, adminsResult, auditResult, invitationsResult] = await Promise.all([
    supabase.from("crew_members").select(CREW_COLUMNS).order("created_at", { ascending: true }),
    supabase.from("company_users").select("id, name").eq("role", "administrator").eq("active", true).order("created_at"),
    supabase
      .from("audit_log")
      .select("id, entity_id, action, occurred_at, data")
      .eq("entity", "crew_member")
      .order("occurred_at", { ascending: false }),
    // Convites de operarios aún vivos: ni aceptados, ni revocados, ni caducados. Los lee RLS solo a administradores.
    supabase
      .from("invitations")
      .select("crew_member_id, email, sent_at, created_at, expires_at")
      .not("crew_member_id", "is", null)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
  ]);

  if (crewResult.error) throw new Error(`team: no se pudieron leer las personas (${crewResult.error.code})`);
  if (adminsResult.error) throw new Error(`team: no se pudieron leer los administradores (${adminsResult.error.code})`);
  if (invitationsResult.error) throw new Error(`team: no se pudieron leer los convites (${invitationsResult.error.code})`);

  // Convite vigente por persona (el más reciente: la base solo deja uno vivo por persona)
  const invitations = new Map<string, Extract<MemberAccount, { status: "invited" }>>();
  for (const row of invitationsResult.data) {
    if (!row.crew_member_id || invitations.has(row.crew_member_id)) continue;
    invitations.set(row.crew_member_id, {
      status: "invited",
      email: row.email,
      channel: row.sent_at ? "email" : "link",
      sentOn: lisbonDay(row.sent_at ?? row.created_at),
      expiresOn: lisbonDay(row.expires_at),
    });
  }

  // Histórico por persona, del más reciente al más antiguo
  const history = new Map<string, TeamEvent[]>();
  for (const row of auditResult.data ?? []) {
    const data = (row.data ?? {}) as AuditData;
    const change = changeOf(row.action, data);
    if (!change) continue;
    const event = { ...change, id: String(row.id), at: lisbonDay(row.occurred_at), by: data.by ?? "" } as TeamEvent;
    history.set(row.entity_id, [...(history.get(row.entity_id) ?? []), event]);
  }

  // Fotos: un solo viaje a Storage para todas las personas que la tienen
  const photoUrls = await signCrewPhotoPaths(crewResult.data.flatMap((row) => (row.photo_path ? [row.photo_path] : [])));

  const people: Member[] = crewResult.data.map((row) => {
    const invitation = invitations.get(row.id);
    const account: MemberAccount = row.user_id ? { status: "active" } : (invitation ?? { status: "none" });
    return {
      kind: "member",
      id: row.id,
      name: row.name,
      position: row.position,
      phone: row.phone,
      // Solo el del convite pendiente: con la cuenta creada el email vive en Auth y el panel no lo lee
      email: account.status === "invited" ? account.email : null,
      account,
      photoUrl: row.photo_path ? (photoUrls.get(row.photo_path) ?? null) : null,
      // TODO(app del operario): el último acceso saldrá de Auth cuando exista la app
      lastAccess: null,
      active: row.active,
      inactive:
        !row.active && row.inactive_reason && row.inactive_since
          ? { reason: row.inactive_reason, since: row.inactive_since, by: row.inactive_user?.name ?? "" }
          : undefined,
      // TODO(paso 6.1): estado en directo, trabajos, semana y números de 30 días salen de las asignaciones.
      live: { kind: "free" },
      lastWorkOn: null,
      jobs: [],
      weekHours: [0, 0, 0, 0, 0, 0, 0],
      stats30d: { jobs: 0, hours: 0, incidents: 0 },
      history: history.get(row.id) ?? [],
    };
  });

  const admins: Admin[] = adminsResult.data.map((row) => ({
    id: row.id,
    name: row.name,
    email: null,
    you: row.id === userId,
    lastAccess: null,
  }));

  // TODO(paso 6.2): faltan personas en una mudança según las asignaciones.
  return { people, admins, metrics: { understaffed: null } };
}

export type CreateCrewResult = { ok: true; id: string } | { ok: false; error: "failed" };
export type EditCrewResult = { ok: true } | { ok: false; error: "notFound" | "failed" };

function editResult(error: { code?: string } | null): EditCrewResult {
  if (!error) return { ok: true };
  if (error.code === "P0002") return { ok: false, error: "notFound" };
  // 23514: un valor fuera de las restricciones de la tabla. zod ya los comprueba, así que llegar aquí es un fallo.
  console.error(`team: no se pudo editar la persona (${error.code ?? "sin código"})`);
  return { ok: false, error: "failed" };
}

/** Da de alta una persona con `create_crew_member` (valida sesión y rol en la base de datos). */
export async function createCrewMember(data: CrewData): Promise<CreateCrewResult> {
  const supabase = await createSupabaseServerClient();
  const { data: id, error } = await supabase.rpc("create_crew_member", {
    p_name: data.name,
    p_phone: data.phone ?? "",
    p_position: data.position,
  });
  if (error || !id) {
    console.error(`team: no se pudo crear la persona (${error?.code ?? "sin id"})`);
    return { ok: false, error: "failed" };
  }
  return { ok: true, id };
}

/** Guarda nombre, teléfono y función con `update_crew_member`. */
export async function updateCrewMember(id: string, data: CrewData): Promise<EditCrewResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_crew_member", {
    p_id: id,
    p_name: data.name,
    p_phone: data.phone ?? "",
    p_position: data.position,
  });
  return editResult(error);
}

/** Activa o desactiva la persona con `set_crew_member_active`. Desactivar exige motivo. */
export async function setCrewMemberActive(id: string, active: boolean, reason: InactiveReason | null): Promise<EditCrewResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_crew_member_active", {
    p_id: id,
    p_active: active,
    // Al activar no hay motivo; el generador de tipos marca el argumento como no nulo.
    p_reason: reason as InactiveReason,
  });
  return editResult(error);
}

export type InviteCrewResult = { ok: true; link: string | null } | { ok: false; code: string };

/** Código de error que devuelve la Edge Function en el cuerpo de la respuesta. */
async function functionErrorCode(error: unknown): Promise<string> {
  const response = (error as { context?: Response }).context;
  const body = (await response?.json().catch(() => null)) as { code?: string } | null;
  return body?.code ?? "unknown";
}

/**
 * Invita a la persona a la app del operario (RF-03) con la Edge Function `invite-crew-member`, con la sesión del
 * administrador (nunca la clave de servicio). `email` envía el convite; `link` devuelve el enlace para copiarlo, que no
 * se guarda en ningún sitio.
 */
export async function inviteCrewMember(crewId: string, email: string, mode: "email" | "link"): Promise<InviteCrewResult> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.functions.invoke<{ invitationId: string; link?: string }>("invite-crew-member", {
    body: { crewMemberId: crewId, email, mode },
  });
  if (error) return { ok: false, code: await functionErrorCode(error) };
  if (!data) return { ok: false, code: "unknown" };
  return { ok: true, link: data.link ?? null };
}

// Foto de la persona (RF-76). Los ficheros van al bucket privado crew-photos, ruta <company_id>/<crew_member_id>/<archivo>,
// y se ven con enlaces firmados de 10 minutos (RNF-05). Se escribe con la sesión del administrador: la RLS, las políticas
// del bucket y `set_crew_member_photo` vuelven a comprobar empresa y rol.

const PHOTO_BUCKET = "crew-photos";
const SIGNED_URL_SECONDS = 600;
const PHOTO_EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Enlaces firmados por ruta del fichero, en una sola llamada. Las rutas que no se pudieron firmar no salen. */
async function signCrewPhotoPaths(paths: string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error) console.error(`team: no se pudieron firmar las fotos (${error.message})`);
  return new Map((data ?? []).flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : [])));
}

export type CrewPhotoResult<T = void> = { ok: true; value: T } | { ok: false; error: "notFound" | "invalid" | "upload" | "failed" };

/** Borra ficheros del bucket: el de la foto anterior, o el recién subido si el guardado falló. */
export async function removeCrewPhotoFiles(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(paths);
  if (error) console.error(`team: no se pudieron borrar fotos del equipo (${error.message})`);
}

/** Sube la foto a la carpeta de la persona. Devuelve su ruta. */
export async function uploadCrewPhotoFile(companyId: string, crewId: string, file: File): Promise<CrewPhotoResult<string>> {
  const extension = PHOTO_EXTENSIONS[file.type];
  if (!extension) return { ok: false, error: "invalid" };
  const supabase = await createSupabaseServerClient();
  const path = `${companyId}/${crewId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) {
    console.error(`team: no se pudo subir la foto de la persona (${error.message})`);
    return { ok: false, error: "upload" };
  }
  return { ok: true, value: path };
}

/**
 * Pone, cambia o quita (`filePath` nulo) la foto con `set_crew_member_photo`. Devuelve la ruta del fichero anterior, para
 * borrarlo del bucket, o `null` si no había o no cambió nada.
 */
export async function setCrewMemberPhoto(crewId: string, filePath: string | null): Promise<CrewPhotoResult<string | null>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("set_crew_member_photo", {
    p_id: crewId,
    // Quitar la foto es null; el generador de tipos marca el argumento como no nulo.
    p_file_path: filePath as string,
  });
  if (error) {
    if (error.code === "P0002") return { ok: false, error: "notFound" };
    if (error.code === "22023") return { ok: false, error: "invalid" };
    console.error(`team: la base rechazó la foto (${error.code ?? "sin código"})`);
    return { ok: false, error: "failed" };
  }
  return { ok: true, value: data };
}
