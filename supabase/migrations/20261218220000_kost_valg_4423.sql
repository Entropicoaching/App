-- Ordre 4423 (Marc 18. dec.: "kan vi lave en bedre måde / interfase hvor atleten måske kunne ønske måltider mere
-- effektivt og evt selv vælge fx mellem 2 til 3 måltider"). Køres af Dhurva efter KONTROL PASS; ikke kørt i ordren.
-- 1) kost_valg_v1_alternativer: coachens 2 til 3 retter pr. måltid i en dagsversion (kostplan_v1_versions). Hvert
--    alternativ er ét måltid i kostplanens kontrakt (kostplan_v1_valid_meals). Coachen skriver dem, mens planen er et
--    forslag; når coachen sender ugen (godkendelse som i dag), er de låst, og atleten kan læse dem.
-- 2) kost_valg_v1_valg: atletens valg pr. dagsversion og måltid. Intet valg betyder alternativ 0. Atleten skriver kun
--    egne valg i egne godkendte uger; coachen læser.
-- 3) kost_oensker_v1: atletens ønskeretter (ret fra tidligere uger eller fritekst på højst 80 tegn) og "vil ikke have"
--    pr. vare. Atleten skriver egne; coachen læser (generatoren og kost-skillen bruger dem).
begin;

create table public.kost_valg_v1_alternativer (
  version_id uuid not null references public.kostplan_v1_versions(id) on delete cascade,
  dagtype smallint not null check (dagtype between 0 and 6),
  maaltid_nr smallint not null check (maaltid_nr between 0 and 7),
  alternativ_nr smallint not null check (alternativ_nr between 0 and 2),
  meal jsonb not null check (jsonb_typeof(meal) = 'object' and public.kostplan_v1_valid_meals(jsonb_build_array(meal))),
  created_at timestamptz not null default clock_timestamp(),
  primary key (version_id, maaltid_nr, alternativ_nr)
);

create table public.kost_valg_v1_valg (
  version_id uuid not null,
  maaltid_nr smallint not null,
  alternativ_nr smallint not null check (alternativ_nr between 0 and 2),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  valgt_at timestamptz not null default clock_timestamp(),
  primary key (version_id, maaltid_nr),
  foreign key (version_id, maaltid_nr, alternativ_nr)
    references public.kost_valg_v1_alternativer(version_id, maaltid_nr, alternativ_nr) on delete cascade
);
create index kost_valg_v1_valg_athlete on public.kost_valg_v1_valg (athlete_id);

create table public.kost_oensker_v1 (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  slags text not null check (slags in ('ret', 'tekst', 'vil_ikke')),
  maaltid text check (maaltid in ('morgenmad', 'frokost', 'aftensmad', 'snack')),
  varer jsonb,
  tekst text check (tekst is null or (char_length(tekst) between 1 and 80 and tekst ~ '[^[:space:]]')),
  created_at timestamptz not null default clock_timestamp(),
  -- KONTROL 4423: varer er en liste af korte tekster (varenavne), aldrig tal, objekter eller store tekster.
  check (varer is null or (octet_length(varer::text) <= 1000
    and not jsonb_path_exists(varer, '$[*] ? (@.type() != "string" || @.size() > 60)')
    and not jsonb_path_exists(varer, '$[*] ? (@.type() == "string" && !(@ like_regex "^.{1,60}$"))'))),
  check (
    (slags = 'ret' and maaltid is not null and tekst is null and jsonb_typeof(varer) = 'array'
      and jsonb_array_length(varer) between 1 and 8)
    or (slags = 'tekst' and tekst is not null and varer is null)
    or (slags = 'vil_ikke' and tekst is null and maaltid is null and jsonb_typeof(varer) = 'array'
      and jsonb_array_length(varer) = 1)
  )
);
create index kost_oensker_v1_athlete on public.kost_oensker_v1 (athlete_id);

alter table public.kost_valg_v1_alternativer enable row level security;
alter table public.kost_valg_v1_valg enable row level security;
alter table public.kost_oensker_v1 enable row level security;

