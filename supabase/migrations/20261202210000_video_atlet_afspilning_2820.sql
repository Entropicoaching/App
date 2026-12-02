-- ORDRE 2820 (Dhurva koerte den live 2. dec. 2026; ligger her som koert migration). Rollback: supabase/sql/udkast/20261202_video_atlet_afspilning_2820_rollback.sql.
-- Atleten ser sin egen delte video med stangbane og analyse. To læse-funktioner, ingen ny tabel, ingen ny kolonne,
-- ingen ændring af politikker på video_analyses. Kan køres to gange (create or replace). Rollback i *_rollback.sql.
--
-- 1) get_my_video_playback_v1: analysen bag én delt video, kun for atleten selv (athletes.user_id = auth.uid()),
--    kun status 'shared' (coachen har svaret). Giver video_path, så appen kan bede videolageret om en kort adresse.
-- 2) may_play_my_video_v1: videolagerets spørgsmål "må denne bruger hente klippet?" for atletens egne delte klip.
--    Workeren har ingen service-nøgle; den kalder funktionen med brugerens eget token.

create or replace function public.get_my_video_playback_v1(p_analysis_id uuid)
returns table(id uuid, lift text, variation text, load_kg numeric, rpe numeric, reps_count integer,
  rep_details jsonb, metrics jsonb, findings jsonb, bar_path jsonb, athlete_feedback jsonb,
  analyzed_at timestamptz, video_path text)
language sql stable security definer set search_path to pg_catalog, public as $$
  select va.id, va.lift, va.variation, va.load_kg, va.rpe, va.reps_count,
    va.rep_details, va.metrics, va.findings, va.bar_path, va.athlete_feedback,
    va.analyzed_at, va.video_path
  from public.video_analyses va
  join public.athletes a on a.id = va.athlete_id
  where va.id = p_analysis_id and a.user_id = auth.uid() and va.status = 'shared'
  limit 1
$$;
revoke execute on function public.get_my_video_playback_v1(uuid) from public;
revoke execute on function public.get_my_video_playback_v1(uuid) from anon;
grant execute on function public.get_my_video_playback_v1(uuid) to authenticated;

create or replace function public.may_play_my_video_v1(p_video_path text)
returns boolean
language sql stable security definer set search_path to pg_catalog, public as $$
  select coalesce(length(p_video_path) between 40 and 120, false) and exists (
    select 1 from public.video_analyses va
    join public.athletes a on a.id = va.athlete_id
    where va.video_path = p_video_path and a.user_id = auth.uid() and va.status = 'shared')
$$;
revoke execute on function public.may_play_my_video_v1(text) from public;
revoke execute on function public.may_play_my_video_v1(text) from anon;
grant execute on function public.may_play_my_video_v1(text) to authenticated;
