-- Koert live af Dhurva 3. dec. 2026 kl. 17:3x med Marcs ja ("1", MARC-SVAR-20261203.md).
-- Atleten maa afspille egne videoer ogsaa med status coach_approved; athlete_feedback kun ved shared.
-- Skal i appens supabase/migrations ved naeste app-ordre (navn: 20261203173500_video_atlet_afspilning_coach_approved.sql).
CREATE OR REPLACE FUNCTION public.get_my_video_playback_v1(p_analysis_id uuid)
 RETURNS TABLE(id uuid, lift text, variation text, load_kg numeric, rpe numeric, reps_count integer, rep_details jsonb, metrics jsonb, findings jsonb, bar_path jsonb, athlete_feedback jsonb, analyzed_at timestamp with time zone, video_path text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $function$
  select va.id, va.lift, va.variation, va.load_kg, va.rpe, va.reps_count,
    va.rep_details, va.metrics, va.findings, va.bar_path,
    case when va.status = 'shared' then va.athlete_feedback else null end,
    va.analyzed_at, va.video_path
  from public.video_analyses va
  join public.athletes a on a.id = va.athlete_id
  where va.id = p_analysis_id and a.user_id = auth.uid() and va.status in ('shared', 'coach_approved')
  limit 1
$function$;

CREATE OR REPLACE FUNCTION public.may_play_my_video_v1(p_video_path text)
 RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $function$
  select coalesce(length(p_video_path) between 40 and 120, false) and exists (
    select 1 from public.video_analyses va
    join public.athletes a on a.id = va.athlete_id
    where va.video_path = p_video_path and a.user_id = auth.uid() and va.status in ('shared', 'coach_approved'))
$function$;
