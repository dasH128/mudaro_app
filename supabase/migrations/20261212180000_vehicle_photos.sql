-- Fotos del vehículo (RF-73 foto principal, RF-74 fotos del estado; RNF-01, RNF-05, RNF-08).
-- Plan: docs/plan-vehicle-photos.md (F1: las dos, decidido el 12/12/2026).
--
-- Una sola tabla para los dos usos: la foto principal es una de las fotos, marcada desde vehicles.main_photo_id.
-- Solo los administradores leen y escriben (F3: qué ve el operario se decide con su app). Las fotos llegan
-- comprimidas desde el navegador (1600 px, JPEG) y las sube el servidor, como las de los trabajos.

-- =====================================================================
-- Tabla
-- =====================================================================

create table public.vehicle_photos (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  vehicle_id uuid not null,
  -- Ruta en el bucket vehicle-photos: <company_id>/<vehicle_id>/<archivo>.
  file_path text not null,
  -- Cuándo se hizo la foto (lo que se ve en la ficha); por defecto, hoy en Lisboa.
  taken_on date not null default (now() at time zone 'Europe/Lisbon')::date
    check (taken_on between date '2000-01-01' and date '2100-12-31'),
  note text check (note is null or length(btrim(note)) between 1 and 300),
  created_by uuid references public.company_users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (vehicle_id, company_id) references public.vehicles (id, company_id) on delete cascade,
  check (file_path like company_id::text || '/' || vehicle_id::text || '/%'),
  -- Destino de la clave de vehicles.main_photo_id: la foto principal es del mismo vehículo.
  unique (vehicle_id, id)
);

create index vehicle_photos_vehicle_taken_idx on public.vehicle_photos (vehicle_id, taken_on desc);

-- Foto principal: sustituye al icono en la frota. Al borrar la foto, el vehículo vuelve al icono.
alter table public.vehicles add column main_photo_id uuid;
alter table public.vehicles
  add constraint vehicles_main_photo_fkey
  foreign key (id, main_photo_id) references public.vehicle_photos (vehicle_id, id)
  on delete set null (main_photo_id);

alter table public.vehicle_photos enable row level security;

-- Solo lectura desde la app: las escrituras pasan por las funciones de abajo.
revoke all on public.vehicle_photos from anon, authenticated;
grant select on public.vehicle_photos to authenticated;

create policy "administrators read their company vehicle photos"
on public.vehicle_photos for select
to authenticated
using (company_id = (select public.current_company_id()) and (select public.is_company_administrator()));

-- =====================================================================
-- Storage: bucket privado vehicle-photos (RNF-05)
-- =====================================================================

-- Solo imágenes, hasta 5 MB (el límite de job-evidence, por el tamaño máximo de las Server Actions).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vehicle-photos', 'vehicle-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- `objects.name` va cualificado: dentro de la subconsulta sobre vehicles, `name` sería vehicles.name
-- (el fallo corregido en 20261212160000_fix_vehicle_documents_upload_policy).
create policy "administrators read their company vehicle photos files"
on storage.objects for select to authenticated
using (
  bucket_id = 'vehicle-photos'
  and (storage.foldername(objects.name))[1] = (select public.current_company_id())::text
  and (select public.is_company_administrator())
);

create policy "administrators upload their company vehicle photos files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'vehicle-photos'
  and (storage.foldername(objects.name))[1] = (select public.current_company_id())::text
  and (select public.is_company_administrator())
  and exists (
    select 1 from public.vehicles v
    where v.id::text = (storage.foldername(objects.name))[2]
      and v.company_id = (select public.current_company_id())
  )
);

create policy "administrators delete their company vehicle photos files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'vehicle-photos'
  and (storage.foldername(objects.name))[1] = (select public.current_company_id())::text
  and (select public.is_company_administrator())
);

-- =====================================================================
-- Funciones del administrador
-- =====================================================================

-- Añade una o varias fotos ya subidas, con la misma fecha y nota. Con p_main, la primera pasa a ser la principal.
-- Devuelve los ids en el orden de p_file_paths. Un solo evento en audit_log por envío.
-- Errores: 42501 sin permiso; P0002 vehículo de otra empresa o inexistente; 22023 o 23514 datos no válidos.
create or replace function public.add_vehicle_photos(
  p_vehicle_id uuid,
  p_file_paths text[],
  p_taken_on date,
  p_note text,
  p_main boolean
)
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_company_id uuid := (select public.current_company_id());
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_taken_on date := coalesce(p_taken_on, (now() at time zone 'Europe/Lisbon')::date);
  v_actor_name text;
  v_path text;
  v_id uuid;
  v_ids uuid[] := '{}';
