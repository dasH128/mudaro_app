-- Foto de la persona del equipo (RF-76; RNF-01, RNF-04, RNF-05, RNF-08).
-- Plan: docs/plan-crew-edit-page.md (T2: solo el equipo, T6: el operario ve la suya en la app móvil).
--
-- Una sola foto por persona: es una columna de crew_members, sin tabla aparte. La sube, la cambia y la quita el
-- administrador desde la página de edición. El operario solo lee la suya, y por dos puertas distintas porque una foto
-- son dos cosas con reglas separadas:
--   - la fila: no lee crew_members (la RLS filtra filas, no columnas, y vería los teléfonos de sus compañeros), sino que
--     llama a operator_profile(), una función security definer que devuelve solo su nombre, función y ruta de la foto;
--   - el fichero: una política de lectura sobre storage.objects limitada a la carpeta de su propia persona.
-- Las fotos llegan comprimidas desde el navegador (512 px, JPEG) y las sube el servidor, como las de vehículos.

-- =====================================================================
-- Columna
-- =====================================================================

-- Ruta en el bucket crew-photos: <company_id>/<crew_member_id>/<archivo>. Nula: sin foto, se ven las iniciales.
alter table public.crew_members add column photo_path text;
alter table public.crew_members
  add constraint crew_members_photo_path_check
  check (photo_path is null or photo_path like company_id::text || '/' || id::text || '/%');

-- =====================================================================
-- Storage: bucket privado crew-photos (RNF-05)
-- =====================================================================

-- Solo imágenes, hasta 5 MB (el mismo tope que vehicle-photos, por el tamaño máximo de las Server Actions).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('crew-photos', 'crew-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- `objects.name` va cualificado: dentro de la subconsulta sobre crew_members, `name` sería crew_members.name
-- (el fallo corregido en 20261212160000_fix_vehicle_documents_upload_policy).
create policy "administrators read their company crew photos files"
on storage.objects for select to authenticated
using (
  bucket_id = 'crew-photos'
  and (storage.foldername(objects.name))[1] = (select public.current_company_id())::text
  and (select public.is_company_administrator())
);

-- El operario lee solo el fichero de su propia persona: segunda carpeta de la ruta = su crew_member_id.
-- current_crew_member_id() es nulo sin persona vinculada o con la cuenta o la empresa desactivadas, y entonces no coincide.
create policy "operators read their own crew photo file"
on storage.objects for select to authenticated
using (
  bucket_id = 'crew-photos'
  and (storage.foldername(objects.name))[1] = (select public.current_company_id())::text
  and (storage.foldername(objects.name))[2] = (select public.current_crew_member_id())::text
);

create policy "administrators upload their company crew photos files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'crew-photos'
  and (storage.foldername(objects.name))[1] = (select public.current_company_id())::text
  and (select public.is_company_administrator())
  and exists (
    select 1 from public.crew_members cm
    where cm.id::text = (storage.foldername(objects.name))[2]
      and cm.company_id = (select public.current_company_id())
  )
);

create policy "administrators delete their company crew photos files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'crew-photos'
  and (storage.foldername(objects.name))[1] = (select public.current_company_id())::text
  and (select public.is_company_administrator())
);

-- =====================================================================
-- Funciones
-- =====================================================================

-- Pone, cambia o quita (p_file_path nulo) la foto de una persona del equipo. Solo el administrador.
-- Devuelve la ruta del fichero anterior para que la app lo borre del bucket, o nulo si no había o no cambió nada.
-- Deja el evento crew_member_photo_changed en audit_log (con `removed` si se quitó).
-- Errores: 42501 sin permiso; P0002 persona de otra empresa o inexistente; 22023 ruta que no es de esa persona.
create or replace function public.set_crew_member_photo(p_id uuid, p_file_path text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_company_id uuid := (select public.current_company_id());
  v_actor_name text;
  v_old text;
begin
  if v_user_id is null or v_company_id is null or not (select public.is_company_administrator()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_file_path is not null and p_file_path not like v_company_id::text || '/' || p_id::text || '/%' then
    raise exception 'invalid file path' using errcode = '22023';
  end if;

  select photo_path into v_old
  from public.crew_members
  where id = p_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'crew member not found' using errcode = 'P0002';
  end if;

  -- Misma ruta: nada que hacer, y no se devuelve la anterior para que el fichero vigente no se borre
  if v_old is not distinct from p_file_path then
    return null;
  end if;

  update public.crew_members set photo_path = p_file_path where id = p_id;

  select name into v_actor_name from public.company_users where id = v_user_id;

  insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id, data)
  values (
    v_user_id, 'company', v_company_id, 'crew_member_photo_changed', 'crew_member', p_id::text,
    jsonb_build_object('by', v_actor_name, 'removed', p_file_path is null)
  );

  return v_old;
end;
$$;

revoke all on function public.set_crew_member_photo(uuid, text) from public, anon;
grant execute on function public.set_crew_member_photo(uuid, text) to authenticated;

-- Perfil de quien llama en la app del operario: nombre, función y ruta de su foto. No se concede select sobre
-- crew_members al operario; como operator_history y operator_schedule, lee solo por esta función security definer.
-- Errores: 42501 sin sesión, con la cuenta o la empresa desactivadas, o con una cuenta sin persona del equipo.
create or replace function public.operator_profile()
returns table (name text, "position" public.crew_position, photo_path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_crew_member_id uuid := (select public.current_crew_member_id());
begin
  if v_crew_member_id is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
  select cm.name, cm.position, cm.photo_path
  from public.crew_members cm
  where cm.id = v_crew_member_id;
end;
$$;

revoke all on function public.operator_profile() from public, anon;
grant execute on function public.operator_profile() to authenticated;
