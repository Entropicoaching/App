-- ORDRE 2785 - rollback af 20261202200000_video_svar_samlet_DRAFT.sql (tale og tegning og kort coachvideo).
-- Fjerner begge tabeller, triggere og lagerets otte policies. Bucketerne video-talesvar og video-coachsvar og filerne
-- bliver staaende (Supabase tillader ikke at slette lager med SQL); uden policies kan ingen bruger laese dem.

begin;

-- Naegter, hvis der findes talesvar eller videosvar (Marc 3. nov. 17:50: ingen sletning). Raekker og filer bevares.
do $guard$
declare har_tale boolean := false; har_video boolean := false;
begin
  if to_regclass('public.video_talesvar') is not null then
    execute 'select exists (select 1 from public.video_talesvar)' into har_tale;
  end if;
  if to_regclass('public.video_coachsvar') is not null then
    execute 'select exists (select 1 from public.video_coachsvar)' into har_video;
  end if;
  if har_tale or har_video then
    raise exception 'Rollback nægtet: video_talesvar eller video_coachsvar har rækker (coachens svar bevares)' using errcode = 'P0001';
  end if;
end
$guard$;

drop policy if exists "talesvar_coach_insert" on storage.objects;
drop policy if exists "talesvar_coach_select" on storage.objects;
drop policy if exists "talesvar_coach_delete" on storage.objects;
drop policy if exists "talesvar_athlete_select_own" on storage.objects;
drop trigger if exists a_video_talesvar_kun_set on public.video_talesvar;
drop function if exists public.video_talesvar_kun_set();
drop table if exists public.video_talesvar;
drop policy if exists "coachsvar_coach_insert" on storage.objects;
drop policy if exists "coachsvar_coach_select" on storage.objects;
drop policy if exists "coachsvar_coach_delete" on storage.objects;
drop policy if exists "coachsvar_athlete_select_own" on storage.objects;
drop trigger if exists a_video_coachsvar_kun_set on public.video_coachsvar;
drop function if exists public.video_coachsvar_kun_set();
drop table if exists public.video_coachsvar;

commit;