begin
  if v_user_id is null or v_company_id is null or not (select public.is_company_administrator()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- Hasta 10 por envío, como las fotos de los trabajos
  if coalesce(cardinality(p_file_paths), 0) not between 1 and 10 then
    raise exception 'invalid photos' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(p_file_paths) as path
    where path is null or path not like v_company_id::text || '/' || p_vehicle_id::text || '/%'
  ) then
    raise exception 'invalid file path' using errcode = '22023';
  end if;

  perform 1 from public.vehicles where id = p_vehicle_id and company_id = v_company_id for update;
  if not found then
    raise exception 'vehicle not found' using errcode = 'P0002';
  end if;

  -- En el orden recibido: con p_main, la primera es la principal
  foreach v_path in array p_file_paths loop
    insert into public.vehicle_photos (company_id, vehicle_id, file_path, taken_on, note, created_by)
    values (v_company_id, p_vehicle_id, v_path, v_taken_on, v_note, v_user_id)
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;

  if coalesce(p_main, false) then
    update public.vehicles set main_photo_id = v_ids[1] where id = p_vehicle_id;
  end if;

  select name into v_actor_name from public.company_users where id = v_user_id;

  insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id, data)
  values (
    v_user_id, 'company', v_company_id, 'vehicle_photos_added', 'vehicle', p_vehicle_id::text,
    jsonb_build_object('by', v_actor_name, 'count', cardinality(v_ids), 'takenOn', v_taken_on, 'main', coalesce(p_main, false))
  );

  return query select unnest(v_ids);
end;
$$;

revoke all on function public.add_vehicle_photos(uuid, text[], date, text, boolean) from public, anon;
grant execute on function public.add_vehicle_photos(uuid, text[], date, text, boolean) to authenticated;

-- Elige la foto principal del vehículo; p_photo_id null la quita (la foto sigue en la ficha).
-- Si no cambia nada no deja evento. Errores: 42501; P0002 vehículo o foto de otra empresa, de otro vehículo o inexistente.
create or replace function public.set_vehicle_main_photo(p_vehicle_id uuid, p_photo_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_company_id uuid := (select public.current_company_id());
  v_actor_name text;
  v_old uuid;
begin
  if v_user_id is null or v_company_id is null or not (select public.is_company_administrator()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select main_photo_id into v_old
  from public.vehicles
  where id = p_vehicle_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'vehicle not found' using errcode = 'P0002';
  end if;

  if p_photo_id is not null then
    perform 1 from public.vehicle_photos where id = p_photo_id and vehicle_id = p_vehicle_id and company_id = v_company_id;
    if not found then
      raise exception 'photo not found' using errcode = 'P0002';
    end if;
  end if;

  if v_old is not distinct from p_photo_id then
    return;
  end if;

  update public.vehicles set main_photo_id = p_photo_id where id = p_vehicle_id;

  select name into v_actor_name from public.company_users where id = v_user_id;

  insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id, data)
  values (
    v_user_id, 'company', v_company_id, 'vehicle_main_photo_changed', 'vehicle', p_vehicle_id::text,
    jsonb_build_object('by', v_actor_name, 'removed', p_photo_id is null)
  );
end;
$$;

revoke all on function public.set_vehicle_main_photo(uuid, uuid) from public, anon;
grant execute on function public.set_vehicle_main_photo(uuid, uuid) to authenticated;

-- Elimina una foto y devuelve la ruta de su fichero para que la app lo borre del bucket. Si era la principal,
-- el vehículo vuelve al icono (la clave pone main_photo_id a null). Errores: 42501; P0002 foto de otra empresa o inexistente.
create or replace function public.delete_vehicle_photo(p_photo_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_company_id uuid := (select public.current_company_id());
  v_actor_name text;
  v_old public.vehicle_photos%rowtype;
  v_was_main boolean;
begin
  if v_user_id is null or v_company_id is null or not (select public.is_company_administrator()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select exists (select 1 from public.vehicles where main_photo_id = p_photo_id and company_id = v_company_id) into v_was_main;

  delete from public.vehicle_photos
  where id = p_photo_id and company_id = v_company_id
  returning * into v_old;
  if not found then
    raise exception 'photo not found' using errcode = 'P0002';
  end if;

  select name into v_actor_name from public.company_users where id = v_user_id;

  insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id, data)
  values (
    v_user_id, 'company', v_company_id, 'vehicle_photo_deleted', 'vehicle', v_old.vehicle_id::text,
    jsonb_build_object('by', v_actor_name, 'takenOn', v_old.taken_on, 'wasMain', v_was_main)
  );

  return v_old.file_path;
end;
$$;

revoke all on function public.delete_vehicle_photo(uuid) from public, anon;
grant execute on function public.delete_vehicle_photo(uuid) to authenticated;
