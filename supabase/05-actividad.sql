-- Kairea Content · 05: saber cuándo se conecta cada cliente.
-- Se puede ejecutar más de una vez sin romper nada.

-- Última vez que cada cuenta tuvo la app abierta (no solo el último inicio de sesión)
alter table public.profiles add column if not exists last_seen_at timestamptz;

-- Visitas de clientes: una fila por visita (si vuelve tras 30 min sin actividad, cuenta como visita nueva)
create table if not exists public.client_visits (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists client_visits_client on public.client_visits (client_id, last_seen_at desc);
alter table public.client_visits enable row level security;
drop policy if exists visits_select on public.client_visits;
create policy visits_select on public.client_visits for select to authenticated using (public.is_staff());
grant select on public.client_visits to authenticated;

-- La app la llama al abrirse y cada pocos minutos mientras está abierta
create or replace function public.touch_presence() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role;
  c uuid;
begin
  if auth.uid() is null then return; end if;
  update public.profiles set last_seen_at = now() where id = auth.uid() returning role into v_role;
  if v_role is distinct from 'client' then return; end if;
  for c in select client_id from public.client_members where user_id = auth.uid() loop
    update public.client_visits set last_seen_at = now()
      where id = (select v.id from public.client_visits v
                  where v.client_id = c and v.user_id = auth.uid() and v.last_seen_at > now() - interval '30 minutes'
                  order by v.last_seen_at desc limit 1);
    if not found then
      insert into public.client_visits (client_id, user_id) values (c, auth.uid());
    end if;
  end loop;
end $$;
revoke execute on function public.touch_presence() from public, anon;
grant execute on function public.touch_presence() to authenticated;
