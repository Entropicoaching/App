-- Ordre 4416: højst én godkendt kostplan pr. atlet og dag.
-- Marc 18. dec.: kosten kom med retter, der ikke var handlet ind til. I prod havde to atleter 2 til 3 godkendte
-- planer for samme dag (14. til 20. dec.), fordi en ny sending af samme dage ikke arkiverede den gamle.
-- 1) Oprydning: for hver atlet og dag beholdes den senest godkendte plan; de andre arkiveres.
-- 2) Spærre: en unik delvis indeks på (athlete_id, valid_from) for status 'godkendt'.
-- 3) Godkendelsen (appens Send uge, Ret denne dag og skriv-forslag.mjs --send) arkiverer selv ældre godkendte
--    planer for samme atlet og dag i samme transaktion, før den nye plan bliver godkendt.
-- Kør ikke uden Dhurva lokal. Ingen data slettes; arkiverede planer og deres godkendelser bliver liggende.

begin;

with seneste as (
  select p.id, p.athlete_id, p.valid_from, p.created_at,
    (select max(ap.approved_at) from public.kostplan_v1_approvals ap where ap.plan_id = p.id) as godkendt
  from public.kostplan_v1_plans p
  where p.status = 'godkendt'
), rang as (
  select id, row_number() over (partition by athlete_id, valid_from
    order by godkendt desc nulls last, created_at desc, id desc) as n
  from seneste
)
update public.kostplan_v1_plans p set status = 'arkiveret'
from rang where rang.id = p.id and rang.n > 1;

create unique index if not exists kostplan_v1_plans_en_godkendt_pr_dag
  on public.kostplan_v1_plans (athlete_id, valid_from) where status = 'godkendt';

create or replace function public.kostplan_v1_publish_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- 4416: den nye godkendelse erstatter ældre godkendte planer for samme atlet og dag.
  update public.kostplan_v1_plans gammel set status = 'arkiveret'
  from public.kostplan_v1_plans ny
  where ny.id = new.plan_id and gammel.id <> ny.id and gammel.status = 'godkendt'
    and gammel.athlete_id = ny.athlete_id and gammel.valid_from = ny.valid_from;
  update public.kostplan_v1_plans set status = 'godkendt' where id = new.plan_id;
  return new;
end;
$$;
revoke all on function public.kostplan_v1_publish_approval() from public, anon, authenticated;

commit;
