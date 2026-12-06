-- ============================================================================
-- Soporte IT · esquema de Supabase (ejecutar UNA vez)
-- Supabase → SQL Editor → New query → pegar todo → Run
-- Se puede volver a ejecutar sin problema (es idempotente).
-- ============================================================================

-- ── Perfiles de usuario (uno por cuenta de Supabase Auth) ────────────────────
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  name        text not null default '',
  groups      text[] not null default '{}',   -- 'Tecnicos' para el técnico
  enabled     boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- ¿El usuario actual es técnico? (security definer evita recursión en las políticas)
create or replace function public.is_tech() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and 'Tecnicos' = any(p.groups) and p.enabled);
$$;

drop policy if exists profiles_read   on public.profiles;
drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_update on public.profiles;
drop policy if exists profiles_delete on public.profiles;
create policy profiles_read   on public.profiles for select to authenticated using (id = auth.uid() or public.is_tech());
-- Cada quien crea y edita el suyo (incluido el grupo «Tecnicos», como en la versión anterior). Ver nota de seguridad en el README.
create policy profiles_insert on public.profiles for insert to authenticated with check (id = auth.uid() or public.is_tech());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid() or public.is_tech()) with check (id = auth.uid() or public.is_tech());
create policy profiles_delete on public.profiles for delete to authenticated using (public.is_tech());

-- ── Datos de la app: una sola tabla para todos los modelos ───────────────────
create table if not exists public.rows (
  model         text not null,                 -- Ticket, Quote, Invoice, Comment…
  id            text not null,
  data          jsonb not null,                -- la fila completa
  owner         text,                          -- dueño directo (Ticket, ChatMessage, PushSubscription)
  ticket_owner  text,                          -- dueño por solicitud (Comment, Quote, Invoice, WorkOrder…)
  updated_at    timestamptz not null default now(),
  primary key (model, id)
);
create index if not exists rows_owner_idx        on public.rows (model, owner);
create index if not exists rows_ticket_owner_idx on public.rows (model, ticket_owner);
alter table public.rows enable row level security;

drop policy if exists rows_tech_all       on public.rows;
drop policy if exists rows_owner_rw       on public.rows;
drop policy if exists rows_ticket_owner   on public.rows;
drop policy if exists rows_public_read    on public.rows;
drop policy if exists rows_bank_read      on public.rows;
drop policy if exists rows_guest_create   on public.rows;

-- El técnico lee y escribe todo.
create policy rows_tech_all on public.rows for all to authenticated
  using (public.is_tech()) with check (public.is_tech());

-- Dueño = campo «owner»
create policy rows_owner_rw on public.rows for all to authenticated
  using (model in ('Ticket','PushSubscription','ChatMessage') and owner = auth.uid()::text)
  with check (model in ('Ticket','PushSubscription','ChatMessage') and owner = auth.uid()::text);

-- Dueño = campo «ticketOwner»
create policy rows_ticket_owner on public.rows for all to authenticated
  using (model in ('Comment','Quote','QuoteResponse','Notice','Photo','Invoice','WorkOrder','RemoteAccess','ServiceSignature') and ticket_owner = auth.uid()::text)
  with check (model in ('Comment','Quote','QuoteResponse','Notice','Photo','Invoice','WorkOrder','RemoteAccess','ServiceSignature') and ticket_owner = auth.uid()::text);

-- Lectura pública (solo escribe el técnico)
create policy rows_public_read on public.rows for select to anon, authenticated
  using (model in ('TechStatus','TechProfile'));

-- Cuentas ACH: cualquier usuario con sesión puede leer
create policy rows_bank_read on public.rows for select to authenticated
  using (model = 'BankAccount');

-- Solicitudes y cotizaciones de visitantes sin cuenta: cualquiera crea, solo el técnico lee
create policy rows_guest_create on public.rows for insert to anon, authenticated
  with check (model in ('GuestQuote','GuestRequest'));

-- ── Cambios en vivo (Realtime) ───────────────────────────────────────────────
do $$ begin
  alter publication supabase_realtime add table public.rows;
exception when duplicate_object then null;
          when undefined_object then null;
end $$;

-- ── Archivos (fotos, programas, XML): bucket privado «archivos» ──────────────
insert into storage.buckets (id, name, public)
values ('archivos', 'archivos', false)
on conflict (id) do nothing;

drop policy if exists archivos_rw on storage.objects;
create policy archivos_rw on storage.objects for all to authenticated
  using (bucket_id = 'archivos') with check (bucket_id = 'archivos');
