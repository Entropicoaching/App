-- meet_results-grundtabellen fra plan/3182 (før 2948), som i plan/MIGRATIONSPAKKE-uge50/bevis. Kun til PGlite-prøver, ordre 3380a.
create table public.meet_results(
    id uuid primary key default gen_random_uuid(),
    athlete_id uuid not null references public.athletes(id),
    meet_date date not null, meet_name text, meet_type text not null default 'sbd',
    squat numeric, bench numeric, deadlift numeric, total numeric, bodyweight numeric, notes text,
    created_at timestamptz not null default now());
  alter table public.meet_results enable row level security;
  create policy meet_results_select on public.meet_results for select using (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid())
    or athlete_id = public.my_athlete_id());
  create policy meet_results_coach_insert on public.meet_results for insert with check (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()));
  create policy meet_results_coach_update on public.meet_results for update using (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()));
  create policy meet_results_coach_delete on public.meet_results for delete using (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()));