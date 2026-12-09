-- Kørt i prod 8. dec. kl. 15:43 af Dhurva (Marcs ja samme dag). Uændret kopi fra plan/MIGRATIONSPAKKE-uge50 til PGlite-prøver, ordre 3380a.
-- Migrationspakke uge 50, fil 2 af 6: F7 genforsøg efter timeout giver dubletter i beskeder og måltider.
-- UDKAST ordre 3380. Ikke kørt. Kun Dhurva kører den, og først efter Marcs ja.
-- Fund: plan\3181\FUND.md F7. src/supabase.js har 12 s timeout; et kald, der nåede frem men svarede for sent,
-- sendes igen og lander to gange (messages fra beskederOgVaegt.jsx:187, meal_logs fra kostHandlinger.js:103).
-- Parathed (det tredje sted i F7) dækkes af fil 1.
-- Idempotensnøglen er rækkens id (uuid, primær nøgle). Appen giver id'et selv og læser 23505 som "allerede
-- landet", som måltidskøen allerede gør (src/entropi2/nutrition/maaltidKoe.mjs:31 og :114) og sætkøen
-- (src/offlineSetQueue.js:154). Filen sikrer, at id er primær nøgle, og rydder de dubletter, der allerede er landet.
-- Appens del (ny ordre): send crypto.randomUUID() som id i de to inserts, genbrug det ved genforsøg.
--
-- FORUDSÆTNING
-- * Køres som postgres i Supabase (BYPASSRLS). messages og meal_logs har id som primær nøgle og created_at.
-- * Forhåndstjek (ren læsning):
--     select table_name, column_name, data_type, column_default from information_schema.columns
--      where table_schema = 'public' and table_name in ('messages', 'meal_logs') order by table_name, ordinal_position;
-- * Dublet = samme række i alle kolonner undtagen id, created_at og read_at, landet højst 30 sekunder før en
--   ens række. Den nyeste beholdes. 30 s dækker timeout plus genforsøg; to ens måltider med længere afstand røres ikke.
--
-- RLS-NOTE: ingen politik og ingen rettighed ændres. Slettede rækker gemmes i uge50_backup (ingen adgang for
-- anon og authenticated). Klientens eget id passer i de eksisterende insert-politikker; der kræves ingen update-ret.
--
-- TILBAGERULNING (samme tekst som afsnit [F7] i tilbage\ROLLBACK-uge50.sql)
-- TILBAGE START
-- do $$ begin
--   if to_regclass('uge50_backup.messages') is not null then
--     insert into public.messages select * from uge50_backup.messages on conflict do nothing;
--   end if;
--   if to_regclass('uge50_backup.meal_logs') is not null then
--     insert into public.meal_logs select * from uge50_backup.meal_logs on conflict do nothing;
--   end if; end $$;
-- drop table if exists uge50_backup.messages;
-- drop table if exists uge50_backup.meal_logs;
-- TILBAGE SLUT

begin;

do $$
declare t text;
begin
  foreach t in array array['messages', 'meal_logs'] loop
    if to_regclass('public.' || t) is null then
      raise exception 'F7: public.% findes ikke', t;
    end if;
    if not exists (
      select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
       where c.conrelid = ('public.' || t)::regclass and c.contype = 'p'
         and array_length(c.conkey, 1) = 1 and a.attname = 'id' and a.atttypid = 'uuid'::regtype) then
      raise exception 'F7: public.%.id er ikke en uuid primær nøgle', t;
    end if;
    if not exists (select 1 from information_schema.columns where table_schema = 'public'
                   and table_name = t and column_name = 'created_at') then
      raise exception 'F7: public.% mangler created_at', t;
    end if;
  end loop;
end $$;

-- Tæl først.
select 'messages' as tabel, count(*) as f7_dubletter_der_fjernes from (
  select created_at, lead(created_at) over (partition by to_jsonb(m) - 'id' - 'created_at' - 'read_at'
         order by created_at, id) as naeste
    from public.messages m) x
 where naeste is not null and naeste - created_at <= interval '30 seconds'
union all
select 'meal_logs', count(*) from (
  select created_at, lead(created_at) over (partition by to_jsonb(l) - 'id' - 'created_at'
         order by created_at, id) as naeste
    from public.meal_logs l) x
 where naeste is not null and naeste - created_at <= interval '30 seconds';

create schema if not exists uge50_backup;
revoke all on schema uge50_backup from public, anon, authenticated;
create table if not exists uge50_backup.messages (like public.messages);
create table if not exists uge50_backup.meal_logs (like public.meal_logs);
alter table uge50_backup.messages enable row level security;
alter table uge50_backup.meal_logs enable row level security;
revoke all on uge50_backup.messages, uge50_backup.meal_logs from public, anon, authenticated;

with rangeret as (
  select id, created_at, lead(created_at) over (partition by to_jsonb(m) - 'id' - 'created_at' - 'read_at'
         order by created_at, id) as naeste
    from public.messages m),
slettet as (
  delete from public.messages m using rangeret x
   where m.id = x.id and x.naeste is not null and x.naeste - x.created_at <= interval '30 seconds'
  returning m.*)
insert into uge50_backup.messages select * from slettet;

with rangeret as (
  select id, created_at, lead(created_at) over (partition by to_jsonb(l) - 'id' - 'created_at'
         order by created_at, id) as naeste
    from public.meal_logs l),
slettet as (
  delete from public.meal_logs l using rangeret x
   where l.id = x.id and x.naeste is not null and x.naeste - x.created_at <= interval '30 seconds'
  returning l.*)
insert into uge50_backup.meal_logs select * from slettet;

comment on table uge50_backup.messages is
  'Ordre 3380 (F7): genforsøgsdubletter fjernet fra public.messages. Bruges af tilbage\ROLLBACK-uge50.sql.';
comment on table uge50_backup.meal_logs is
  'Ordre 3380 (F7): genforsøgsdubletter fjernet fra public.meal_logs. Bruges af tilbage\ROLLBACK-uge50.sql.';

commit;
