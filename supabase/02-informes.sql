-- =====================================================================
-- KAIREA CONTENT · Informes mensuales de rendimiento (ejecutar una vez)
-- Kairea sube los informes; el cliente los ve y descarga solo los suyos.
-- =====================================================================

create table if not exists public.client_reports (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  period date not null,               -- primer día del mes del informe
  title text not null,
  path text not null,
  name text not null,
  mime text,
  size bigint,
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists client_reports_client_period on public.client_reports (client_id, period desc);

grant select, insert, update, delete on public.client_reports to authenticated;
revoke all on public.client_reports from anon;
alter table public.client_reports enable row level security;

create policy reports_select on public.client_reports for select to authenticated
  using (public.can_access(client_id));
create policy reports_staff_insert on public.client_reports for insert to authenticated
  with check (public.is_staff() and public.can_access(client_id) and uploaded_by = auth.uid());
create policy reports_staff_update on public.client_reports for update to authenticated
  using (public.is_staff() and public.can_access(client_id)) with check (public.is_staff() and public.can_access(client_id));
create policy reports_staff_delete on public.client_reports for delete to authenticated
  using (public.is_staff() and public.can_access(client_id));

insert into storage.buckets (id, name, public) values ('client-reports', 'client-reports', false)
on conflict (id) do nothing;

create policy "reports read" on storage.objects for select to authenticated
  using (bucket_id = 'client-reports' and public.can_access(public.folder_client(name)));
create policy "reports staff insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'client-reports' and public.is_staff() and public.can_access(public.folder_client(name)));
create policy "reports staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'client-reports' and public.is_staff() and public.can_access(public.folder_client(name)));
