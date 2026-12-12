-- Park suggestions (the Suggest a Park form) and the admin's sign-in limit, for the
-- site on Vercel (vercel-app.js, supabase-store.js).
--
-- Only the site's server reads and writes these, with the secret key
-- (SUPABASE_SECRET_KEY). Row level security is on and there are NO policies, so the
-- publishable key and signed-in Supabase users can read or change none of it.
-- Photos go to the PRIVATE bucket application-photos and reach the administrator
-- only through the site's /admin pages, never through a public link.
--
-- Run once in Supabase > SQL Editor. Safe to run again.

-- ---------------------------------------------------------------- applications
-- Same fields as one record of data/applications.json (server.js).
create table if not exists public.applications (
  id text primary key check (id ~ '^[a-f0-9]{32}$'),
  email text not null check (length(email) between 3 and 254),
  park_name text not null check (length(btrim(park_name)) between 1 and 120),
  address text not null default '' check (length(address) <= 300),
  latitude text not null default '',
  longitude text not null default '',
  amenities jsonb not null default '[]'::jsonb check (jsonb_typeof(amenities) = 'array'),
  other_amenity text not null default '' check (length(other_amenity) <= 100),
  -- [{ "name": "...", "type": "image/jpeg", "size": 12345, "file": "0-photo.jpg" }]
  -- the bytes are in storage: application-photos/<id>/<file>
  images jsonb not null default '[]'::jsonb check (jsonb_typeof(images) = 'array'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  notification_status text not null default 'pending' check (notification_status in ('pending', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create index if not exists applications_created_at_idx on public.applications (created_at);

alter table public.applications enable row level security;
alter table public.applications force row level security;
revoke all on public.applications from anon, authenticated;
grant select, insert, update, delete on public.applications to service_role;

-- ---------------------------------------------------------------- sign-in limit
-- One row per sign-in try at /admin/login: 5 per visitor per 15 minutes, across all
-- Function instances. visitor is an HMAC of the address, not the address itself.
create table if not exists public.admin_login_attempts (
  id bigint generated always as identity primary key,
  visitor text not null check (visitor ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);

create index if not exists admin_login_attempts_visitor_idx on public.admin_login_attempts (visitor, created_at);
create index if not exists admin_login_attempts_created_at_idx on public.admin_login_attempts (created_at);

alter table public.admin_login_attempts enable row level security;
alter table public.admin_login_attempts force row level security;
revoke all on public.admin_login_attempts from anon, authenticated;
grant select, insert, delete on public.admin_login_attempts to service_role;

-- ---------------------------------------------------------------- form limit
-- The form's own limit: 5 accepted suggestions and 30 refused tries per visitor per
-- 15 minutes (the same numbers as server.js).
create table if not exists public.application_submit_attempts (
  id bigint generated always as identity primary key,
  visitor text not null check (visitor ~ '^[a-f0-9]{64}$'),
  kind text not null check (kind in ('accepted', 'refused')),
  created_at timestamptz not null default now()
);

create index if not exists application_submit_attempts_visitor_idx on public.application_submit_attempts (visitor, kind, created_at);
create index if not exists application_submit_attempts_created_at_idx on public.application_submit_attempts (created_at);

alter table public.application_submit_attempts enable row level security;
alter table public.application_submit_attempts force row level security;
revoke all on public.application_submit_attempts from anon, authenticated;
grant select, insert, delete on public.application_submit_attempts to service_role;

-- ---------------------------------------------------------------- photo bucket
-- Private: no public URLs, and no storage.objects policies, so only the secret key
-- can upload or read. 4 MB per photo, images only (the form checks the same).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('application-photos', 'application-photos', false, 4194304,
        array['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
