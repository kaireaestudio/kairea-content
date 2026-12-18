-- Kairea Content · 04: carpetas en Archivos, subida por ambos lados y datos del servicio en la ficha.
-- Se puede ejecutar más de una vez sin romper nada.

-- 1) Servicio contratado (lo ven Kairea y el cliente; solo lo edita el admin: la política
--    clients_admin_update ya limita la edición a admin y clients_select deja verlo al cliente).
alter table public.clients
  add column if not exists service_name    text,
  add column if not exists service_period  text,
  add column if not exists service_start   date,
  add column if not exists service_end     date,
  add column if not exists service_details text;

-- 2) Carpetas por cliente
create table if not exists public.client_folders (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists client_folders_client on public.client_folders (client_id);
alter table public.client_folders enable row level security;

drop policy if exists folders_select on public.client_folders;
drop policy if exists folders_insert on public.client_folders;
drop policy if exists folders_update on public.client_folders;
drop policy if exists folders_delete on public.client_folders;
create policy folders_select on public.client_folders for select to authenticated using (public.can_access(client_id));
create policy folders_insert on public.client_folders for insert to authenticated
  with check (public.can_access(client_id) and created_by = auth.uid());
create policy folders_update on public.client_folders for update to authenticated
  using (public.can_access(client_id) and (public.is_staff() or created_by = auth.uid()))
  with check (public.can_access(client_id));
create policy folders_delete on public.client_folders for delete to authenticated
  using (public.can_access(client_id) and (public.is_staff() or created_by = auth.uid()));
grant select, insert, update, delete on public.client_folders to authenticated;

-- 3) Archivos: carpeta y quién lo sube (Kairea o cliente)
alter table public.client_files
  add column if not exists folder_id uuid references public.client_folders (id) on delete set null,
  add column if not exists from_kairea boolean not null default false;

drop policy if exists files_insert on public.client_files;
create policy files_insert on public.client_files for insert to authenticated
  with check (public.can_access(client_id) and uploaded_by = auth.uid()
              and seen_by_kairea = public.is_staff() and from_kairea = public.is_staff());

-- 4) Mover un archivo a una carpeta (o a "sin carpeta"): lo pueden hacer Kairea y el cliente
create or replace function public.move_client_file(p_file uuid, p_folder uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_client uuid;
begin
  select client_id into v_client from public.client_files where id = p_file;
  if v_client is null or not public.can_access(v_client) then
    raise exception 'No autorizado';
  end if;
  if p_folder is not null and not exists (select 1 from public.client_folders f where f.id = p_folder and f.client_id = v_client) then
    raise exception 'Carpeta no válida';
  end if;
  update public.client_files set folder_id = p_folder where id = p_file;
end $$;
revoke execute on function public.move_client_file(uuid, uuid) from public, anon;
grant execute on function public.move_client_file(uuid, uuid) to authenticated;
