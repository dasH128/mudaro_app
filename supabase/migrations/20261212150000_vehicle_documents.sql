-- Documentos y plazos del vehículo (RF-70, RF-71, RNF-01, RNF-03, RNF-05, RNF-08).
-- Plan: docs/plan-vehicle-documents.md (D1 a D4, decididos el 12/12/2026).
--
-- Un documento por tipo y vehículo, salvo 'other', que lleva nombre libre y puede repetirse. Renovar sustituye la
-- fecha y el fichero en la misma fila; la fecha anterior queda en audit_log. Solo los administradores leen y
-- escriben: el operario no ve los documentos. El aviso de caducidad (30 días) lo calcula la app al leer.

-- =====================================================================
-- Tipos y tabla
-- =====================================================================

-- inspection = IPO; transport_license = copia certificada del alvará o licencia del IMT; service = revisión del taller.
create type public.vehicle_document_type as enum (
  'inspection', 'insurance', 'tachograph', 'transport_license', 'service', 'other'
);

create table public.vehicle_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  vehicle_id uuid not null,
  type public.vehicle_document_type not null,
  -- Nombre libre solo para 'other' ("Carta verde", "Contrato de leasing").
  name text check (name is null or length(btrim(name)) between 1 and 60),
  -- Opcional: hay documentos sin caducidad.
  expires_on date check (expires_on is null or expires_on between date '2000-01-01' and date '2100-12-31'),
  notes text check (notes is null or length(btrim(notes)) between 1 and 500),
  -- Ruta en el bucket vehicle-documents: <company_id>/<vehicle_id>/<archivo>.
  file_path text,
  created_by uuid references public.company_users (id) on delete set null,
  updated_by uuid references public.company_users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (vehicle_id, company_id) references public.vehicles (id, company_id) on delete cascade,
  check ((type = 'other') = (name is not null)),
  check (file_path is null or file_path like company_id::text || '/' || vehicle_id::text || '/%')
);

-- Un documento vigente por tipo y vehículo (D2); 'other' puede repetirse.
create unique index vehicle_documents_vehicle_type_key
on public.vehicle_documents (vehicle_id, type)
where type <> 'other';

create index vehicle_documents_vehicle_id_idx on public.vehicle_documents (vehicle_id);
-- Para la alerta de Frota: documentos de la empresa que caducan.
create index vehicle_documents_company_expires_idx on public.vehicle_documents (company_id, expires_on)
where expires_on is not null;

create trigger vehicle_documents_set_updated_at
before update on public.vehicle_documents
for each row execute function public.set_updated_at();

alter table public.vehicle_documents enable row level security;

-- Solo lectura desde la app: las escrituras pasan por save_vehicle_document y delete_vehicle_document.
revoke all on public.vehicle_documents from anon, authenticated;
grant select on public.vehicle_documents to authenticated;

create policy "administrators read their company vehicle documents"
on public.vehicle_documents for select
to authenticated
using (company_id = (select public.current_company_id()) and (select public.is_company_administrator()));

-- =====================================================================
-- Storage: bucket privado vehicle-documents (RNF-05)
-- =====================================================================

-- PDF o foto del documento, hasta 5 MB (el mismo límite que job-evidence, por el tamaño máximo de las Server Actions).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vehicle-documents', 'vehicle-documents', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy "administrators read their company vehicle documents files"
on storage.objects for select to authenticated
using (
  bucket_id = 'vehicle-documents'
  and (storage.foldername(name))[1] = (select public.current_company_id())::text
  and (select public.is_company_administrator())
);

-- Solo en vehículos de la empresa.
create policy "administrators upload their company vehicle documents files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'vehicle-documents'
  and (storage.foldername(name))[1] = (select public.current_company_id())::text
  and (select public.is_company_administrator())
  and exists (
    select 1 from public.vehicles v
    where v.id::text = (storage.foldername(name))[2]
      and v.company_id = (select public.current_company_id())
  )
);

-- Borrar el fichero sustituido al renovar o el de un documento eliminado.
create policy "administrators delete their company vehicle documents files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'vehicle-documents'
  and (storage.foldername(name))[1] = (select public.current_company_id())::text
  and (select public.is_company_administrator())
);

-- =====================================================================
-- Funciones del administrador
-- =====================================================================

