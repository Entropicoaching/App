-- KOERT LIVE 2. dec. 2026 af Dhurva (Supabase-migration video_talesvar, efter Marcs ja 2. dec. kl. 16:1x). Kun denne del er live: tabellen
-- video_talesvar og bucketen video-talesvar. Tabellen video_coachsvar og bucketen video-coachsvar (2784) er IKKE koert; de ligger i den samlede
-- fil 20261202200000_video_svar_samlet_DRAFT.sql og venter paa Dhurva og Marcs ja. Indhold uaendret fra git-blob 095f8990 (grenen video-talesvar-migration-2780).
-- ORDRE 2764 · rollback af 20261201200000_video_talesvar_DRAFT.sql.
-- Fjerner tabellen, trigger og lagerets fire policies. Bucket video-talesvar og lydfilerne bliver stående
-- (Supabase tillader ikke at slette lager med SQL); uden policies kan ingen bruger læse dem. Skal bucketen
-- helt væk, tømmes og slettes den i Supabase-dashboardet efter Marcs ja.

begin;

-- ORDRE 2780: nægter, hvis der findes talesvar (Marc 3. nov. 17:50: ingen sletning). Rækkerne og lydfilerne bevares.
-- Skal tabellen alligevel væk, afgør Marc det særskilt, efter at talesvarene er flyttet eller bevidst opgivet.
do $guard$
declare har_raekker boolean := false;
begin
  -- Tabellen kan mangle (rollback kørt to gange); forespørgslen står i execute, så den først tolkes, når tabellen findes.
  if to_regclass('public.video_talesvar') is not null then
    execute 'select exists (select 1 from public.video_talesvar)' into har_raekker;
  end if;
  if har_raekker then
    raise exception 'Rollback nægtet: video_talesvar har rækker (coachens talesvar bevares)' using errcode = 'P0001';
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

commit;
