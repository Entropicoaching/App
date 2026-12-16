-- Ordre 4256: coachen kan altid fjerne sit tal (messages.read_by_coach) på egne atleters beskeder og pasnoter.
-- IKKE KØRT af ordren. Dhurva kører den efter KONTROL PASS og efter et blik på pg_policies for public.messages.
--
-- Hvorfor: tallet regnes af atletbeskeder med read_by_coach falsk (src/entropi2/coach/ulaesteTal.mjs).
-- Grundskemaet og politikkerne for messages ligger ikke i repoet, så det er ikke bevist, at coachen må
-- skrive read_by_coach i produktion. Uden en opdateringspolitik afviser RLS stille (0 rækker), og tallet
-- bliver stående. Filen gør reglen eksplicit og lukker samtidig for, at atleten kan sætte coachens felt.
--
-- Additiv og kan køres igen: én ny politik og én ny trigger. Ingen data ændres, ingen eksisterende politik fjernes.

-- 1) Coachen må opdatere beskeder på egne atleter (aldrig andres). Kolonnerne holdes i ro af triggeren nedenfor.
drop policy if exists messages_coach_laest_4256 on public.messages;
create policy messages_coach_laest_4256 on public.messages
for update to authenticated
using (exists (select 1 from public.athletes a where a.id = messages.athlete_id and a.coach_id = (select auth.uid())))
with check (exists (select 1 from public.athletes a where a.id = messages.athlete_id and a.coach_id = (select auth.uid())));

-- 2) Vagt: atleten kan ikke ændre read_by_coach; coachen kan kun ændre read_by_coach og pinned.
--    service_role (auth.uid() null) og en bruger, der er både coach og atlet på rækken, slipper som i dag.
create or replace function public.messages_laest_vagt_4256()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  er_coach boolean := false;
  er_atlet boolean := false;
begin
  if uid is null then return new; end if;
  select coalesce(a.coach_id = uid, false), coalesce(a.user_id = uid, false)
    into er_coach, er_atlet
    from public.athletes a where a.id = old.athlete_id;
  er_coach := coalesce(er_coach, false);
  er_atlet := coalesce(er_atlet, false);
  if er_atlet and not er_coach and new.read_by_coach is distinct from old.read_by_coach then
    raise exception 'Kun coachen kan markere en besked som læst af coach' using errcode = '42501';
  end if;
  if er_coach and not er_atlet
     and (to_jsonb(new) - 'read_by_coach' - 'pinned' - 'updated_at')
         is distinct from (to_jsonb(old) - 'read_by_coach' - 'pinned' - 'updated_at') then
    raise exception 'Coachen kan kun markere en besked som læst eller fastgjort' using errcode = '42501';
  end if;
  return new;
end
$$;

drop trigger if exists messages_laest_vagt_4256 on public.messages;
create trigger messages_laest_vagt_4256
before update on public.messages
for each row execute function public.messages_laest_vagt_4256();
