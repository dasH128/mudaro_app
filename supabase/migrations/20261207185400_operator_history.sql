-- App del operario · Historial de trabajos (RF-49, RNF-03, RNF-05). Pendientes 2 y 3 de docs/mobile-guideline.md.
--
-- El operario ve los trabajos entregados o cerrados en los que estuvo asignado (assignments a su crew_member) y
-- nada más. No se le abren las tablas con políticas RLS: la RLS filtra filas, no columnas, y tablas como incidents
-- (extra_amount_cents) o jobs (quote_id) llevarían al dispositivo datos de precio. Por eso lee solo a través de
-- estas funciones security definer, que devuelven únicamente campos sin precio.
--
-- Errores: 42501 sin permiso (sin sesión, cuenta o empresa desactivada, o cuenta sin persona del equipo);
-- 22023 parámetros fuera de los límites; P0002 trabajo inexistente, de otra empresa o no asignado a quien llama.

-- =====================================================================
-- Índice: "mis trabajos" se busca por persona del equipo
-- =====================================================================

create index if not exists assignments_crew_member_id_idx
on public.assignments (crew_member_id)
where crew_member_id is not null;

-- =====================================================================
-- Persona del equipo de quien llama
-- =====================================================================

-- La persona del equipo vinculada a la cuenta de la sesión (accept_invitation rellena crew_members.user_id), o null.
-- current_company_id() ya devuelve null si la cuenta o la empresa están desactivadas.
create or replace function public.current_crew_member_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cm.id
  from public.crew_members cm
  where cm.user_id = (select auth.uid())
    and cm.company_id = (select public.current_company_id());
$$;

revoke execute on function public.current_crew_member_id() from public, anon;
grant execute on function public.current_crew_member_id() to authenticated;

-- =====================================================================
-- Base común: trabajos hechos de una persona del equipo
-- =====================================================================

-- Uso interno: no se concede a authenticated. Origen y destino salen de la versión del inventario con la que se
-- calculó el orçamento del trabajo (primer y último hueco del pedido por sort_order), igual que la Agenda del panel.
-- all_addresses junta todas las direcciones para la búsqueda.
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
    j.id,
    s.number,
    c.name,
    o.address,
    d.address,
    j.scheduled_start,
    j.status,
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
  where j.company_id = p_company_id
    and j.status in ('delivered', 'closed')
    and exists (
      select 1
      from public.assignments asg
      where asg.job_id = j.id
        and asg.crew_member_id = p_crew_member_id
    );
$$;

revoke execute on function public.operator_done_jobs(uuid, uuid) from public, anon, authenticated;

-- =====================================================================
-- 1. Lista del historial, por páginas
-- =====================================================================

