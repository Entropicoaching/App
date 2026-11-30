-- ORDRE 2673 · rollback: genskab reglen præcis som i 20260815123142_videocoach_athlete_draft_idempotency.sql.
-- Efter rollback afvises afventende rækker igen.
begin;

alter table public.video_analyses drop constraint if exists video_analyses_v3_payload_bounds;

alter table public.video_analyses
  add constraint video_analyses_v3_payload_bounds check (
    coalesce(source_mode, '') <> 'athlete_submission'
    or coalesce((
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
    ), false)
  ) not valid;

commit;
