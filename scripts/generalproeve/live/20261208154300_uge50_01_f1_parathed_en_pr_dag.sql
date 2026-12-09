-- Kørt i prod 8. dec. kl. 15:43 af Dhurva (Marcs ja samme dag). Uændret kopi fra plan/MIGRATIONSPAKKE-uge50 til PGlite-prøver, ordre 3380a.
-- Migrationspakke uge 50, fil 1 af 6: F1 parathed (readiness_logs), én række pr. atlet og dag.
-- UDKAST ordre 3380. Ikke kørt. Kun Dhurva kører den, og først efter Marcs ja.
-- Fund: plan\3181\FUND.md F1. To enheder eller en fejlet læsning gav to rækker samme dag; appen læser dagens
-- række med maybeSingle (src/athlete/laesninger.js:464), så formularen kom igen og en tredje række kunne komme.
-- Appen slår allerede dagens række op før gem (ordre 3197); den unikke nøgle lukker det sidste hul (to enheder).
--
-- FORUDSÆTNING
-- * Køres som postgres i Supabase (BYPASSRLS). public.readiness_logs findes med athlete_id og logged_date.
-- * Forhåndstjek (ren læsning, kør først):
--     select column_name, data_type from information_schema.columns
--      where table_schema = 'public' and table_name = 'readiness_logs' order by ordinal_position;
--     select indexname, indexdef from pg_indexes where schemaname = 'public' and tablename = 'readiness_logs';
-- * "Nyeste" er created_at (nyeste vinder), hvis kolonnen findes; ellers største id. Filen vælger selv.
-- * Findes der allerede en unik nøgle på (athlete_id, logged_date), springes nøglen over (notice).
--
-- RLS-NOTE: ingen politik og ingen rettighed ændres på readiness_logs. Den slettede dublet gemmes i
-- skemaet uge50_backup, som anon og authenticated ikke kan se (ingen usage, RLS slået til, ingen politik).
--
-- TILBAGERULNING (samme tekst som afsnit [F1] i tilbage\ROLLBACK-uge50.sql)
-- TILBAGE START
-- alter table public.readiness_logs drop constraint if exists readiness_logs_en_pr_dag;
-- do $$ begin
--   if to_regclass('uge50_backup.readiness_logs') is not null then
--     insert into public.readiness_logs select * from uge50_backup.readiness_logs on conflict do nothing;
--   end if; end $$;
-- drop table if exists uge50_backup.readiness_logs;
-- TILBAGE SLUT

begin;

do $$
begin
  if to_regclass('public.readiness_logs') is null then
    raise exception 'F1: public.readiness_logs findes ikke';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public'
      and table_name = 'readiness_logs' and column_name in ('id', 'athlete_id', 'logged_date')) <> 3 then
    raise exception 'F1: readiness_logs mangler id, athlete_id eller logged_date';
  end if;
end $$;

-- Tæl først: hvor mange rækker forsvinder (alle undtagen den nyeste pr. atlet og dag).
select count(*) - count(distinct (athlete_id, logged_date)) as f1_dubletter_der_fjernes
  from public.readiness_logs where athlete_id is not null;

create schema if not exists uge50_backup;
revoke all on schema uge50_backup from public, anon, authenticated;
create table if not exists uge50_backup.readiness_logs (like public.readiness_logs);
alter table uge50_backup.readiness_logs enable row level security;
revoke all on uge50_backup.readiness_logs from public, anon, authenticated;

do $$
declare
  ordning text := 'id desc';
  n integer;
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public'
             and table_name = 'readiness_logs' and column_name = 'created_at') then
    ordning := 'created_at desc nulls last, id desc';
  end if;
  execute format($f$
    with rangeret as (
      select id, row_number() over (partition by athlete_id, logged_date order by %s) as nr
        from public.readiness_logs where athlete_id is not null),
    slettet as (
      delete from public.readiness_logs r using rangeret x where r.id = x.id and x.nr > 1 returning r.*)
    insert into uge50_backup.readiness_logs select * from slettet$f$, ordning);
  get diagnostics n = row_count;
  raise notice 'F1: % dubletter flyttet til uge50_backup.readiness_logs', n;
end $$;

do $$
begin
  if exists (
    select 1 from pg_index i
     where i.indrelid = 'public.readiness_logs'::regclass and i.indisunique and i.indpred is null
       and (select array_agg(a.attname::text order by a.attname) from pg_attribute a
             where a.attrelid = i.indrelid and a.attnum = any (i.indkey)) = array['athlete_id', 'logged_date']) then
    raise notice 'F1: unik nøgle på (athlete_id, logged_date) fandtes allerede; ingen ny';
  else
    alter table public.readiness_logs
      add constraint readiness_logs_en_pr_dag unique (athlete_id, logged_date);
  end if;
end $$;

comment on table uge50_backup.readiness_logs is
  'Ordre 3380 (F1): dubletter fjernet fra public.readiness_logs. Bruges af tilbage\ROLLBACK-uge50.sql.';

commit;
