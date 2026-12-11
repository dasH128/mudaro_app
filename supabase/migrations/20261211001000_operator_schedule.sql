-- App del operario · Agenda de trabajos (RF-49, RNF-03). Pendientes 2 y 3 de docs/mobile-guideline.md.
--
-- La Agenda muestra el mes actual y los meses futuros, nunca días anteriores a hoy (hora de Lisboa):
-- lo ya pasado pertenece al Historial. Como en el Historial, el operario no lee las tablas directamente
-- (la RLS filtra filas, no columnas, y jobs.quote_id llevaría a precios): lee solo por esta función
-- security definer, que devuelve los campos mínimos de la tarjeta y ningún precio.
--
-- Errores: 42501 sin permiso (sin sesión, cuenta o empresa desactivada, o cuenta sin persona del equipo);
-- 22023 rango nulo, invertido o de más de 62 días.

-- =====================================================================
-- Base común: trabajos asignados a una persona del equipo
-- =====================================================================

-- Uso interno: no se concede a authenticated. Es la base del Historial (operator_done_jobs, que filtra
-- por estado) y de la Agenda (operator_schedule, que filtra por rango). Origen y destino salen de la
-- versión del inventario con la que se calculó el orçamento del trabajo (primer y último hueco del
-- pedido por sort_order), igual que la Agenda del panel. all_addresses junta todas las direcciones para
-- la búsqueda del Historial.
create or replace function public.operator_assigned_jobs(p_company_id uuid, p_crew_member_id uuid)
returns table (
  job_id uuid,
  number integer,
  client_name text,
  origin text,
  destination text,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  status public.job_status,
  team_names text[],
  vehicle_names text[],
  incident_count integer,
  all_addresses text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    j.id,
    s.number,
    c.name,
    o.address,
    d.address,
    j.scheduled_start,
    j.scheduled_end,
    j.status,
    coalesce(team.names, '{}'::text[]),
    coalesce(vehicles.names, '{}'::text[]),
    (select count(*)::integer from public.incidents i where i.job_id = j.id),
    al.addresses
  from public.jobs j
  join public.shipments s on s.id = j.shipment_id
  join public.clients c on c.id = s.client_id
  join public.quotes q on q.id = j.quote_id
  left join lateral (
    select ia.address
    from public.addresses a
    left join public.inventory_addresses ia on ia.address_id = a.id and ia.inventory_id = q.inventory_id
    where a.order_id = s.order_id
    order by a.sort_order asc
    limit 1
  ) o on true
  left join lateral (
    select ia.address
    from public.addresses a
    left join public.inventory_addresses ia on ia.address_id = a.id and ia.inventory_id = q.inventory_id
    where a.order_id = s.order_id
    order by a.sort_order desc
    limit 1
  ) d on true
  left join lateral (
    select string_agg(ia.address, ' ') as addresses
    from public.inventory_addresses ia
    where ia.inventory_id = q.inventory_id
  ) al on true
  left join lateral (
    select array_agg(cm.name order by a.is_lead desc, cm.name) as names
    from public.assignments a
    join public.crew_members cm on cm.id = a.crew_member_id
    where a.job_id = j.id
      and a.crew_member_id is not null
  ) team on true
  left join lateral (
    select array_agg(coalesce(v.name, v.plate) order by v.plate) as names
    from public.assignments a
    join public.vehicles v on v.id = a.vehicle_id
    where a.job_id = j.id
      and a.vehicle_id is not null
  ) vehicles on true
  where j.company_id = p_company_id
    and exists (
      select 1
      from public.assignments asg
      where asg.job_id = j.id
        and asg.crew_member_id = p_crew_member_id
    );
$$;

revoke execute on function public.operator_assigned_jobs(uuid, uuid) from public, anon, authenticated;

-- El Historial pasa a apoyarse en la base común, con el mismo resultado de siempre: solo entregados o
-- cerrados. Se redefine aquí porque la migración del Historial ya está aplicada y no se edita.
create or replace function public.operator_done_jobs(p_company_id uuid, p_crew_member_id uuid)
returns table (
  job_id uuid,
  number integer,
  client_name text,
  origin text,
  destination text,
  scheduled_start timestamptz,
  status public.job_status,
  incident_count integer,
  all_addresses text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    a.job_id,
    a.number,
    a.client_name,
    a.origin,
    a.destination,
    a.scheduled_start,
    a.status,
    a.incident_count,
    a.all_addresses
  from public.operator_assigned_jobs(p_company_id, p_crew_member_id) a
  where a.status in ('delivered', 'closed');
$$;

revoke execute on function public.operator_done_jobs(uuid, uuid) from public, anon, authenticated;

-- =====================================================================
-- Agenda: trabajos del operario en un rango
-- =====================================================================

-- Una llamada por mes visible. La app manda el rango en UTC (el mes de Lisboa convertido, p_to
-- exclusivo) y agrupa por día de Lisboa; los puntos del calendario salen de esa agrupación, sin
-- conteos del servidor. El rango se recorta al inicio de hoy en Lisboa: aunque la app pida desde el
-- día 1 del mes actual, ningún trabajo anterior a hoy llega al dispositivo. Los cancelados no salen
-- (cancel_job además borra sus asignaciones). Orden: por inicio y, si coinciden, por id.
create or replace function public.operator_schedule(
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  id uuid,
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
as $$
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
$$;

revoke execute on function public.operator_schedule(timestamptz, timestamptz) from public, anon;
grant execute on function public.operator_schedule(timestamptz, timestamptz) to authenticated;
