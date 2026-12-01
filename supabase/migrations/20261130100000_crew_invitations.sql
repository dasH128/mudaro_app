-- Invitar a una persona del equipo a la app del operario (RF-03).
--
-- Piloto: una cuenta pertenece a una sola empresa (company_users.id es el id de Auth). Si una persona cambia de empresa,
-- la nueva usa otro email. Soportar varias empresas por persona es una decisión posterior (architecture-system.md).
--
-- Qué hace esta migración:
--   1. invitations.crew_member_id: a qué persona del equipo pertenece la invitación (vínculo explícito, no por email).
--   2. Una sola invitación pendiente por persona.
--   3. accept_invitation(): al aceptar, vincula la cuenta con la persona (crew_members.user_id).
--   4. create_crew_invitation(): crea la invitación. Solo la llama la Edge Function invite-crew-member (service_role).
--   5. Los administradores leen las invitaciones de su empresa (para mostrar "convite pendente").
--   6. set_crew_member_active(): dar de baja a una persona desactiva también su cuenta, y reactivarla la restaura.

-- 1. Vínculo con la persona. La clave compuesta impide invitar a una persona de otra empresa.
--    Con crew_member_id nulo (invitaciones de administrador) la clave compuesta no se comprueba.
alter table public.invitations
  add column crew_member_id uuid,
  add constraint invitations_crew_member_fkey
    foreign key (company_id, crew_member_id) references public.crew_members (company_id, id) on delete cascade,
  add constraint invitations_crew_member_role_check
    check (crew_member_id is null or role = 'operator');

-- 2. Reenviar revoca la anterior antes de crear la siguiente, así que nunca hay dos vivas para la misma persona.
create unique index invitations_pending_crew_member_idx
on public.invitations (crew_member_id)
where crew_member_id is not null and accepted_at is null and revoked_at is null;

-- 3. Aceptar la invitación (RF-03, RF-65, RNF-08). Sustituye a la de 20261101100000.
-- Cambios respecto a la versión anterior: si la invitación trae crew_member_id, la misma transacción rellena
-- crew_members.user_id, de modo que la persona conserva su historial y sus asignaciones. Si la persona ya no se puede
-- vincular (inactiva o con otra cuenta), no se crea nada y la invitación sigue sin consumir (devuelve null).
create or replace function public.accept_invitation()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_email text := lower(coalesce((select auth.jwt() ->> 'email'), ''));
  v_company_id uuid;
  v_invitation public.invitations;
  v_crew_member_id uuid;
begin
  if v_user_id is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- Idempotente: si la persona ya es usuaria de una empresa, no hay nada que aceptar.
  select company_id into v_company_id from public.company_users where id = v_user_id;
  if found then
    return v_company_id;
  end if;

  select * into v_invitation
  from public.invitations
  where lower(email) = v_email
    and accepted_at is null
    and revoked_at is null
    and expires_at > now()
  order by created_at desc
  limit 1
  for update;

  -- Sin invitación vigente (caducada, revocada o inexistente).
  if not found then
    return null;
  end if;

  -- Invitación de operario: la persona del equipo tiene que seguir activa y sin cuenta.
  if v_invitation.crew_member_id is not null then
    select id into v_crew_member_id
    from public.crew_members
    where id = v_invitation.crew_member_id
      and company_id = v_invitation.company_id
      and active
      and user_id is null
    for update;

    if not found then
      return null;
    end if;
  end if;

  insert into public.company_users (id, company_id, role, name, phone)
  values (v_user_id, v_invitation.company_id, v_invitation.role, v_invitation.name, v_invitation.phone);

  update public.invitations set accepted_at = now() where id = v_invitation.id;

  -- company_users ya existe, así que la clave foránea de crew_members.user_id se cumple.
  if v_crew_member_id is not null then
    update public.crew_members set user_id = v_user_id where id = v_crew_member_id;

    insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id)
    values (v_user_id, 'company', v_invitation.company_id, 'crew_member_linked', 'crew_member', v_crew_member_id::text);
  end if;

  insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id)
  values (v_user_id, 'company', v_invitation.company_id, 'invitation_accepted', 'invitation', v_invitation.id::text);

  return v_invitation.company_id;
end;
$$;

revoke all on function public.accept_invitation() from public, anon;
grant execute on function public.accept_invitation() to authenticated;

