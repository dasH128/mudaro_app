-- Corrige la política de subida del bucket vehicle-documents (20261212150000_vehicle_documents).
--
-- Dentro de la subconsulta sobre public.vehicles, `name` se resolvía a vehicles.name (el nombre del vehículo) y no a
-- storage.objects.name (la ruta del fichero), así que ninguna subida pasaba la política (42501). Se cualifica la
-- columna con la tabla de la política. Encontrado en la prueba B6 de docs/test-plan-vehicle-documents.md.

drop policy if exists "administrators upload their company vehicle documents files" on storage.objects;

create policy "administrators upload their company vehicle documents files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'vehicle-documents'
  and (storage.foldername(objects.name))[1] = (select public.current_company_id())::text
  and (select public.is_company_administrator())
  and exists (
    select 1 from public.vehicles v
    where v.id::text = (storage.foldername(objects.name))[2]
      and v.company_id = (select public.current_company_id())
  )
);
