-- Ordre 3450: rollback. Giver tabelrettigheden tilbage som før og fjerner coachens to notefunktioner.
begin;
revoke select on public.athletes from anon, authenticated;
grant select on public.athletes to anon, authenticated;
drop function if exists public.set_athlete_notes_v1(uuid, text, text);
drop function if exists public.coach_athlete_notes_v1();
do $$
begin
  if not has_column_privilege('authenticated', 'public.athletes', 'notes', 'SELECT') then
    raise exception '3450 rollback: notes er stadig lukket';
  end if;
end $$;
commit;