-- 4. Crea la invitación de una persona del equipo. La llama la Edge Function invite-crew-member con la clave de
-- servicio, después de comprobar que quien invita es administrador de la empresa. Aun así se vuelve a comprobar aquí.
-- Los errores salen como excepción con un código en el mensaje, que la función traduce a su respuesta:
--   not_allowed, company_deactivated, crew_member_not_found, crew_member_inactive, already_has_account,
--   invalid_email, email_in_use, email_pending_elsewhere.
-- Devuelve el id de la invitación, el nombre de la persona y el de la empresa (para el email).
create or replace function public.create_crew_invitation(
  p_company_id uuid,
  p_crew_member_id uuid,
  p_email text,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_actor_name text;
  v_company_name text;
  v_crew public.crew_members;
  v_invitation_id uuid;
begin
  -- Quien invita es un administrador activo de esa empresa.
  select name into v_actor_name
  from public.company_users
  where id = p_actor_id and company_id = p_company_id and role = 'administrator' and active;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select name into v_company_name from public.companies where id = p_company_id and deactivated_at is null;
  if not found then
    raise exception 'company_deactivated';
  end if;

  select * into v_crew from public.crew_members where id = p_crew_member_id and company_id = p_company_id for update;
  if not found then
    raise exception 'crew_member_not_found' using errcode = 'P0002';
  end if;
  if not v_crew.active then
    raise exception 'crew_member_inactive';
  end if;
  if v_crew.user_id is not null then
    raise exception 'already_has_account';
  end if;

  if length(v_email) not between 3 and 254 or v_email !~ '^[^@\s]+@[^@\s]+$' then
    raise exception 'invalid_email';
  end if;

  -- El email ya es de una cuenta: de una empresa (esta u otra) o de alguien con la cuenta confirmada (plataforma).
  -- En el piloto una cuenta es de una sola empresa: la persona que cambia de empresa usa otro email.
  if exists (
    select 1
    from auth.users u
    where lower(u.email) = v_email
      and (u.email_confirmed_at is not null or exists (select 1 from public.company_users cu where cu.id = u.id))
  ) then
    raise exception 'email_in_use';
  end if;

  -- Invitación viva de ese email que no es la de esta persona (otra empresa, otra persona o un administrador).
  -- Si no, aceptaría la más reciente y la persona podría entrar en la empresa equivocada.
  if exists (
    select 1
    from public.invitations i
    where lower(i.email) = v_email
      and i.accepted_at is null
      and i.revoked_at is null
      and i.expires_at > now()
      and i.crew_member_id is distinct from p_crew_member_id
  ) then
    raise exception 'email_pending_elsewhere';
  end if;

  -- "Reenviar" o cambiar de email: la anterior de esta persona deja de valer.
  update public.invitations
  set revoked_at = now()
  where crew_member_id = p_crew_member_id and accepted_at is null and revoked_at is null;

  insert into public.invitations (company_id, email, name, role, phone, crew_member_id)
  values (p_company_id, v_email, v_crew.name, 'operator', v_crew.phone, p_crew_member_id)
  returning id into v_invitation_id;

  insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id, data)
  values (
    p_actor_id, 'company', p_company_id, 'crew_invitation_created', 'crew_member', p_crew_member_id::text,
    jsonb_build_object('by', v_actor_name, 'invitationId', v_invitation_id)
  );

  return jsonb_build_object('invitation_id', v_invitation_id, 'name', v_crew.name, 'company_name', v_company_name);
end;
$$;

revoke all on function public.create_crew_invitation(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.create_crew_invitation(uuid, uuid, text, uuid) to service_role;

-- 5. Los administradores leen las invitaciones de su empresa. Solo lectura: las escrituras pasan por funciones.
create policy "administrators read their company invitations"
on public.invitations for select
to authenticated
using (company_id = (select public.current_company_id()) and (select public.is_company_administrator()));

-- 6. Activar o desactivar una persona del equipo. Sustituye a la de 20261120200000.
-- Cambios respecto a la versión anterior: si la persona tiene cuenta de operario, desactivarla desactiva también la
-- cuenta (RF-04: no puede entrar) y revoca su invitación pendiente; reactivarla restaura la cuenta. Nunca toca la
-- cuenta de un administrador. Todo el efecto sobre la cuenta vive aquí, en un solo sitio.
create or replace function public.set_crew_member_active(
  p_id uuid,
  p_active boolean,
  p_reason public.crew_inactive_reason
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_company_id uuid := (select public.current_company_id());
  v_actor_name text;
  v_was_active boolean;
  v_account_id uuid;
  v_account_changed boolean := false;
begin
  if v_user_id is null or v_company_id is null or not (select public.is_company_administrator()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_active is null or (not p_active and p_reason is null) then
    raise exception 'missing value' using errcode = '22023';
  end if;

  select active, user_id into v_was_active, v_account_id
  from public.crew_members
  where id = p_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'crew member not found' using errcode = 'P0002';
  end if;

  if v_was_active = p_active then
    return;
  end if;

  select name into v_actor_name from public.company_users where id = v_user_id;

  update public.crew_members
  set active = p_active,
      inactive_reason = case when p_active then null else p_reason end,
      inactive_since = case when p_active then null else (now() at time zone 'Europe/Lisbon')::date end,
      inactive_by = case when p_active then null else v_user_id end
  where id = p_id;

  if v_account_id is not null then
    update public.company_users
    set active = p_active
    where id = v_account_id and company_id = v_company_id and role = 'operator' and active is distinct from p_active;
    v_account_changed := found;
  end if;

  if not p_active then
    update public.invitations
    set revoked_at = now()
    where crew_member_id = p_id and accepted_at is null and revoked_at is null;
  end if;

  insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id, data)
  values (
    v_user_id, 'company', v_company_id,
    case when p_active then 'crew_member_reactivated' else 'crew_member_deactivated' end,
    'crew_member', p_id::text,
    case when p_active then jsonb_build_object('by', v_actor_name, 'accountChanged', v_account_changed)
         else jsonb_build_object('by', v_actor_name, 'reason', p_reason, 'accountChanged', v_account_changed) end
  );
end;
$$;

revoke all on function public.set_crew_member_active(uuid, boolean, public.crew_inactive_reason) from public, anon;
grant execute on function public.set_crew_member_active(uuid, boolean, public.crew_inactive_reason) to authenticated;
