-- Ordre 3450: athletes.notes (coachens fritekst) må ikke kunne læses af atleten.
-- UDKAST. Køres ikke før Marc har sagt ja OG klientændringerne i plan/3450/MIGRATION.md er ude.
--
-- Hvorfor kolonnerettighed og ikke en ny politik: athletes_select bruges også af andre tabellers
-- politikker (fx meal_logs_all slår atletens række op via email). Snævres rækkeadgangen ind,
-- mister atleten sine egne logs. Postgres har ingen RLS pr. kolonne, så notes lukkes med
-- kolonnerettigheder for anon og authenticated, og coachen får notes gennem to funktioner,
-- der selv tjekker coach_id = auth.uid().
--
-- Følge: select('*') og .select() efter insert/update på athletes fejler for alle roller med 42501.
-- Nye kolonner på athletes skal herefter have deres egen grant select (kolonne).

begin;

-- Forhåndstjek: politikken er den, prøven er bygget på.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'athletes'
                 and policyname = 'athletes_select' and cmd = 'SELECT') then
    raise exception '3450: athletes_select findes ikke som forventet';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'athletes' and column_name = 'notes') then
    raise exception '3450: athletes.notes findes ikke';
  end if;
end $$;

-- Tabelrettigheden fjernes (det fjerner også evt. kolonnerettigheder), og alle kolonner undtagen notes gives igen.
revoke select on public.athletes from anon, authenticated;
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'athletes' and column_name <> 'notes';
  execute format('grant select (%s) on public.athletes to anon, authenticated', cols);
end $$;

-- Coachens læsning af noter for egne atleter.
create or replace function public.coach_athlete_notes_v1()
returns table (athlete_id uuid, notes text)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.notes from public.athletes a
  where a.coach_id = (select auth.uid())
$$;

-- Coachens skrivning med samme sammenligning som i dag (.eq('notes', gammel) / .is('notes', null)).
create or replace function public.set_athlete_notes_v1(p_athlete_id uuid, p_expected text, p_notes text)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v_notes text;
begin
  update public.athletes a set notes = p_notes
  where a.id = p_athlete_id
    and a.coach_id = (select auth.uid())
    and a.notes is not distinct from p_expected
  returning a.notes into v_notes;
  if not found then
    raise exception 'notes not saved' using errcode = 'P0002';
  end if;
  return v_notes;
end $$;

revoke all on function public.coach_athlete_notes_v1() from public, anon;
revoke all on function public.set_athlete_notes_v1(uuid, text, text) from public, anon;
grant execute on function public.coach_athlete_notes_v1() to authenticated;
grant execute on function public.set_athlete_notes_v1(uuid, text, text) to authenticated;

-- Efterkontrol: authenticated kan ikke læse notes, men alle andre kolonner.
do $$
begin
  if has_column_privilege('authenticated', 'public.athletes', 'notes', 'SELECT') then
    raise exception '3450: authenticated kan stadig læse notes';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'athletes' and column_name <> 'notes'
               and not has_column_privilege('authenticated', 'public.athletes', column_name, 'SELECT')) then
    raise exception '3450: en kolonne mangler select for authenticated';
  end if;
end $$;

commit;
