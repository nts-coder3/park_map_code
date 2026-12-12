-- Bay Area Parks: the parks table in the format of Bay_Area_Park_Data_6.1.xlsx ("All Parks" tab).
-- Run this FIRST in Supabase (SQL Editor), then supabase/seed/parks_complete_seed.sql.
-- It replaces the earlier, unused parks table from 20261211000000 (the map never read it).
-- Safety: it stops instead of dropping that table if it already holds rows.

do $$
begin
  if to_regclass('public.parks') is not null
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'parks' and column_name = 'seed_key')
     and exists (select 1 from public.parks) then
    raise exception 'public.parks already has rows; export them before running this migration';
  end if;
  if to_regclass('public.parks') is not null
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'parks' and column_name = 'seed_key') then
    drop table public.parks;
  end if;
end $$;

create table if not exists public.parks (
  id bigint generated always as identity primary key,
  -- city|park_location_id|occurrence: lets the seed be run again (upsert) without duplicates.
  -- Some San Jose ids repeat (separate trail reaches), hence the occurrence number. Null for parks added in the admin.
  seed_key text unique,
  city text not null check (length(btrim(city)) between 1 and 80),
  park_location_id text not null check (length(btrim(park_location_id)) between 1 and 300),  -- Berkeley merges list several ids
  park_name text not null check (length(btrim(park_name)) between 1 and 200),
  park_category text not null check (length(btrim(park_category)) between 1 and 120),
  address text check (address is null or length(address) <= 300),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  status text check (status is null or length(status) <= 60),
  park_type_code text,
  park_class_code text,
  subclass_code text,
  total_acres numeric check (total_acres is null or total_acres >= 0),
  developed_acres numeric check (developed_acres is null or developed_acres >= 0),
  undeveloped_acres numeric check (undeveloped_acres is null or undeveloped_acres >= 0),
  open_space_acres numeric check (open_space_acres is null or open_space_acres >= 0),
  water_acres numeric check (water_acres is null or water_acres >= 0),
  council_district text,
  park_district text,
  planning_area text,
  park_page_url text check (park_page_url is null or park_page_url ~* '^https?://'),
  amenity_asset_count integer check (amenity_asset_count is null or amenity_asset_count >= 0),
  amenities_present text check (amenities_present is null or length(amenities_present) <= 2000),
  -- amenity flags: true / false / null (null = the source did not say; not a confirmed "no")
  has_amphitheater_stage boolean,
  has_amusement_ride boolean,
  has_archaeological_site boolean,
  has_athletic_field boolean,
  has_baseball_field boolean,
  has_basketball_court boolean,
  has_bbq_grill boolean,
  has_beach boolean,
  has_bike_rack boolean,
  has_bmx_bike_course boolean,
  has_boat_dock_house boolean,
  has_bocceball_court boolean,
  has_decorative_fountain boolean,
  has_dog_park boolean,
  has_drinking_fountain boolean,
  has_football_field boolean,
  has_frisbee boolean,
  has_futsal boolean,
  has_game_tables boolean,
  has_gateway_arbor_monument boolean,
  has_handball_court boolean,
  has_hillside_slide boolean,
  has_horseshoe_court boolean,
  has_multiple_uses boolean,
  has_ornamental_gardens boolean,
  has_outdoor_gym boolean,
  has_parcourse boolean,
  has_parking boolean,
  has_pickleball boolean,
  has_picnic_area boolean,
  has_ping_pong_table boolean,
  has_playground boolean,
  has_public_art_installation boolean,
  has_restroom boolean,
  has_sand_play_area boolean,
  has_skate_park boolean,
  has_soccer_field boolean,
  has_softball_field boolean,
  has_swimming_pool boolean,
  has_tee_ball boolean,
  has_tennis_court boolean,
  has_tetherball_court boolean,
  has_track boolean,
  has_vista_point boolean,
  has_volleyball_court boolean,
  has_water_play_feature boolean,
  has_waterbody boolean,
  coordinate_source text,
  coordinate_verified boolean,
  google_maps_search_url text check (google_maps_search_url is null or google_maps_search_url ~* '^https?://'),
  source_facility_type text,
  address_source text,
  address_status text,
  -- shown on the public map; Closed and Future Park rows are seeded as not published
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists parks_city_idx on public.parks (city);
create index if not exists parks_published_idx on public.parks (published);
create index if not exists parks_location_id_idx on public.parks (park_location_id);

create or replace function public.parks_touch_updated_at()
returns trigger language plpgsql set search_path = '' as $f$
begin
  new.updated_at := now();
  return new;
end $f$;

drop trigger if exists parks_touch_updated_at on public.parks;
create trigger parks_touch_updated_at before update on public.parks
  for each row execute function public.parks_touch_updated_at();

-- Row Level Security: visitors (publishable key) may only READ published parks.
-- All writes come from the admin page through the server, which uses the secret key
-- (the secret key bypasses RLS), so no insert/update/delete policy exists for anyone else.
alter table public.parks enable row level security;
alter table public.parks force row level security;
revoke all on public.parks from anon, authenticated;
grant select on public.parks to anon, authenticated;

drop policy if exists "Anyone can read published parks" on public.parks;
create policy "Anyone can read published parks"
  on public.parks for select to anon, authenticated
  using (published is true);
