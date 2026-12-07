-- Kopi til prøver (ordre 3182). Kørt i prod af Dhurva 5. dec. 2026 kl. 18:19 som weekly_checkin_v1_2944 (version 20261205171921), jf. MARC-SVAR-20261205.md.
-- UDKAST ordre 2944 (Marc 4. dec.: "2 er mere langtidsholdbar", egen tabel frem for besked). Køres kun efter Marcs ja; Dhurva kører den.
-- Ugentligt check-in som tabel: én række pr. atlet og uge (mandag), svarene som tal, kommentaren som tekst.
-- Felterne er de samme som formen i dag (src/entropi2/checkin/WeeklyCheckIn.mjs:85-94, weeklyDraft.mjs:3-4):
--   sleep_hours 0 til 24 i trin på 0,5; energy 1 til 5; stress 1 til 5; pain 0 til 10; comment højst 2000 tegn. Alle valgfrie, men mindst ét svar.
-- Kræver public.athletes(id uuid, user_id uuid, coach_id uuid), auth.uid(), rollerne authenticated og anon.
-- RLS: atleten læser, opretter og retter egne rækker; coachen læser sine atleters rækker (samme mønster som readiness_logs:
-- athletes.user_id = auth.uid() for atleten, athletes.coach_id = auth.uid() for coachen). Ingen sletning for brugere.
-- Rækken findes først, når atleten trykker Send; kladden bliver på telefonen indtil da (sent_at = sidste afsendelse).
-- Tilbagerulning: ROLLBACK.sql ved siden af. Prøve: weekly_checkin_v1.rls.test.mjs.
begin;

create table public.weekly_checkin_v1 (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  week_start date not null,
  sleep_hours numeric(3,1),
  energy smallint,
  stress smallint,
  pain smallint,
  comment text,
  created_at timestamptz not null default now(),
  sent_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint weekly_checkin_v1_uge_er_mandag check (extract(isodow from week_start) = 1),
  constraint weekly_checkin_v1_soevn check (sleep_hours is null or (sleep_hours between 0 and 24 and sleep_hours * 2 = trunc(sleep_hours * 2))),
  constraint weekly_checkin_v1_energi check (energy is null or energy between 1 and 5),
  constraint weekly_checkin_v1_stress check (stress is null or stress between 1 and 5),
  constraint weekly_checkin_v1_smerte check (pain is null or pain between 0 and 10),
  constraint weekly_checkin_v1_kommentar check (comment is null or char_length(comment) <= 2000),
  constraint weekly_checkin_v1_mindst_et_svar check (
    sleep_hours is not null or energy is not null or stress is not null or pain is not null
    or nullif(btrim(comment), '') is not null),
  constraint weekly_checkin_v1_en_pr_uge unique (athlete_id, week_start)
);

comment on table public.weekly_checkin_v1 is 'Atletens ugentlige check-in (ordre 2944). Én række pr. atlet og mandag. Tal i kolonner, kun kommentaren er fri tekst.';

-- Coachens oversigt: seneste uge på tværs af egne atleter. (athlete_id, week_start) dækkes af unik-indekset.
create index weekly_checkin_v1_uge_idx on public.weekly_checkin_v1 (week_start desc);

-- Atleten må ikke flytte rækken til en anden uge eller atlet, og created_at står fast; updated_at og sent_at sættes af serveren.
create function public.weekly_checkin_v1_touch() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if new.athlete_id is distinct from old.athlete_id or new.week_start is distinct from old.week_start then
    raise exception 'weekly_checkin_v1: atlet og uge kan ikke ændres' using errcode = '42501';
  end if;
  new.id := old.id;
  new.created_at := old.created_at;
  new.updated_at := now();
  new.sent_at := now();
  return new;
end $$;

create trigger weekly_checkin_v1_touch before update on public.weekly_checkin_v1
  for each row execute function public.weekly_checkin_v1_touch();

alter table public.weekly_checkin_v1 enable row level security;

revoke all on public.weekly_checkin_v1 from public, anon, authenticated;
grant select, insert, update on public.weekly_checkin_v1 to authenticated;

create policy weekly_checkin_v1_atlet_laeser on public.weekly_checkin_v1 for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = athlete_id and a.user_id = (select auth.uid())));

create policy weekly_checkin_v1_coach_laeser on public.weekly_checkin_v1 for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = (select auth.uid())));

create policy weekly_checkin_v1_atlet_opretter on public.weekly_checkin_v1 for insert to authenticated
  with check (exists (select 1 from public.athletes a where a.id = athlete_id and a.user_id = (select auth.uid())));

create policy weekly_checkin_v1_atlet_retter on public.weekly_checkin_v1 for update to authenticated
  using (exists (select 1 from public.athletes a where a.id = athlete_id and a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.athletes a where a.id = athlete_id and a.user_id = (select auth.uid())));

commit;
