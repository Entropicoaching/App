-- 3841 UDKAST, ikke kørt. Lukker fund 1, 2, 4 og 5 fra plan/3647/RLS-LIVE-20261210.md (Hara).
-- (a) readiness_insert, custom_foods_insert, meal_templates_insert: kun egen atlet (my_athlete_id()) eller coachens egne
--     atleter (athletes.coach_id = auth.uid()). I dag kun auth.role() = 'authenticated'.
-- (b) readiness_select, custom_foods_select (is_shared bevares), meal_templates_select: coach kun egne atleter.
-- (c) truncate, references og trigger fjernes fra anon og authenticated på de otte tabeller; anon mister alt på profiles.
-- (d) handle_new_user røres ikke (dens tekst er ikke versioneret). En ny trigger efter den stopper oprettelsen,
--     hvis profilen ikke blev lavet, så en bruger aldrig står uden profil og kan indsætte sin egen med role='coach'.
-- De gamle politikker og rettigheder gemmes ordret i skemaet rls3841_backup, som anon og authenticated ikke kan se.
-- ROLLBACK-filen genskaber dem derfra. Køres som postgres i én transaktion; stopper ved første afvigelse.
begin;

-- Forhåndstjek.
do $tjek$
declare
  t text;
  p record;
  hnu record;
begin
  if to_regnamespace('rls3841_backup') is not null then
    raise exception '3841: rls3841_backup findes allerede (kørt før?). Kør ROLLBACK først.';
  end if;
  if to_regprocedure('public.my_athlete_id()') is null then
    raise exception '3841: public.my_athlete_id() mangler';
  end if;
  foreach t in array array['readiness_logs', 'custom_foods', 'meal_templates'] loop
    if not exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = t and column_name = 'athlete_id') then
      raise exception '3841: public.%.athlete_id mangler', t;
    end if;
  end loop;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'custom_foods' and column_name = 'is_shared') then
    raise exception '3841: public.custom_foods.is_shared mangler';
  end if;
  for p in select * from (values
      ('readiness_logs', 'readiness_insert', 'INSERT'), ('custom_foods', 'custom_foods_insert', 'INSERT'),
      ('meal_templates', 'meal_templates_insert', 'INSERT'), ('readiness_logs', 'readiness_select', 'SELECT'),
      ('custom_foods', 'custom_foods_select', 'SELECT'), ('meal_templates', 'meal_templates_select', 'SELECT')) v(tbl, pol, cmd)
  loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = p.tbl
                   and policyname = p.pol and cmd = p.cmd) then
      raise exception '3841: politikken % (%) på public.% findes ikke som ventet', p.pol, p.cmd, p.tbl;
    end if;
  end loop;
  foreach t in array array['athletes', 'custom_foods', 'meal_logs', 'meal_templates', 'messages', 'readiness_logs',
                           'weight_logs', 'profiles'] loop
    if to_regclass('public.' || t) is null then raise exception '3841: public.% mangler', t; end if;
  end loop;
  -- handle_new_user skal være triggeren på auth.users, og en AFTER-trigger skal fyre før den nye (navneorden).
  select tg.tgname, (tg.tgtype & 2) <> 0 as before_trigger into hnu
  from pg_trigger tg where tg.tgrelid = 'auth.users'::regclass and not tg.tgisinternal
    and tg.tgfoid = 'public.handle_new_user()'::regprocedure;
  if not found then raise exception '3841: ingen trigger på auth.users kalder public.handle_new_user()'; end if;
  if not hnu.before_trigger and hnu.tgname >= 'zz_profil_skal_findes_3841' then
    raise exception '3841: triggeren % fyrer efter den nye; vælg andet navn', hnu.tgname;
  end if;
  if exists (select 1 from auth.users u where not exists (select 1 from public.profiles pr where pr.id = u.id)) then
    raise exception '3841: der findes brugere uden profil; ret dem først';
  end if;
end
$tjek$;

-- Kopi af det, der ændres.
create schema rls3841_backup;
revoke all on schema rls3841_backup from public, anon, authenticated;
create table rls3841_backup.policies as
  select tablename::text, policyname::text, permissive, roles, cmd, qual, with_check
  from pg_policies
  where schemaname = 'public' and (tablename, policyname) in (
    ('readiness_logs', 'readiness_insert'), ('custom_foods', 'custom_foods_insert'),
    ('meal_templates', 'meal_templates_insert'), ('readiness_logs', 'readiness_select'),
    ('custom_foods', 'custom_foods_select'), ('meal_templates', 'meal_templates_select'));
create table rls3841_backup.grants as
  select c.relname::text as tablename, a.grantee::regrole::text as grantee, a.privilege_type
  from pg_class c cross join lateral aclexplode(c.relacl) a
  where c.relnamespace = 'public'::regnamespace
    and c.relname in ('athletes', 'custom_foods', 'meal_logs', 'meal_templates', 'messages', 'readiness_logs',
                      'weight_logs', 'profiles')
    and a.grantee in ('anon'::regrole, 'authenticated'::regrole);
