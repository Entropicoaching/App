-- Ordre 2993: kørt i prod af Dhurva 6. dec. som coach_mobility_choices_v1_2953.
create table public.coach_mobility_choices_v1 (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  coach_id uuid not null references auth.users(id),
  choices jsonb not null,
  updated_at timestamptz not null default now(),
  constraint coach_mobility_choices_v1_payload check (
    jsonb_typeof(choices) = 'object' and octet_length(choices::text) <= 4000)
);
alter table public.coach_mobility_choices_v1 enable row level security;
revoke all on table public.coach_mobility_choices_v1 from public, anon, authenticated;
grant select, insert, delete on table public.coach_mobility_choices_v1 to authenticated;
grant update (coach_id, choices, updated_at) on public.coach_mobility_choices_v1 to authenticated;
create policy cmc_select on public.coach_mobility_choices_v1 for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = coach_mobility_choices_v1.coach_id
    and (a.user_id = (select auth.uid()) or a.coach_id = (select auth.uid()))));
create policy cmc_write on public.coach_mobility_choices_v1 for all to authenticated
  using (coach_id = (select auth.uid()) and exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = (select auth.uid())))
  with check (coach_id = (select auth.uid()) and exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = (select auth.uid())));
