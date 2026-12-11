-- WattWise: add the six new electricity providers to Supabase.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run: existing rows are updated, nothing is deleted.
-- Ids must match ml/data/providers.json (the backend registry).

insert into public.electricity_providers (id, name) values
  ('BANELCO',   'Bantayan Island Electric Cooperative'),
  ('CELCO',     'Camotes Electric Cooperative'),
  ('BOHECO_I',  'Bohol I Electric Cooperative'),
  ('BOHECO_II', 'Bohol II Electric Cooperative'),
  ('BLCI',      'Bohol Light Company'),
  ('PROSIELCO', 'Province of Siquijor Electric Cooperative')
on conflict (id) do update set name = excluded.name;

-- Check: should list 11 providers.
select id, name from public.electricity_providers order by id;
