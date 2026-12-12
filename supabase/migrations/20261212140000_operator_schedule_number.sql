-- App del operario · Agenda/Hoy: número de orden en la tarjeta (RF-49).
--
-- La tarjeta de Hoy pasa a ser la misma que la del Historial, que muestra el número de orden
-- (MD-XXXX, shipments.number). operator_schedule no lo exponía; la base interna
-- operator_assigned_jobs ya lo trae, así que solo se añade a la tabla de retorno. Cambiar el tipo
-- de retorno exige drop + create (create or replace no basta); la lógica es la misma de
-- 20261211001000: recorte a hoy en Lisboa, rango máximo 62 días, 42501 sin persona vinculada,
-- sin cancelados, orden por inicio e id, y ningún precio.

drop function if exists public.operator_schedule(timestamptz, timestamptz);

create function public.operator_schedule(
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  id uuid,
  number integer,
  client_name text,
  origin text,
  destination text,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  status public.job_status,
  team_names text[],
  vehicle_names text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
#variable_conflict use_column
declare
  v_company_id uuid := (select public.current_company_id());
  v_crew_member_id uuid := (select public.current_crew_member_id());
  v_today_start timestamptz := date_trunc('day', now() at time zone 'Europe/Lisbon') at time zone 'Europe/Lisbon';
  v_from timestamptz;
begin
  if v_company_id is null or v_crew_member_id is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '62 days' then
    raise exception 'invalid range' using errcode = '22023';
  end if;

  v_from := greatest(p_from, v_today_start);

  return query
  select
    a.job_id,
    a.number,
    a.client_name,
    a.origin,
    a.destination,
    a.scheduled_start,
    a.scheduled_end,
    a.status,
    a.team_names,
    a.vehicle_names
  from public.operator_assigned_jobs(v_company_id, v_crew_member_id) a
  where a.status <> 'cancelled'
    and a.scheduled_start >= v_from
    and a.scheduled_start < p_to
  order by a.scheduled_start asc, a.job_id asc;
end;
$fn$;

revoke execute on function public.operator_schedule(timestamptz, timestamptz) from public, anon;
grant execute on function public.operator_schedule(timestamptz, timestamptz) to authenticated;
