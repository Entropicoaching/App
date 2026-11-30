-- ORDRE 2673 · afventende video (upload og send) afvises af video_analyses_v3_payload_bounds.
-- UDKAST. Køres af Dhurva i Supabase efter Marcs ja, aldrig af en agent. Rollback: samme navn med _rollback.
--
-- Fejlen (Marc 30. nov. 21:10): reglen kræver for source_mode = 'athlete_submission' reps_count 1 til 20 og
-- rep_details med præcis reps_count elementer. Rækken fra buildAwaitingAnalysisRow (analysis_state =
-- 'awaiting_analysis') har ingen analyse endnu og kan aldrig opfylde det, så al send uden lokal sporing fejler.
--
-- Her genskabes reglen, så en afventende række er lovlig: schema_version 3, schema_v 3, load_kg og rpe i
-- interval, coach_note og bias_note null, reps_count null eller 0, rep_details og findings null eller tomme.
-- bar_path må være null eller et objekt inden for den gamle grænse, fordi atletens egen stangbane (U9) følger
-- med den afventende række. Alle andre rækker (complete) håndhæves præcis som før. NOT VALID bevares.

begin;

alter table public.video_analyses drop constraint if exists video_analyses_v3_payload_bounds;

alter table public.video_analyses
  add constraint video_analyses_v3_payload_bounds check (
    coalesce(source_mode, '') <> 'athlete_submission'
    or coalesce(
      case when analysis_state = 'awaiting_analysis' then
        schema_version = 3
        and schema_v = 3
        and (reps_count is null or reps_count = 0)
        and (load_kg is null or load_kg between 0 and 1000)
        and (rpe is null or rpe between 0 and 10)
        and (low_conf_pct is null or low_conf_pct between 0 and 100)
        and (position_quality_pct is null or position_quality_pct between 0 and 100)
        and (metrics is null or (jsonb_typeof(metrics) = 'object' and pg_column_size(metrics) <= 262144))
        and (findings is null or (jsonb_typeof(findings) = 'array' and jsonb_array_length(findings) = 0))
        and (rep_details is null or (jsonb_typeof(rep_details) = 'array' and jsonb_array_length(rep_details) = 0))
        and (bar_path is null or (
          jsonb_typeof(bar_path) = 'object' and pg_column_size(bar_path) <= 262144
        ))
        and coach_note is null
        and bias_note is null
      else
        schema_version = 3
        and schema_v = 3
        and reps_count between 1 and 20
        and (load_kg is null or load_kg between 0 and 1000)
        and (rpe is null or rpe between 0 and 10)
        and (low_conf_pct is null or low_conf_pct between 0 and 100)
        and (position_quality_pct is null or position_quality_pct between 0 and 100)
        and jsonb_typeof(metrics) = 'object'
        and pg_column_size(metrics) <= 262144
        and case when jsonb_typeof(findings) = 'array'
          then jsonb_array_length(findings) <= 32 and pg_column_size(findings) <= 131072
          else false
        end
        and case when jsonb_typeof(rep_details) = 'array'
          then jsonb_array_length(rep_details) = reps_count
            and pg_column_size(rep_details) <= 131072
          else false
        end
        and (bar_path is null or (
          jsonb_typeof(bar_path) = 'object' and pg_column_size(bar_path) <= 262144
        ))
        and coach_note is null
        and bias_note is null
      end, false)
  ) not valid;

commit;
