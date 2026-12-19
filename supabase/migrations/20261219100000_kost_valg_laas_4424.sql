-- Ordre 4424 (Marc 18. dec.: "kan vi lave en bedre måde / interfase hvor atleten måske kunne ønske måltider mere
-- effektivt og evt selv vælge fx mellem 2 til 3 måltider"). Atleten kan ændre sine valg, indtil dagen starter
-- (dansk tid); derefter byttes kun inden for indkøbet (4419). Kræver 20261218220000_kost_valg_4423.sql.
-- Køres af Dhurva efter KONTROL PASS; ikke kørt i ordren.
begin;

drop policy kost_valg_v1_valg_insert on public.kost_valg_v1_valg;
drop policy kost_valg_v1_valg_update on public.kost_valg_v1_valg;
drop policy kost_valg_v1_valg_delete on public.kost_valg_v1_valg;

create policy kost_valg_v1_valg_insert on public.kost_valg_v1_valg for insert to authenticated
with check (exists (
  select 1 from public.kostplan_v1_versions v
  join public.kostplan_v1_plans p on p.id = v.plan_id
  join public.athletes a on a.id = p.athlete_id
  where v.id = kost_valg_v1_valg.version_id and p.athlete_id = kost_valg_v1_valg.athlete_id
    and p.status = 'godkendt' and a.user_id = (select auth.uid())
    and p.valid_from > (now() at time zone 'Europe/Copenhagen')::date));
create policy kost_valg_v1_valg_update on public.kost_valg_v1_valg for update to authenticated
using (exists (
  select 1 from public.kostplan_v1_versions v
  join public.kostplan_v1_plans p on p.id = v.plan_id
  join public.athletes a on a.id = p.athlete_id
  where v.id = kost_valg_v1_valg.version_id and a.id = kost_valg_v1_valg.athlete_id and a.user_id = (select auth.uid())
    and p.valid_from > (now() at time zone 'Europe/Copenhagen')::date))
with check (exists (
  select 1 from public.kostplan_v1_versions v
  join public.kostplan_v1_plans p on p.id = v.plan_id
  join public.athletes a on a.id = p.athlete_id
  where v.id = kost_valg_v1_valg.version_id and p.athlete_id = kost_valg_v1_valg.athlete_id
    and p.status = 'godkendt' and a.user_id = (select auth.uid())
    and p.valid_from > (now() at time zone 'Europe/Copenhagen')::date));
create policy kost_valg_v1_valg_delete on public.kost_valg_v1_valg for delete to authenticated
using (exists (
  select 1 from public.kostplan_v1_versions v
  join public.kostplan_v1_plans p on p.id = v.plan_id
  join public.athletes a on a.id = p.athlete_id
  where v.id = kost_valg_v1_valg.version_id and a.id = kost_valg_v1_valg.athlete_id and a.user_id = (select auth.uid())
    and p.valid_from > (now() at time zone 'Europe/Copenhagen')::date));

commit;
