-- ORDRE 2970 - rollback af 20261206120000_video_udkast_lukket_2970_DRAFT.sql. Giver praecis det, der koerer live
-- i dag: afspilningen fra 20261203173500 og atletens laeseregler fra 20261202200000_video_svar_samlet_DRAFT.sql.

begin;

drop function if exists public.get_my_video_playback_v1(uuid);
create function public.get_my_video_playback_v1(p_analysis_id uuid)
returns table(id uuid, lift text, variation text, load_kg numeric, rpe numeric, reps_count integer,
  rep_details jsonb, metrics jsonb, findings jsonb, bar_path jsonb, athlete_feedback jsonb,
  analyzed_at timestamptz, video_path text)
language sql stable security definer set search_path to pg_catalog, public as $$
  select va.id, va.lift, va.variation, va.load_kg, va.rpe, va.reps_count,
    va.rep_details, va.metrics, va.findings, va.bar_path,
    case when va.status = 'shared' then va.athlete_feedback else null end,
    va.analyzed_at, va.video_path
  from public.video_analyses va
  join public.athletes a on a.id = va.athlete_id
  where va.id = p_analysis_id and a.user_id = auth.uid() and va.status in ('shared', 'coach_approved')
  limit 1
$$;
revoke execute on function public.get_my_video_playback_v1(uuid) from public;
revoke execute on function public.get_my_video_playback_v1(uuid) from anon;
grant execute on function public.get_my_video_playback_v1(uuid) to authenticated;

drop policy if exists video_talesvar_athlete_select on public.video_talesvar;
create policy video_talesvar_athlete_select on public.video_talesvar
  for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_talesvar.athlete_id and a.user_id = (select auth.uid())));

drop policy if exists video_coachsvar_athlete_select on public.video_coachsvar;
create policy video_coachsvar_athlete_select on public.video_coachsvar
  for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_coachsvar.athlete_id and a.user_id = (select auth.uid())));

drop policy if exists "talesvar_athlete_select_own" on storage.objects;
create policy "talesvar_athlete_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'video-talesvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.user_id = (select auth.uid())));

drop policy if exists "coachsvar_athlete_select_own" on storage.objects;
create policy "coachsvar_athlete_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'video-coachsvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.user_id = (select auth.uid())));

drop function if exists public.video_svar_delt_v1(text);

commit;
