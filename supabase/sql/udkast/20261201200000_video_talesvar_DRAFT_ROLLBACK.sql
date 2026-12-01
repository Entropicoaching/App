-- ORDRE 2764 · rollback af 20261201200000_video_talesvar_DRAFT.sql.
-- Fjerner tabellen, trigger og lagerets fire policies. Bucket video-talesvar og lydfilerne bliver stående
-- (Supabase tillader ikke at slette lager med SQL); uden policies kan ingen bruger læse dem. Skal bucketen
-- helt væk, tømmes og slettes den i Supabase-dashboardet efter Marcs ja.

begin;

drop policy if exists "talesvar_coach_insert" on storage.objects;
drop policy if exists "talesvar_coach_select" on storage.objects;
drop policy if exists "talesvar_coach_delete" on storage.objects;
drop policy if exists "talesvar_athlete_select_own" on storage.objects;

drop trigger if exists a_video_talesvar_kun_set on public.video_talesvar;
drop function if exists public.video_talesvar_kun_set();
drop table if exists public.video_talesvar;

commit;
