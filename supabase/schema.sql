-- =====================================================================
-- KAIREA CONTENT · Esquema de base de datos
-- Pegar entero en Supabase > SQL Editor > New query > Run.
-- Se puede ejecutar una sola vez sobre un proyecto nuevo.
-- =====================================================================

-- gen_random_uuid() viene incluido en Postgres

-- ---------- Tipos ----------
create type public.app_role as enum ('admin', 'collaborator', 'client');
create type public.post_status as enum ('borrador', 'revision', 'cambios', 'aprobada', 'publicada');

-- ---------- Tablas ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  role public.app_role not null default 'client',
  created_at timestamptz not null default now()
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_name text,
  contact_email text,
  networks text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.client_members (
  client_id uuid not null references public.clients (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, user_id)
);

create table public.client_invites (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  email text not null,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Accesos a redes: el usuario aquí; la contraseña cifrada en Supabase Vault.
create table public.client_credentials (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  network text not null,
  username text,
  secret_id uuid,
  updated_at timestamptz not null default now(),
  unique (client_id, network)
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  title text not null default 'Publicación sin título',
  publish_date date not null,
  publish_time time,
  networks text[] not null default '{}',
  format text not null default 'Imagen',
  copy text not null default '',
  status public.post_status not null default 'borrador',
  approved_at timestamptz,
  approved_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index posts_client_date on public.posts (client_id, publish_date);

create table public.post_assets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  post_id uuid not null references public.posts (id) on delete cascade,
  path text not null,
  mime text,
  position int not null default 0,
  created_at timestamptz not null default now()
);

-- Comentarios e historial de cada publicación
create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  from_kairea boolean not null default false,
  kind text not null default 'comment' check (kind in ('comment', 'approve', 'changes', 'status')),
  body text,
  old_status public.post_status,
  new_status public.post_status,
  created_at timestamptz not null default now()
);

create table public.client_files (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  path text not null,
  name text not null,
  mime text,
  size bigint,
  category text,
  note text,
  uploaded_by uuid references auth.users (id) on delete set null,
  seen_by_kairea boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.client_messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  from_kairea boolean not null default false,
  body text not null,
  seen_by_kairea boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- Funciones de permisos ----------
create or replace function public.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select role in ('admin', 'collaborator') from public.profiles where id = auth.uid()), false)
$$;

