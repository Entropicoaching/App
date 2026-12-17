-- Ordre 4359: rul coachens video-kryds tilbage. Appen falder selv tilbage til localStorage uden kolonnen.
drop trigger if exists video_analyses_coach_kryds_4359 on public.video_analyses;
drop function if exists public.video_analyses_coach_kryds_4359();
alter table public.video_analyses drop column if exists coach_dismissed_at;
