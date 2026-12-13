-- Ordre 4107: coachens Følg op og Siden sidst gemmes pr. coach, så mobil og pc viser det samme.
-- Ikke kørt; venter på Marc. Uden tabellen bruger appen localStorage som i dag.
-- art 'foelg_op': noegle = atletens id, vaerdi = {"note": "..."}; kun for coachens egne atleter.
-- art 'set_til': noegle = 'sidst', vaerdi = {"since": iso, "seenAt": iso}; kun for en bruger, der er coach for mindst én atlet.
create table public.coach_foelg_op_v1 (
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  art text not null,
  noegle text not null,
  vaerdi jsonb not null,
  opdateret timestamptz not null default now(),
  primary key (coach_id, art, noegle),
  constraint coach_foelg_op_v1_art check (art in ('foelg_op', 'set_til')),
  constraint coach_foelg_op_v1_noegle check (length(noegle) between 1 and 100),
  constraint coach_foelg_op_v1_vaerdi check (jsonb_typeof(vaerdi) = 'object' and octet_length(vaerdi::text) <= 2000)
);
alter table public.coach_foelg_op_v1 enable row level security;
revoke all on table public.coach_foelg_op_v1 from public, anon, authenticated;
-- update på alle kolonner, fordi PostgREST-upsert sætter hele rækken; politikkerne holder coach_id og nøgle på plads.
grant select, insert, update, delete on table public.coach_foelg_op_v1 to authenticated;
create policy cfo_select on public.coach_foelg_op_v1 for select to authenticated
  using (coach_id = (select auth.uid()));
create policy cfo_delete on public.coach_foelg_op_v1 for delete to authenticated
  using (coach_id = (select auth.uid()));
create policy cfo_insert on public.coach_foelg_op_v1 for insert to authenticated
  with check (coach_id = (select auth.uid()) and (
    (art = 'foelg_op' and exists (select 1 from public.athletes a where a.id::text = noegle and a.coach_id = (select auth.uid())))
    or (art = 'set_til' and noegle = 'sidst' and exists (select 1 from public.athletes a where a.coach_id = (select auth.uid())))));
create policy cfo_update on public.coach_foelg_op_v1 for update to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()) and (
    (art = 'foelg_op' and exists (select 1 from public.athletes a where a.id::text = noegle and a.coach_id = (select auth.uid())))
    or (art = 'set_til' and noegle = 'sidst' and exists (select 1 from public.athletes a where a.coach_id = (select auth.uid())))));