-- Del más nuevo al más antiguo. Paginación por cursor (scheduled_start, id) del último trabajo recibido, para no
-- duplicar ni saltar filas si entra un trabajo mientras se pagina. p_from acota la ventana reciente (la decide la app
-- en hora de Lisboa); null = sin límite. Para saber si hay más, la app pide una fila más de las que muestra.
create or replace function public.operator_history(
  p_from timestamptz default null,
  p_before_start timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 20
)
returns table (
  id uuid,
  number integer,
  client_name text,
  origin text,
  destination text,
  scheduled_start timestamptz,
  status public.job_status,
  incident_count integer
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
begin
  if v_company_id is null or v_crew_member_id is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;

  -- El cursor va completo o no va.
  if (p_before_start is null) <> (p_before_id is null) then
    raise exception 'invalid cursor' using errcode = '22023';
  end if;

  return query
  select h.job_id, h.number, h.client_name, h.origin, h.destination, h.scheduled_start, h.status, h.incident_count
  from public.operator_done_jobs(v_company_id, v_crew_member_id) h
  where (p_from is null or h.scheduled_start >= p_from)
    and (p_before_start is null or (h.scheduled_start, h.job_id) < (p_before_start, p_before_id))
  order by h.scheduled_start desc, h.job_id desc
  limit p_limit;
end;
$$;

revoke execute on function public.operator_history(timestamptz, timestamptz, uuid, integer) from public, anon;
grant execute on function public.operator_history(timestamptz, timestamptz, uuid, integer) to authenticated;

-- =====================================================================
-- 2. Búsqueda en todo el historial
-- =====================================================================

-- Por nombre del cliente o por cualquier dirección del trabajo (contiene, sin distinguir mayúsculas), o por número
-- exacto: "MD-0821", "md0821", "0821" y "821" buscan el envío 821. Sin ventana: todo lo que hizo la persona.
create or replace function public.operator_history_search(p_query text, p_limit integer default 30)
returns table (
  id uuid,
  number integer,
  client_name text,
  origin text,
  destination text,
  scheduled_start timestamptz,
  status public.job_status,
  incident_count integer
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
  v_query text := btrim(coalesce(p_query, ''));
  v_pattern text;
  v_number integer;
begin
  if v_company_id is null or v_crew_member_id is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if length(v_query) < 2 or length(v_query) > 100 then
    raise exception 'invalid query' using errcode = '22023';
  end if;

  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;

  -- % y _ del texto se buscan tal cual, no como comodines.
  v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  if v_query ~* '^(md-?)?[0-9]{1,9}$' then
    v_number := regexp_replace(v_query, '[^0-9]', '', 'g')::integer;
  end if;

  return query
  select h.job_id, h.number, h.client_name, h.origin, h.destination, h.scheduled_start, h.status, h.incident_count
  from public.operator_done_jobs(v_company_id, v_crew_member_id) h
  where h.client_name ilike v_pattern
     or h.all_addresses ilike v_pattern
     or h.number = v_number
  order by h.scheduled_start desc, h.job_id desc
  limit p_limit;
end;
$$;

revoke execute on function public.operator_history_search(text, integer) from public, anon;
grant execute on function public.operator_history_search(text, integer) to authenticated;

-- =====================================================================
-- 3. Ficha de un trabajo del historial, en solo lectura
-- =====================================================================

-- Un objeto JSON con los datos de la lista y además: actas de recogida y entrega (quién firmó y cuándo), número de
-- fotos por momento, incidencias (sin importe), compañeros (sin quien llama, el jefe primero), vehículos y los datos
-- reales del cierre. Sin rutas de ficheros: las fotos y firmas se pedirán con URL firmada cuando haga falta (RNF-05).
create or replace function public.operator_history_job(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_company_id uuid := (select public.current_company_id());
  v_crew_member_id uuid := (select public.current_crew_member_id());
  v_job record;
  v_result jsonb;
begin
  if v_company_id is null or v_crew_member_id is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into v_job
  from public.operator_done_jobs(v_company_id, v_crew_member_id) h
  where h.job_id = p_job_id;

  if not found then
    raise exception 'job not found' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'id', v_job.job_id,
    'number', v_job.number,
    'client_name', v_job.client_name,
    'origin', v_job.origin,
    'destination', v_job.destination,
    'scheduled_start', v_job.scheduled_start,
    'status', v_job.status,
    'incident_count', v_job.incident_count,
    'actual_hours', j.actual_hours,
    'actual_km', j.actual_km,
    'closed_at', j.closed_at,
    'pickup', (
      select jsonb_build_object('signer_name', hr.signer_name, 'signed_at', hr.signed_at)
      from public.handover_records hr
      where hr.job_id = j.id and hr.moment = 'pickup'
    ),
    'delivery', (
      select jsonb_build_object('signer_name', hr.signer_name, 'signed_at', hr.signed_at)
      from public.handover_records hr
      where hr.job_id = j.id and hr.moment = 'delivery'
    ),
    'photos', (
      select jsonb_build_object(
        'pickup', count(*) filter (where e.moment = 'pickup'),
        'delivery', count(*) filter (where e.moment = 'delivery'),
        'incident', count(*) filter (where e.moment = 'incident')
      )
      from public.evidence e
      where e.job_id = j.id
    ),
    'incidents', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'type', i.type,
          'description', i.description,
          'occurred_at', i.occurred_at,
          'status', i.status
        )
        order by i.occurred_at
      )
      from public.incidents i
      where i.job_id = j.id
    ), '[]'::jsonb),
    'teammates', coalesce((
      select jsonb_agg(cm.name order by a.is_lead desc, cm.name)
      from public.assignments a
      join public.crew_members cm on cm.id = a.crew_member_id
      where a.job_id = j.id
        and a.crew_member_id <> v_crew_member_id
    ), '[]'::jsonb),
    'vehicles', coalesce((
      select jsonb_agg(
        jsonb_build_object('name', v.name, 'plate', v.plate, 'type', v.type)
        order by v.plate
      )
      from public.assignments a
      join public.vehicles v on v.id = a.vehicle_id
      where a.job_id = j.id
    ), '[]'::jsonb)
  )
  into v_result
  from public.jobs j
  where j.id = p_job_id;

  return v_result;
end;
$$;

revoke execute on function public.operator_history_job(uuid) from public, anon;
grant execute on function public.operator_history_job(uuid) to authenticated;