-- Admin: todos los clientes. Colaborador o cliente: solo los clientes donde es miembro.
create or replace function public.can_access(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin()
    or exists (select 1 from public.client_members m where m.client_id = cid and m.user_id = auth.uid())
$$;

create or replace function public.folder_client(object_name text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return split_part(object_name, '/', 1)::uuid;
exception when others then
  return null;
end $$;

-- ---------- Triggers ----------
-- Perfil automático al crear usuario (siempre como cliente; nunca se fía del metadata)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger clients_touch before update on public.clients
  for each row execute function public.touch_updated_at();

-- Si se modifica una publicación aprobada, vuelve a revisión. Registra cambios de estado.
create or replace function public.posts_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at = now();
  if old.status = 'aprobada' and new.status = 'aprobada' and (
       new.title is distinct from old.title or new.copy is distinct from old.copy
    or new.publish_date is distinct from old.publish_date or new.publish_time is distinct from old.publish_time
    or new.networks is distinct from old.networks or new.format is distinct from old.format) then
    new.status = 'revision';
  end if;
  if new.status <> 'aprobada' and new.status <> 'publicada' then
    new.approved_at = null; new.approved_by = null;
  end if;
  return new;
end $$;
create trigger posts_bu before update on public.posts
  for each row execute function public.posts_before_update();

create or replace function public.posts_log_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status and coalesce(current_setting('kairea.review', true), '') <> '1' then
    insert into public.post_comments (client_id, post_id, author_id, from_kairea, kind, old_status, new_status)
    values (new.client_id, new.id, auth.uid(), true, 'status', old.status, new.status);
  end if;
  return new;
end $$;
create trigger posts_au after update on public.posts
  for each row execute function public.posts_log_status();

-- Al cambiar imágenes de una publicación aprobada, vuelve a revisión
create or replace function public.assets_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.posts set status = 'revision' where id = new.post_id and status = 'aprobada';
  return null;
end $$;
create trigger assets_ai after insert on public.post_assets
  for each row execute function public.assets_changed();

-- ---------- Acciones del cliente (revisión) ----------
create or replace function public.review_post(p_post uuid, p_action text, p_body text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.posts;
begin
  select * into p from public.posts where id = p_post;
  if p.id is null or not public.can_access(p.client_id) or p.status = 'borrador' then
    raise exception 'No autorizado';
  end if;
  if p_action = 'approve' then
    if p.status not in ('revision', 'cambios') then raise exception 'Esta publicación no está pendiente de aprobación'; end if;
    perform set_config('kairea.review', '1', true);
    update public.posts set status = 'aprobada', approved_at = now(), approved_by = auth.uid() where id = p_post;
    insert into public.post_comments (client_id, post_id, author_id, from_kairea, kind, body, old_status, new_status)
    values (p.client_id, p.id, auth.uid(), public.is_staff(), 'approve', nullif(trim(p_body), ''), p.status, 'aprobada');
  elsif p_action = 'changes' then
    if coalesce(trim(p_body), '') = '' then raise exception 'Escribe qué cambios necesitas'; end if;
    if p.status not in ('revision', 'aprobada') then raise exception 'Esta publicación no está en revisión'; end if;
    perform set_config('kairea.review', '1', true);
    update public.posts set status = 'cambios' where id = p_post;
    insert into public.post_comments (client_id, post_id, author_id, from_kairea, kind, body, old_status, new_status)
    values (p.client_id, p.id, auth.uid(), public.is_staff(), 'changes', trim(p_body), p.status, 'cambios');
  else
    raise exception 'Acción no válida';
  end if;
end $$;

-- ---------- Accesos cifrados (solo admin) ----------
create or replace function public.set_client_credential(p_client uuid, p_network text, p_username text, p_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if not public.is_admin() then raise exception 'No autorizado'; end if;
  insert into public.client_credentials (client_id, network, username)
  values (p_client, p_network, p_username)
  on conflict (client_id, network) do update set username = excluded.username, updated_at = now()
  returning secret_id into sid;
  if p_password is not null and p_password <> '' then
    if sid is null then
      sid := vault.create_secret(p_password, 'cred_' || p_client || '_' || p_network || '_' || gen_random_uuid(), 'Acceso red social');
      update public.client_credentials set secret_id = sid where client_id = p_client and network = p_network;
    else
      perform vault.update_secret(sid, p_password);
    end if;
  end if;
end $$;

create or replace function public.get_client_credentials(p_client uuid)
returns table (network text, username text, password text)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'No autorizado'; end if;
  return query
    select c.network, c.username, s.decrypted_secret::text
    from public.client_credentials c
    left join vault.decrypted_secrets s on s.id = c.secret_id
    where c.client_id = p_client;
end $$;

create or replace function public.delete_client_credential(p_client uuid, p_network text)
returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if not public.is_admin() then raise exception 'No autorizado'; end if;
  delete from public.client_credentials where client_id = p_client and network = p_network returning secret_id into sid;
  if sid is not null then delete from vault.secrets where id = sid; end if;
end $$;

revoke execute on function public.set_client_credential(uuid, text, text, text) from public, anon;
revoke execute on function public.get_client_credentials(uuid) from public, anon;
revoke execute on function public.delete_client_credential(uuid, text) from public, anon;
revoke execute on function public.review_post(uuid, text, text) from public, anon;
grant execute on function public.set_client_credential(uuid, text, text, text) to authenticated;
grant execute on function public.get_client_credentials(uuid) to authenticated;
grant execute on function public.delete_client_credential(uuid, text) to authenticated;
grant execute on function public.review_post(uuid, text, text) to authenticated;

-- ---------- Acceso a la API (la seguridad real la ponen las políticas RLS de abajo) ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;
grant execute on function public.my_role(), public.is_admin(), public.is_staff(), public.can_access(uuid), public.folder_client(text) to authenticated;

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.client_members enable row level security;
alter table public.client_invites enable row level security;
alter table public.client_credentials enable row level security;
alter table public.posts enable row level security;
alter table public.post_assets enable row level security;
alter table public.post_comments enable row level security;
alter table public.client_files enable row level security;
alter table public.client_messages enable row level security;

-- profiles: cada uno ve el suyo; el admin ve todos. Solo el admin cambia roles.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- clients
create policy clients_select on public.clients for select to authenticated using (public.can_access(id));
create policy clients_admin_insert on public.clients for insert to authenticated with check (public.is_admin());
create policy clients_admin_update on public.clients for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy clients_admin_delete on public.clients for delete to authenticated using (public.is_admin());

-- client_members / invites / credentials: gestión solo admin
create policy members_select on public.client_members for select to authenticated using (public.is_admin() or user_id = auth.uid());
create policy members_admin_all on public.client_members for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy invites_admin_all on public.client_invites for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy credentials_admin_all on public.client_credentials for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- posts: el equipo gestiona; el cliente solo ve (y nunca los borradores)
create policy posts_select on public.posts for select to authenticated
  using (public.can_access(client_id) and (public.is_staff() or status <> 'borrador'));
create policy posts_staff_insert on public.posts for insert to authenticated
  with check (public.is_staff() and public.can_access(client_id));
create policy posts_staff_update on public.posts for update to authenticated
  using (public.is_staff() and public.can_access(client_id)) with check (public.is_staff() and public.can_access(client_id));
create policy posts_staff_delete on public.posts for delete to authenticated
  using (public.is_staff() and public.can_access(client_id));

create policy assets_select on public.post_assets for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy assets_staff_write on public.post_assets for all to authenticated
  using (public.is_staff() and public.can_access(client_id)) with check (public.is_staff() and public.can_access(client_id));

create policy pcomments_select on public.post_comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy pcomments_insert on public.post_comments for insert to authenticated
  with check (author_id = auth.uid() and kind = 'comment' and from_kairea = public.is_staff()
              and exists (select 1 from public.posts p where p.id = post_id and p.client_id = post_comments.client_id));

-- archivos del cliente
create policy files_select on public.client_files for select to authenticated using (public.can_access(client_id));
create policy files_insert on public.client_files for insert to authenticated
  with check (public.can_access(client_id) and uploaded_by = auth.uid() and seen_by_kairea = public.is_staff());
create policy files_staff_update on public.client_files for update to authenticated
  using (public.is_staff() and public.can_access(client_id)) with check (public.is_staff() and public.can_access(client_id));
create policy files_delete on public.client_files for delete to authenticated
  using (public.can_access(client_id) and (public.is_staff() or uploaded_by = auth.uid()));

-- comentarios generales del cliente
create policy msgs_select on public.client_messages for select to authenticated using (public.can_access(client_id));
create policy msgs_insert on public.client_messages for insert to authenticated
  with check (public.can_access(client_id) and author_id = auth.uid() and from_kairea = public.is_staff() and seen_by_kairea = public.is_staff());
create policy msgs_staff_update on public.client_messages for update to authenticated
  using (public.is_staff() and public.can_access(client_id)) with check (public.is_staff() and public.can_access(client_id));

-- ---------- Almacenamiento ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('post-media', 'post-media', false, 524288000),
       ('client-files', 'client-files', false, 524288000)
on conflict (id) do nothing;

-- post-media/{client_id}/{post_id}/archivo : el equipo sube; el cliente solo puede ver los de su espacio
create policy "post media read" on storage.objects for select to authenticated
  using (bucket_id = 'post-media' and public.can_access(public.folder_client(name)));
create policy "post media staff insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'post-media' and public.is_staff() and public.can_access(public.folder_client(name)));
create policy "post media staff update" on storage.objects for update to authenticated
  using (bucket_id = 'post-media' and public.is_staff() and public.can_access(public.folder_client(name)));
create policy "post media staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'post-media' and public.is_staff() and public.can_access(public.folder_client(name)));

-- client-files/{client_id}/archivo : el cliente sube; Kairea descarga
create policy "client files read" on storage.objects for select to authenticated
  using (bucket_id = 'client-files' and public.can_access(public.folder_client(name)));
create policy "client files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'client-files' and public.can_access(public.folder_client(name)));
create policy "client files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'client-files' and public.can_access(public.folder_client(name))
         and (public.is_staff() or owner_id = auth.uid()::text));
