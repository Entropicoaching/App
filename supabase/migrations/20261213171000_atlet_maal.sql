-- Ordre 4108: atletens "Mine mål og stævne" i databasen, så coachen ser dem. IKKE kørt; venter på Marc.
-- Felterne er de samme som i src/entropi2/profile/profileGoalsStore.mjs. Atleten læser og skriver sin egen
-- række; atletens coach læser. En anden atlet, en fremmed coach og anon ser intet.
create table public.athlete_goals_v1 (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  goal text,
  weight_class numeric,
  competition_date date,
  target_weight numeric,
  updated_at timestamptz not null default now(),
  constraint athlete_goals_v1_goal check (goal is null or (goal = btrim(goal) and char_length(goal) between 1 and 200)),
  constraint athlete_goals_v1_weight_class check (weight_class is null or (weight_class > 0 and weight_class <= 1000)),
  constraint athlete_goals_v1_target_weight check (target_weight is null or (target_weight > 0 and target_weight <= 1000))
);
alter table public.athlete_goals_v1 enable row level security;
revoke all on table public.athlete_goals_v1 from public, anon, authenticated;
grant select, insert, delete on table public.athlete_goals_v1 to authenticated;
grant update (goal, weight_class, competition_date, target_weight, updated_at) on public.athlete_goals_v1 to authenticated;
create policy agv_select on public.athlete_goals_v1 for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = athlete_id
    and (a.user_id = (select auth.uid()) or a.coach_id = (select auth.uid()))));
create policy agv_write on public.athlete_goals_v1 for all to authenticated
  using (exists (select 1 from public.athletes a where a.id = athlete_id and a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.athletes a where a.id = athlete_id and a.user_id = (select auth.uid())));
