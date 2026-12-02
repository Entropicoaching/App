-- ORDRE 2784 · rollback af 20261202100000_video_coachsvar_DRAFT.sql. Rører ikke talesvar (2764).
-- Fjerner tabellen, trigger og lagerets fire policies. Bucket video-coachsvar og filerne bliver stående
-- (Supabase tillader ikke at slette lager med SQL); uden policies kan ingen bruger læse dem.

begin;

-- Nægter, hvis der findes videosvar (Marc 3. nov. 17:50: ingen sletning). Rækkerne og filerne bevares.
do $guard$
declare har_raekker boolean := false;
begin
  if to_regclass('public.video_coachsvar') is not null then
    execute 'select exists (select 1 from public.video_coachsvar)' into har_raekker;
  end if;
  if har_raekker then
    raise exception 'Rollback nægtet: video_coachsvar har rækker (coachens videosvar bevares)' using errcode = 'P0001';
  end if;
end
$guard$;

drop policy if exists "coachsvar_coach_insert" on storage.objects;
drop policy if exists "coachsvar_coach_select" on storage.objects;
drop policy if exists "coachsvar_coach_delete" on storage.objects;
drop policy if exists "coachsvar_athlete_select_own" on storage.objects;

drop trigger if exists a_video_coachsvar_kun_set on public.video_coachsvar;
drop function if exists public.video_coachsvar_kun_set();
drop table if exists public.video_coachsvar;

commit;
