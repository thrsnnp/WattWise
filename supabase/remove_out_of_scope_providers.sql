-- WattWise: remove PROSIELCO (Siquijor, Negros Island Region) from Supabase.
-- WattWise covers Central Visayas (Region VII) only.
-- Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

-- 1) Who still uses it? Accounts listed here are asked to choose a new
--    provider the next time they open their dashboard.
select 'profiles' as source, count(*) from public.profiles where provider_id = 'PROSIELCO'
union all
select 'electricity_bills', count(*) from public.electricity_bills where provider_id = 'PROSIELCO';

-- 2) Remove it only if nothing refers to it, so no user record is touched.
--    If it is still in use, this deletes nothing.
delete from public.electricity_providers
where id = 'PROSIELCO'
  and not exists (select 1 from public.profiles where provider_id = 'PROSIELCO')
  and not exists (select 1 from public.electricity_bills where provider_id = 'PROSIELCO');

-- 3) Check: should list 10 providers.
select id, name from public.electricity_providers order by id;