-- Crea un documento (p_document_id null) o lo actualiza. La empresa y el actor salen de la sesión.
-- p_file_path: ruta de un fichero nuevo ya subido; null mantiene el actual salvo que p_remove_file sea true.
-- Devuelve el id del documento y la ruta del fichero que deja de usarse, para que la app lo borre del bucket.
-- Errores: 42501 sin permiso; P0002 vehículo o documento de otra empresa o inexistente; 23505 ya hay un documento
-- de ese tipo en el vehículo; 22023 o 23514 datos no válidos.
create or replace function public.save_vehicle_document(
  p_vehicle_id uuid,
  p_document_id uuid,
  p_type public.vehicle_document_type,
  p_name text,
  p_expires_on date,
  p_notes text,
  p_file_path text,
  p_remove_file boolean
)
returns table (document_id uuid, replaced_file_path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_company_id uuid := (select public.current_company_id());
  v_name text := case when p_type = 'other' then nullif(btrim(coalesce(p_name, '')), '') end;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_actor_name text;
  v_old public.vehicle_documents%rowtype;
  v_file_path text;
  v_id uuid;
begin
  if v_user_id is null or v_company_id is null or not (select public.is_company_administrator()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_type is null or (p_type = 'other' and v_name is null) then
    raise exception 'missing value' using errcode = '22023';
  end if;
  if p_file_path is not null and p_file_path not like v_company_id::text || '/' || p_vehicle_id::text || '/%' then
    raise exception 'invalid file path' using errcode = '22023';
  end if;

  perform 1 from public.vehicles where id = p_vehicle_id and company_id = v_company_id;
  if not found then
    raise exception 'vehicle not found' using errcode = 'P0002';
  end if;

  select name into v_actor_name from public.company_users where id = v_user_id;

  if p_document_id is null then
    insert into public.vehicle_documents (
      company_id, vehicle_id, type, name, expires_on, notes, file_path, created_by, updated_by
    ) values (
      v_company_id, p_vehicle_id, p_type, v_name, p_expires_on, v_notes, p_file_path, v_user_id, v_user_id
    )
    returning id into v_id;

    insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id, data)
    values (
      v_user_id, 'company', v_company_id, 'vehicle_document_added', 'vehicle', p_vehicle_id::text,
      jsonb_build_object('by', v_actor_name, 'documentType', p_type, 'name', v_name, 'expiresOn', p_expires_on)
    );

    return query select v_id, null::text;
    return;
  end if;

  select * into v_old
  from public.vehicle_documents
  where id = p_document_id and vehicle_id = p_vehicle_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'document not found' using errcode = 'P0002';
  end if;
  -- El tipo no cambia al editar: otro tipo es otro documento.
  if v_old.type is distinct from p_type then
    raise exception 'type cannot change' using errcode = '22023';
  end if;

  v_file_path := case
    when p_file_path is not null then p_file_path
    when coalesce(p_remove_file, false) then null
    else v_old.file_path
  end;

  update public.vehicle_documents
  set name = v_name, expires_on = p_expires_on, notes = v_notes, file_path = v_file_path, updated_by = v_user_id
  where id = p_document_id
    and (name, expires_on, notes, file_path) is distinct from (v_name, p_expires_on, v_notes, v_file_path);

  -- Un evento solo si cambia algo que se ve en el historial: la caducidad, el nombre o el fichero.
  if (v_old.expires_on, v_old.name, v_old.file_path) is distinct from (p_expires_on, v_name, v_file_path) then
    insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id, data)
    values (
      v_user_id, 'company', v_company_id, 'vehicle_document_updated', 'vehicle', p_vehicle_id::text,
      jsonb_build_object(
        'by', v_actor_name, 'documentType', p_type, 'name', v_name,
        'fromExpiresOn', v_old.expires_on, 'toExpiresOn', p_expires_on,
        'fileChanged', v_old.file_path is distinct from v_file_path
      )
    );
  end if;

  return query select p_document_id,
    case when v_old.file_path is distinct from v_file_path then v_old.file_path end;
end;
$$;

revoke all on function public.save_vehicle_document(uuid, uuid, public.vehicle_document_type, text, date, text, text, boolean) from public, anon;
grant execute on function public.save_vehicle_document(uuid, uuid, public.vehicle_document_type, text, date, text, text, boolean) to authenticated;

-- Elimina un documento y devuelve la ruta de su fichero para que la app lo borre del bucket.
-- Errores: 42501 sin permiso; P0002 documento de otra empresa o inexistente.
create or replace function public.delete_vehicle_document(p_document_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_company_id uuid := (select public.current_company_id());
  v_actor_name text;
  v_old public.vehicle_documents%rowtype;
begin
  if v_user_id is null or v_company_id is null or not (select public.is_company_administrator()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  delete from public.vehicle_documents
  where id = p_document_id and company_id = v_company_id
  returning * into v_old;
  if not found then
    raise exception 'document not found' using errcode = 'P0002';
  end if;

  select name into v_actor_name from public.company_users where id = v_user_id;

  insert into public.audit_log (actor_id, actor_type, company_id, action, entity, entity_id, data)
  values (
    v_user_id, 'company', v_company_id, 'vehicle_document_deleted', 'vehicle', v_old.vehicle_id::text,
    jsonb_build_object('by', v_actor_name, 'documentType', v_old.type, 'name', v_old.name, 'expiresOn', v_old.expires_on)
  );

  return v_old.file_path;
end;
$$;

revoke all on function public.delete_vehicle_document(uuid) from public, anon;
grant execute on function public.delete_vehicle_document(uuid) to authenticated;
