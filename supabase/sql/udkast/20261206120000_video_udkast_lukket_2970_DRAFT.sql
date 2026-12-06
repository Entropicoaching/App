-- ORDRE 2970 - atleten ser aldrig et udelt videoudkast, heller ikke i data. UDKAST.
-- Koeres af Dhurva i Supabase efter Marcs ja, aldrig af en agent. Rollback: samme navn med _ROLLBACK.
-- Bevis i PGlite: src/videoUdkastLukket2970.sql.test.mjs. Kan koeres to gange. Ingen ny tabel, ingen ny kolonne.
--
-- 1) get_my_video_playback_v1 giver ogsaa status og shared_at (coachens delingsfelt), og findings kun ved shared.
--    Foer: en coach_approved-raekke gav maskinens findings til atleten, selv om coachen ikke havde delt.
--    Returtypen aendres, saa funktionen droppes og oprettes igen med samme rettigheder.
-- 2) Coachens tale- og videosvar (video_talesvar, video_coachsvar og deres to buckets) kan kun laeses af atleten,
--    naar analysen er delt. Foer: atleten kunne laese raekken og lyden/videoen, saa snart coachen havde lagt den,
--    ogsaa hvis delingen bagefter fejlede. Hjaelpefunktionen er security definer, fordi atleten ikke selv har
--    select paa video_analyses.

begin;

drop function if exists public.get_my_video_playback_v1(uuid);
create function public.get_my_video_playback_v1(p_analysis_id uuid)
returns table(id uuid, lift text, variation text, load_kg numeric, rpe numeric, reps_count integer,
  rep_details jsonb, metrics jsonb, findings jsonb, bar_path jsonb, athlete_feedback jsonb,
  analyzed_at timestamptz, video_path text, status text, shared_at timestamptz)
language sql stable security definer set search_path to pg_catalog, public as $$
  select va.id, va.lift, va.variation, va.load_kg, va.rpe, va.reps_count,
    va.rep_details, va.metrics,
    case when va.status = 'shared' then va.findings else null end,
    va.bar_path,
    case when va.status = 'shared' then va.athlete_feedback else null end,
    va.analyzed_at, va.video_path, va.status::text,
    case when va.status = 'shared' then va.shared_at else null end
  from public.video_analyses va
  join public.athletes a on a.id = va.athlete_id
  where va.id = p_analysis_id and a.user_id = auth.uid() and va.status in ('shared', 'coach_approved')
  limit 1
$$;
revoke execute on function public.get_my_video_playback_v1(uuid) from public;
revoke execute on function public.get_my_video_playback_v1(uuid) from anon;
grant execute on function public.get_my_video_playback_v1(uuid) to authenticated;

create or replace function public.video_svar_delt_v1(p_analysis_id text)
returns boolean
language sql stable security definer set search_path to pg_catalog, public as $$
  select exists (
    select 1 from public.video_analyses va
    join public.athletes a on a.id = va.athlete_id
    where va.id::text = p_analysis_id and a.user_id = auth.uid() and va.status = 'shared')
$$;
revoke execute on function public.video_svar_delt_v1(text) from public;
revoke execute on function public.video_svar_delt_v1(text) from anon;
grant execute on function public.video_svar_delt_v1(text) to authenticated;

drop policy if exists video_talesvar_athlete_select on public.video_talesvar;
create policy video_talesvar_athlete_select on public.video_talesvar
  for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_talesvar.athlete_id and a.user_id = (select auth.uid()))
    and public.video_svar_delt_v1(video_talesvar.analysis_id::text));

drop policy if exists video_coachsvar_athlete_select on public.video_coachsvar;
create policy video_coachsvar_athlete_select on public.video_coachsvar
  for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_coachsvar.athlete_id and a.user_id = (select auth.uid()))
    and public.video_svar_delt_v1(video_coachsvar.analysis_id::text));

drop policy if exists "talesvar_athlete_select_own" on storage.objects;
create policy "talesvar_athlete_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'video-talesvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.user_id = (select auth.uid()))
    and public.video_svar_delt_v1((storage.foldername(objects.name))[2]));

drop policy if exists "coachsvar_athlete_select_own" on storage.objects;
create policy "coachsvar_athlete_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'video-coachsvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.user_id = (select auth.uid()))
    and public.video_svar_delt_v1((storage.foldername(objects.name))[2]));

commit;