revoke all on public.kost_valg_v1_alternativer, public.kost_valg_v1_valg, public.kost_oensker_v1 from public, anon, authenticated;
grant select, insert, delete on public.kost_valg_v1_alternativer to authenticated;
grant select, insert, delete on public.kost_valg_v1_valg to authenticated;
grant update (alternativ_nr, valgt_at) on public.kost_valg_v1_valg to authenticated;
grant select, insert, delete on public.kost_oensker_v1 to authenticated;

-- Alternativer: coachen læser altid sine atleters; atleten kun i godkendte planer. Coachen skriver kun i forslag.
create policy kost_valg_v1_alternativer_read on public.kost_valg_v1_alternativer for select to authenticated
using (exists (
  select 1 from public.kostplan_v1_versions v
  join public.kostplan_v1_plans p on p.id = v.plan_id
  join public.athletes a on a.id = p.athlete_id
  where v.id = kost_valg_v1_alternativer.version_id
    and (a.coach_id = (select auth.uid()) or (a.user_id = (select auth.uid()) and p.status = 'godkendt'))));
create policy kost_valg_v1_alternativer_insert on public.kost_valg_v1_alternativer for insert to authenticated
with check (exists (
  select 1 from public.kostplan_v1_versions v
  join public.kostplan_v1_plans p on p.id = v.plan_id
  join public.athletes a on a.id = p.athlete_id
  where v.id = kost_valg_v1_alternativer.version_id and p.status = 'forslag' and a.coach_id = (select auth.uid())));
create policy kost_valg_v1_alternativer_delete on public.kost_valg_v1_alternativer for delete to authenticated
using (exists (
  select 1 from public.kostplan_v1_versions v
  join public.kostplan_v1_plans p on p.id = v.plan_id
  join public.athletes a on a.id = p.athlete_id
  where v.id = kost_valg_v1_alternativer.version_id and p.status = 'forslag' and a.coach_id = (select auth.uid())));

-- Valg: atleten skriver kun egne valg i egne godkendte uger; coachen læser.
create policy kost_valg_v1_valg_read on public.kost_valg_v1_valg for select to authenticated
using (exists (select 1 from public.athletes a where a.id = kost_valg_v1_valg.athlete_id
  and (a.user_id = (select auth.uid()) or a.coach_id = (select auth.uid()))));
create policy kost_valg_v1_valg_insert on public.kost_valg_v1_valg for insert to authenticated
with check (exists (
  select 1 from public.kostplan_v1_versions v
  join public.kostplan_v1_plans p on p.id = v.plan_id
  join public.athletes a on a.id = p.athlete_id
  where v.id = kost_valg_v1_valg.version_id and p.athlete_id = kost_valg_v1_valg.athlete_id
    and p.status = 'godkendt' and a.user_id = (select auth.uid())));
create policy kost_valg_v1_valg_update on public.kost_valg_v1_valg for update to authenticated
using (exists (select 1 from public.athletes a where a.id = kost_valg_v1_valg.athlete_id and a.user_id = (select auth.uid())))
with check (exists (
  select 1 from public.kostplan_v1_versions v
  join public.kostplan_v1_plans p on p.id = v.plan_id
  join public.athletes a on a.id = p.athlete_id
  where v.id = kost_valg_v1_valg.version_id and p.athlete_id = kost_valg_v1_valg.athlete_id
    and p.status = 'godkendt' and a.user_id = (select auth.uid())));
create policy kost_valg_v1_valg_delete on public.kost_valg_v1_valg for delete to authenticated
using (exists (select 1 from public.athletes a where a.id = kost_valg_v1_valg.athlete_id and a.user_id = (select auth.uid())));

-- Ønsker: atleten skriver og læser egne; coachen læser.
create policy kost_oensker_v1_read on public.kost_oensker_v1 for select to authenticated
using (exists (select 1 from public.athletes a where a.id = kost_oensker_v1.athlete_id
  and (a.user_id = (select auth.uid()) or a.coach_id = (select auth.uid()))));
create policy kost_oensker_v1_insert on public.kost_oensker_v1 for insert to authenticated
with check (exists (select 1 from public.athletes a where a.id = kost_oensker_v1.athlete_id and a.user_id = (select auth.uid())));
create policy kost_oensker_v1_delete on public.kost_oensker_v1 for delete to authenticated
using (exists (select 1 from public.athletes a where a.id = kost_oensker_v1.athlete_id and a.user_id = (select auth.uid())));

commit;
