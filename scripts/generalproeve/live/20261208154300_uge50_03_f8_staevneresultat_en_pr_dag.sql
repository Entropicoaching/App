-- Kørt i prod 8. dec. kl. 15:43 af Dhurva (Marcs ja samme dag). Uændret kopi fra plan/MIGRATIONSPAKKE-uge50 til PGlite-prøver, ordre 3380a.
-- Migrationspakke uge 50, fil 3 af 6: F8 stævneresultat (meet_results), én række pr. atlet, stævnedag og indtaster.
-- UDKAST ordre 3380. Ikke kørt. Kun Dhurva kører den, og først efter Marcs ja.
-- Fund: plan\3181\FUND.md F8. athleteMeetSend.mjs:43-50 læser og skriver uden lås; dobbelttryk eller to enheder
-- giver to rækker samme stævnedag, og appen viser begge (src/athlete/laesninger.js:436 læser select *).
-- Med i filen: hærdningen fra plan\3182\MIGRATION-UDKAST-meet-results-haerdning.sql (anon mister rettighederne
-- på meet_results, som de tre nyere tabeller). anons rettigheder gemmes først, så tilbagerulningen giver dem igen.
-- Appens del (ny ordre): insert med onConflict 'athlete_id,meet_date,entered_by'; ved 23505 læses rækken og rettes.
--
-- FORUDSÆTNING
-- * Køres som postgres i Supabase (BYPASSRLS). meet_results har athlete_id, meet_date og entered_by (2948, kørt 5. dec.).
-- * Kør først kontrol-SQL'en i plan\3182\RLS.md (politikker, rettigheder, RLS) og gem svaret.
-- * "Nyeste" er created_at, hvis kolonnen findes; ellers største id.
--
-- RLS-NOTE: ingen politik ændres. Rettighed: anon mister alt på meet_results (ingen app-kode kalder tabellen uden
-- login, jf. 3182). authenticated røres ikke. Slettede rækker gemmes i uge50_backup (ingen adgang for brugere).
--
-- TILBAGERULNING (samme tekst som afsnit [F8] i tilbage\ROLLBACK-uge50.sql)
-- TILBAGE START
-- alter table public.meet_results drop constraint if exists meet_results_en_pr_dag;
-- do $$ declare r record; begin
--   if to_regclass('uge50_backup.meet_results') is not null then
--     insert into public.meet_results select * from uge50_backup.meet_results on conflict do nothing;
--   end if;
--   if to_regclass('uge50_backup.meet_results_anon_ret') is not null then
--     for r in select privilege_type from uge50_backup.meet_results_anon_ret loop
--       execute format('grant %s on table public.meet_results to anon', r.privilege_type);
--     end loop;
--   end if; end $$;
-- drop table if exists uge50_backup.meet_results;
-- drop table if exists uge50_backup.meet_results_anon_ret;
-- TILBAGE SLUT

begin;

do $$
begin
  if to_regclass('public.meet_results') is null then
    raise exception 'F8: public.meet_results findes ikke';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public'
      and table_name = 'meet_results' and column_name in ('id', 'athlete_id', 'meet_date', 'entered_by')) <> 4 then
    raise exception 'F8: meet_results mangler id, athlete_id, meet_date eller entered_by (er 2948 kørt?)';
  end if;
end $$;

-- Tæl først.
select count(*) - count(distinct (athlete_id, meet_date, entered_by)) as f8_dubletter_der_fjernes
  from public.meet_results;

create schema if not exists uge50_backup;
revoke all on schema uge50_backup from public, anon, authenticated;
create table if not exists uge50_backup.meet_results (like public.meet_results);
create table if not exists uge50_backup.meet_results_anon_ret (privilege_type text primary key);
alter table uge50_backup.meet_results enable row level security;
alter table uge50_backup.meet_results_anon_ret enable row level security;
revoke all on uge50_backup.meet_results, uge50_backup.meet_results_anon_ret from public, anon, authenticated;

do $$
declare
  ordning text := 'id desc';
  n integer;
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public'
             and table_name = 'meet_results' and column_name = 'created_at') then
    ordning := 'created_at desc nulls last, id desc';
  end if;
  execute format($f$
    with rangeret as (
      select id, row_number() over (partition by athlete_id, meet_date, entered_by order by %s) as nr
        from public.meet_results),
    slettet as (
      delete from public.meet_results r using rangeret x where r.id = x.id and x.nr > 1 returning r.*)
    insert into uge50_backup.meet_results select * from slettet$f$, ordning);
  get diagnostics n = row_count;
  raise notice 'F8: % dubletter flyttet til uge50_backup.meet_results', n;
end $$;

do $$
begin
  if exists (select 1 from pg_constraint where conrelid = 'public.meet_results'::regclass
             and conname = 'meet_results_en_pr_dag') then
    raise notice 'F8: meet_results_en_pr_dag findes allerede; ingen ny';
  else
    alter table public.meet_results
      add constraint meet_results_en_pr_dag unique (athlete_id, meet_date, entered_by);
  end if;
end $$;

-- Hærdning fra 3182: gem anons rettigheder, og fjern dem.
insert into uge50_backup.meet_results_anon_ret (privilege_type)
select distinct privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'meet_results' and grantee = 'anon'
on conflict do nothing;
revoke all on table public.meet_results from anon;

commit;