alter table rls3841_backup.policies enable row level security;
alter table rls3841_backup.grants enable row level security;
revoke all on rls3841_backup.policies, rls3841_backup.grants from public, anon, authenticated;

-- (a) Skrivning kun for egen atlet eller coachens egne atleter.
drop policy readiness_insert on public.readiness_logs;
create policy readiness_insert on public.readiness_logs for insert to authenticated
  with check (readiness_logs.athlete_id = (select public.my_athlete_id())
    or exists (select 1 from public.athletes a where a.id = readiness_logs.athlete_id and a.coach_id = (select auth.uid())));
drop policy custom_foods_insert on public.custom_foods;
create policy custom_foods_insert on public.custom_foods for insert to authenticated
  with check (custom_foods.athlete_id = (select public.my_athlete_id())
    or exists (select 1 from public.athletes a where a.id = custom_foods.athlete_id and a.coach_id = (select auth.uid())));
drop policy meal_templates_insert on public.meal_templates;
create policy meal_templates_insert on public.meal_templates for insert to authenticated
  with check (meal_templates.athlete_id = (select public.my_athlete_id())
    or exists (select 1 from public.athletes a where a.id = meal_templates.athlete_id and a.coach_id = (select auth.uid())));

-- (b) Læsning: egen atlet, coachens egne atleter; delte fødevarer ses stadig af alle loggede ind.
drop policy readiness_select on public.readiness_logs;
create policy readiness_select on public.readiness_logs for select to authenticated
  using (readiness_logs.athlete_id = (select public.my_athlete_id())
    or exists (select 1 from public.athletes a where a.id = readiness_logs.athlete_id and a.coach_id = (select auth.uid())));
drop policy custom_foods_select on public.custom_foods;
create policy custom_foods_select on public.custom_foods for select to authenticated
  using (custom_foods.is_shared is true
    or custom_foods.athlete_id = (select public.my_athlete_id())
    or exists (select 1 from public.athletes a where a.id = custom_foods.athlete_id and a.coach_id = (select auth.uid())));
drop policy meal_templates_select on public.meal_templates;
create policy meal_templates_select on public.meal_templates for select to authenticated
  using (meal_templates.athlete_id = (select public.my_athlete_id())
    or exists (select 1 from public.athletes a where a.id = meal_templates.athlete_id and a.coach_id = (select auth.uid())));

-- (c) Rettigheder, som PostgREST aldrig bruger.
revoke truncate, references, trigger on public.athletes, public.custom_foods, public.meal_logs, public.meal_templates,
  public.messages, public.readiness_logs, public.weight_logs, public.profiles from anon, authenticated;
revoke all on public.profiles from anon;

-- (d) Ingen ny bruger uden profil.
create function public.profil_skal_findes_3841() returns trigger
  language plpgsql security definer set search_path = '' as $fn$
begin
  if not exists (select 1 from public.profiles p where p.id = new.id) then
    raise exception 'Profilen blev ikke oprettet for den nye bruger (3841)' using errcode = 'P0001';
  end if;
  return new;
end
$fn$;
revoke execute on function public.profil_skal_findes_3841() from public, anon, authenticated;
create trigger zz_profil_skal_findes_3841 after insert on auth.users
  for each row execute function public.profil_skal_findes_3841();

-- Efterkontrol.
do $efter$
declare
  t text;
begin
  if exists (select 1 from pg_policies where schemaname = 'public'
             and policyname in ('readiness_insert', 'custom_foods_insert', 'meal_templates_insert')
             and (with_check is null or with_check !~ 'my_athlete_id')) then
    raise exception '3841 efter: en insert-politik mangler ejer-tjek';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public'
             and policyname in ('readiness_select', 'custom_foods_select', 'meal_templates_select')
             and qual ~ 'profiles') then
    raise exception '3841 efter: en select-politik giver stadig alle coaches adgang';
  end if;
  foreach t in array array['athletes', 'custom_foods', 'meal_logs', 'meal_templates', 'messages', 'readiness_logs',
                           'weight_logs', 'profiles'] loop
    if has_table_privilege('anon', 'public.' || t, 'TRUNCATE')
       or has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE')
       or has_table_privilege('authenticated', 'public.' || t, 'TRIGGER')
       or has_table_privilege('authenticated', 'public.' || t, 'REFERENCES') then
      raise exception '3841 efter: public.% har stadig truncate, trigger eller references', t;
    end if;
  end loop;
  if has_table_privilege('anon', 'public.profiles', 'SELECT') or has_table_privilege('anon', 'public.profiles', 'INSERT') then
    raise exception '3841 efter: anon har stadig rettigheder på profiles';
  end if;
  if (select count(*) from rls3841_backup.policies) <> 6 then
    raise exception '3841 efter: kopien har ikke seks politikker';
  end if;
end
$efter$;

commit;
