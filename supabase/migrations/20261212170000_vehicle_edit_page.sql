-- Página de edición del vehículo (docs/plan-vehicle-edit-page.md, decisiones E1 a E3 del 12/12/2026).
-- "Guardar alterações" envía nombre, tipo, capacidad, carga, coste y disponibilidad juntos, y se guardan en una
-- sola transacción: o todo o nada. El nombre pasa a ser editable (E2); la matrícula sigue sin editarse.
-- Reutiliza update_vehicle_data y set_vehicle_active, que comprueban sesión y rol y dejan sus eventos.

create or replace function public.update_vehicle(
  p_vehicle_id uuid,
  p_name text,
  p_type public.vehicle_type,
  p_capacity_m3 numeric,
  p_max_load_kg integer,
  p_cost_per_km_cents integer,
  p_active boolean,
  p_reason public.vehicle_inactive_reason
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
  v_old_name text;
  -- Sin nombre, la frota muestra la matrícula (como en create_vehicle)
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if v_user_id is null or v_company_id is null or not (select public.is_company_administrator()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select name into v_old_name
  from public.vehicles
  where id = p_vehicle_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'vehicle not found' using errcode = 'P0002';
  end if;

  -- El límite de 60 caracteres lo comprueba la restricción de la tabla (23514)
  if v_old_name is distinct from v_name then
    update public.vehicles set name = v_name where id = p_vehicle_id;

    select name into v_actor_name from public.company_users where id = v_user_id;

    insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id, data)
    values (
      v_user_id, 'company', v_company_id, 'vehicle_renamed', 'vehicle', p_vehicle_id::text,
      jsonb_build_object('from', v_old_name, 'to', v_name, 'by', v_actor_name)
    );
  end if;

  perform public.update_vehicle_data(p_vehicle_id, p_type, p_capacity_m3, p_max_load_kg, p_cost_per_km_cents);
  perform public.set_vehicle_active(p_vehicle_id, p_active, p_reason);
end;
$$;

revoke all on function public.update_vehicle(
  uuid, text, public.vehicle_type, numeric, integer, integer, boolean, public.vehicle_inactive_reason
) from public, anon;
grant execute on function public.update_vehicle(
  uuid, text, public.vehicle_type, numeric, integer, integer, boolean, public.vehicle_inactive_reason
) to authenticated;
