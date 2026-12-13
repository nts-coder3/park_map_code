"""Builds the Supabase schema + seed for Nathan's parks from Bay_Area_Park_Data_6.1.xlsx (All Parks tab).
Complete = city, park_location_id, park_name, park_category, address and numeric latitude/longitude all present."""
import openpyxl, sys, collections, math
SRC, MIG, SEED = sys.argv[1], sys.argv[2], sys.argv[3]
wb = openpyxl.load_workbook(SRC, data_only=True)
rows = list(wb['All Parks'].iter_rows(values_only=True)); H = list(rows[0])
R = [dict(zip(H, r)) for r in rows[1:] if any(v not in (None, '') for v in r)]
HAS = [h for h in H if h.startswith('has_')]
TEXT = ['city','park_location_id','park_name','park_category','address','status','park_type_code','park_class_code','subclass_code',
        'council_district','park_district','planning_area','park_page_url','amenities_present','coordinate_source',
        'google_maps_search_url','source_facility_type','address_source','address_status']
NUM = ['total_acres','developed_acres','undeveloped_acres','open_space_acres','water_acres']
assert set(H) == set(TEXT + NUM + HAS + ['latitude','longitude','amenity_asset_count','coordinate_verified']), set(H) ^ set(TEXT + NUM + HAS + ['latitude','longitude','amenity_asset_count','coordinate_verified'])
def s(v):
    if v is None: return None
    if isinstance(v, float) and v.is_integer(): v = int(v)
    t = str(v).strip()
    return t or None
def n(v):
    try:
        f = float(v); return None if math.isnan(f) else f
    except (TypeError, ValueError): return None
def b(v):
    t = s(v)
    if t is None: return None
    if t.lower() in ('true','yes','y'): return True
    if t.lower() in ('false','no','n'): return False
    f = n(t)
    if f is None: raise ValueError('bad flag %r' % v)
    return f > 0          # some sources store a count (2.0 = two grills)
PLACEHOLDER = {'<null>', 'null', 'none', 'n/a', 'nan', '-', '?'}
def filled(v):
    t = s(v)
    return bool(t) and t.lower() not in PLACEHOLDER
def complete(r):
    return all(filled(r[k]) for k in ['city','park_location_id','park_name','park_category','address']) and n(r['latitude']) is not None and n(r['longitude']) is not None
C = [r for r in R if complete(r)]
occ = collections.Counter(); out = []
for r in C:
    key = (s(r['city']), s(r['park_location_id'])); occ[key] += 1
    out.append((r, '%s|%s|%d' % (key[0], key[1], occ[key])))
def q(v):
    if v is None: return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return repr(v)
    return "'" + str(v).replace("'", "''") + "'"
HIDDEN_TYPES = ('median', 'hardscaped area', 'landscaped area', 'non-landscaped greenspace')
UNPUBLISHED = ('closed', 'future park', 'future park (unsecured)')
cols = ['seed_key'] + TEXT[:4] + ['latitude','longitude'] + TEXT[4:12] + NUM + ['amenity_asset_count'] + TEXT[12:14] + HAS + ['coordinate_source','coordinate_verified','google_maps_search_url','source_facility_type','address_source','address_status','published']
# keep column order like the spreadsheet in the table definition
order = ['city','park_location_id','park_name','park_category','address','latitude','longitude','status','park_type_code','park_class_code','subclass_code'] + NUM + ['council_district','park_district','planning_area','park_page_url','amenity_asset_count','amenities_present'] + HAS + ['coordinate_source','coordinate_verified','google_maps_search_url','source_facility_type','address_source','address_status']
assert order == H, 'column order changed'
lines = []
for r, key in out:
    v = {'seed_key': key}
    for c in TEXT: v[c] = s(r[c])
    v['latitude'] = n(r['latitude']); v['longitude'] = n(r['longitude'])
    for c in NUM: v[c] = n(r[c])
    a = n(r['amenity_asset_count']); v['amenity_asset_count'] = int(a) if a is not None else None
    for c in HAS: v[c] = b(r[c])
    v['coordinate_verified'] = b(r['coordinate_verified'])
    # Street medians and paved/landscaped strips are kept but hidden (Herdy, 12 Dec); switch on in the admin if wanted.
    v['published'] = ((s(r['status']) or '').lower() not in UNPUBLISHED
                      and (s(r['source_facility_type']) or '').lower() not in HIDDEN_TYPES)
    lines.append('(' + ', '.join(q(v[c]) for c in ['seed_key'] + order + ['published']) + ')')
has_cols = ''.join('  %s boolean,\n' % h for h in HAS)
mig = f"""-- Bay Area Parks: the parks table in the format of Bay_Area_Park_Data_6.1.xlsx ("All Parks" tab).
-- Run this FIRST in Supabase (SQL Editor), then supabase/seed/parks_complete_seed.sql.
-- It replaces the earlier, unused parks table from 20261211000000 (the map never read it).
-- Safety: it stops instead of dropping that table if it already holds rows.

do $$
declare
  old_rows_exist boolean;
begin
  if to_regclass('public.parks') is not null
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'parks' and column_name = 'seed_key') then
    -- dynamic SQL: a plain "select from public.parks" fails to compile when the table is missing
    execute 'select exists (select 1 from public.parks)' into old_rows_exist;
    if old_rows_exist then
      raise exception 'public.parks already has rows; export them before running this migration';
    end if;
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
{has_cols}  coordinate_source text,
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
"""
seed = ("-- Bay Area Parks seed: the %d COMPLETE rows of Bay_Area_Park_Data_6.1.xlsx (All Parks tab).\n"
        "-- Complete = city, park_location_id, park_name, park_category, address, latitude and longitude all filled (a placeholder such as <Null> counts as empty).\n"
        "-- Left out: %d rows: no address (listed in the workbook's QA Audit tab) or no real name.\n"
        "-- Hidden (published = false): Closed / Future Park rows, and street medians and paved or landscaped strips (Oakland Median; SF Hardscaped/Landscaped Area, Non-landscaped Greenspace).\n"
        "-- Run AFTER supabase/migrations/20261212000000_parks_from_spreadsheet.sql. Safe to run again (upsert on seed_key).\n"
        "-- Per city: %s\n\n"
        "begin;\n\ninsert into public.parks (%s)\nvalues\n%s\non conflict (seed_key) do update set\n%s;\n\ncommit;\n") % (
    len(out), len(R) - len(out),
    ', '.join('%s %d' % kv for kv in collections.Counter(r['city'] for r, _ in out).most_common()),
    ', '.join(['seed_key'] + order + ['published']), ',\n'.join(lines),
    ',\n'.join('  %s = excluded.%s' % (c, c) for c in order + ['published']) + ',\n  updated_at = now()')
open(MIG, 'w', encoding='utf-8', newline='\n').write(mig)
open(SEED, 'w', encoding='utf-8', newline='\n').write(seed)
print('complete rows', len(out), 'left out', len(R) - len(out), 'unpublished', sum(1 for l in lines if l.endswith(', false)')))
