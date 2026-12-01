-- Corrige create_crew_invitation (20261130100000): la empresa no tiene la columna name, el nombre comercial es trade_name.
-- La función fallaba con 42703 (column "name" does not exist) antes de crear la invitación. Una migración nueva porque la
-- anterior ya está aplicada y no se edita. El resto del cuerpo no cambia.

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

  select trade_name into v_company_name from public.companies where id = p_company_id and deactivated_at is null;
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
