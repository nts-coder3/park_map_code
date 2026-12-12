create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);

alter table public.admin_users enable row level security;
alter table public.admin_users force row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

revoke all on public.admin_users from anon, authenticated;
grant select, insert, delete on public.admin_users to authenticated;
grant select on public.admin_users to service_role;

drop policy if exists "Admins can read administrator allowlist" on public.admin_users;
create policy "Admins can read administrator allowlist"
  on public.admin_users for select to authenticated
  using (public.is_admin());

drop policy if exists "Users can read their own administrator entry" on public.admin_users;
create policy "Users can read their own administrator entry"
  on public.admin_users for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Admins can add administrators" on public.admin_users;
create policy "Admins can add administrators"
  on public.admin_users for insert to authenticated
  with check (
    public.is_admin()
    and (created_by is null or created_by = auth.uid())
  );

drop policy if exists "Admins can remove administrators" on public.admin_users;
create policy "Admins can remove administrators"
  on public.admin_users for delete to authenticated
  using (public.is_admin());

create table if not exists public.parks (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  city text not null check (length(btrim(city)) between 1 and 120),
  region text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  address text,
  category text,
  amenities text[] not null default '{}',
  description text,
  website text,
  events jsonb not null default '[]'::jsonb check (jsonb_typeof(events) = 'array'),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.parks enable row level security;
alter table public.parks force row level security;

revoke all on public.parks from anon, authenticated;
grant select on public.parks to anon, authenticated;
grant insert, update, delete on public.parks to authenticated;

drop policy if exists "Anyone can read published parks" on public.parks;
create policy "Anyone can read published parks"
  on public.parks for select to anon, authenticated
  using (published is true);

drop policy if exists "Admins can read all parks" on public.parks;
create policy "Admins can read all parks"
  on public.parks for select to authenticated
  using (public.is_admin());

drop policy if exists "Admins can insert parks" on public.parks;
create policy "Admins can insert parks"
  on public.parks for insert to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can update parks" on public.parks;
create policy "Admins can update parks"
  on public.parks for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete parks" on public.parks;
create policy "Admins can delete parks"
  on public.parks for delete to authenticated
  using (public.is_admin());
