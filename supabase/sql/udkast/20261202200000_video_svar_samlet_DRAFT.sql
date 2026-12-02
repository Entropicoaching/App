-- ORDRE 2785 - tale og tegning (2764/2780) og kort coachvideo (2784) i EN fil, EN transaktion.
-- UDKAST. Koeres af Dhurva i Supabase efter Marcs ja, aldrig af en agent. Rollback: samme navn med _ROLLBACK.
-- Samler 20261201200000_video_talesvar_DRAFT.sql og 20261202100000_video_coachsvar_DRAFT.sql uden at aendre dem.
-- Kan koeres to gange. video_analyses roeres ikke, saa video_analyses_v3_payload_bounds gaelder uaendret.
-- Opretter: tabellerne video_talesvar og video_coachsvar, bucketerne video-talesvar (lyd, 10 MB) og video-coachsvar
-- (video, 15 MB), begge private, med RLS for atleten selv og atletens coach.

begin;

-- DEL 1: tale og tegning (2764/2780)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('video-talesvar', 'video-talesvar', false, 10485760, array['audio/webm', 'audio/ogg', 'audio/mp4'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['audio/webm', 'audio/ogg', 'audio/mp4'];

create table if not exists public.video_talesvar (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references public.video_analyses(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  coach_id uuid not null default auth.uid(),
  lift text check (lift is null or char_length(lift) <= 40),
  -- Atleten læser ikke video_analyses direkte (kun via RPC uden video_path), så klippets sti følger med her.
  video_path text not null check (char_length(video_path) <= 300),
  audio_path text not null unique
    check (audio_path ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(webm|ogg|m4a)$'),
  audio_mime text not null check (audio_mime in ('audio/webm', 'audio/ogg', 'audio/mp4')),
  duration_ms integer not null check (duration_ms between 1000 and 300000),
  events jsonb not null default '[]'::jsonb
    check (jsonb_typeof(events) = 'array' and jsonb_array_length(events) <= 4000 and pg_column_size(events) <= 262144),
  focus text check (focus is null or char_length(focus) <= 140),
  created_at timestamptz not null default now(),
  athlete_seen_at timestamptz,
  check (split_part(audio_path, '/', 1) = athlete_id::text),
  check (split_part(video_path, '/', 1) = athlete_id::text),
  check (split_part(audio_path, '/', 2) = analysis_id::text),
  check (split_part(split_part(audio_path, '/', 3), '.', 1) = id::text)
);
create index if not exists video_talesvar_athlete_created on public.video_talesvar (athlete_id, created_at desc);
create index if not exists video_talesvar_analysis on public.video_talesvar (analysis_id);

alter table public.video_talesvar enable row level security;
revoke all on public.video_talesvar from anon;
grant select, insert, update, delete on public.video_talesvar to authenticated;

-- Coachen: læse, lægge og fjerne for sine egne atleter, og kun på en video fra samme atlet.
drop policy if exists video_talesvar_coach_select on public.video_talesvar;
create policy video_talesvar_coach_select on public.video_talesvar
  for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_talesvar.athlete_id and a.coach_id = (select auth.uid())));

drop policy if exists video_talesvar_coach_insert on public.video_talesvar;
create policy video_talesvar_coach_insert on public.video_talesvar
  for insert to authenticated
  with check (coach_id = (select auth.uid())
    and athlete_seen_at is null
    and exists (select 1 from public.athletes a where a.id = video_talesvar.athlete_id and a.coach_id = (select auth.uid()))
    and exists (select 1 from public.video_analyses v where v.id = video_talesvar.analysis_id and v.athlete_id = video_talesvar.athlete_id
      and v.video_path = video_talesvar.video_path));

drop policy if exists video_talesvar_coach_delete on public.video_talesvar;
create policy video_talesvar_coach_delete on public.video_talesvar
  for delete to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_talesvar.athlete_id and a.coach_id = (select auth.uid())));

-- Atleten: læse sine egne og markere dem set.
drop policy if exists video_talesvar_athlete_select on public.video_talesvar;
create policy video_talesvar_athlete_select on public.video_talesvar
  for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_talesvar.athlete_id and a.user_id = (select auth.uid())));

drop policy if exists video_talesvar_athlete_seen on public.video_talesvar;
create policy video_talesvar_athlete_seen on public.video_talesvar
  for update to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_talesvar.athlete_id and a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.athletes a where a.id = video_talesvar.athlete_id and a.user_id = (select auth.uid())));

-- Kun athlete_seen_at må ændres, og kun fra tom til et tidspunkt. Service-rollen (auth.uid() er null) går fri.
create or replace function public.video_talesvar_kun_set()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
begin
  if (select auth.uid()) is null then return new; end if;
  if new.id is distinct from old.id or new.analysis_id is distinct from old.analysis_id
     or new.athlete_id is distinct from old.athlete_id or new.coach_id is distinct from old.coach_id
     or new.lift is distinct from old.lift or new.video_path is distinct from old.video_path or new.audio_path is distinct from old.audio_path
     or new.audio_mime is distinct from old.audio_mime or new.duration_ms is distinct from old.duration_ms
     or new.events is distinct from old.events or new.focus is distinct from old.focus
     or new.created_at is distinct from old.created_at
     or old.athlete_seen_at is not null or new.athlete_seen_at is null then
    raise exception 'Kun "set" kan ændres på et talesvar' using errcode = '42501';
  end if;
  return new;
end
$function$;

drop trigger if exists a_video_talesvar_kun_set on public.video_talesvar;
create trigger a_video_talesvar_kun_set before update on public.video_talesvar
  for each row execute function public.video_talesvar_kun_set();

-- Lageret: coachen lægger og læser lyd i sin egen atlets mappe; atleten læser kun sin egen mappe.
drop policy if exists "talesvar_coach_insert" on storage.objects;
create policy "talesvar_coach_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'video-talesvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.coach_id = (select auth.uid())));

drop policy if exists "talesvar_coach_select" on storage.objects;
create policy "talesvar_coach_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'video-talesvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.coach_id = (select auth.uid())));

drop policy if exists "talesvar_coach_delete" on storage.objects;
create policy "talesvar_coach_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'video-talesvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.coach_id = (select auth.uid())));

drop policy if exists "talesvar_athlete_select_own" on storage.objects;
create policy "talesvar_athlete_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'video-talesvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.user_id = (select auth.uid())));

-- DEL 2: kort coachvideo (2784)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('video-coachsvar', 'video-coachsvar', false, 15728640, array['video/webm', 'video/mp4'])
on conflict (id) do update set public = false, file_size_limit = 15728640,
  allowed_mime_types = array['video/webm', 'video/mp4'];

create table if not exists public.video_coachsvar (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references public.video_analyses(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  coach_id uuid not null default auth.uid(),
  lift text check (lift is null or char_length(lift) <= 40),
  video_path text not null unique
    check (video_path ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(webm|mp4)$'),
  video_mime text not null check (video_mime in ('video/webm', 'video/mp4')),
  size_bytes bigint not null check (size_bytes between 1 and 15728640),
  duration_ms integer not null check (duration_ms between 1000 and 60000),
  focus text check (focus is null or char_length(focus) <= 140),
  created_at timestamptz not null default now(),
  athlete_seen_at timestamptz,
  check (split_part(video_path, '/', 1) = athlete_id::text),
  check (split_part(video_path, '/', 2) = analysis_id::text),
  check (split_part(split_part(video_path, '/', 3), '.', 1) = id::text)
);
create index if not exists video_coachsvar_athlete_created on public.video_coachsvar (athlete_id, created_at desc);
create index if not exists video_coachsvar_analysis on public.video_coachsvar (analysis_id);

alter table public.video_coachsvar enable row level security;
revoke all on public.video_coachsvar from anon;
grant select, insert, update, delete on public.video_coachsvar to authenticated;

-- Coachen: læse, lægge og fjerne for sine egne atleter, og kun på en måling fra samme atlet.
drop policy if exists video_coachsvar_coach_select on public.video_coachsvar;
create policy video_coachsvar_coach_select on public.video_coachsvar
  for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_coachsvar.athlete_id and a.coach_id = (select auth.uid())));

drop policy if exists video_coachsvar_coach_insert on public.video_coachsvar;
create policy video_coachsvar_coach_insert on public.video_coachsvar
  for insert to authenticated
  with check (coach_id = (select auth.uid())
    and athlete_seen_at is null
    and exists (select 1 from public.athletes a where a.id = video_coachsvar.athlete_id and a.coach_id = (select auth.uid()))
    and exists (select 1 from public.video_analyses v where v.id = video_coachsvar.analysis_id and v.athlete_id = video_coachsvar.athlete_id));

drop policy if exists video_coachsvar_coach_delete on public.video_coachsvar;
create policy video_coachsvar_coach_delete on public.video_coachsvar
  for delete to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_coachsvar.athlete_id and a.coach_id = (select auth.uid())));

-- Atleten: læse sine egne og markere dem set.
drop policy if exists video_coachsvar_athlete_select on public.video_coachsvar;
create policy video_coachsvar_athlete_select on public.video_coachsvar
  for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_coachsvar.athlete_id and a.user_id = (select auth.uid())));

drop policy if exists video_coachsvar_athlete_seen on public.video_coachsvar;
create policy video_coachsvar_athlete_seen on public.video_coachsvar
  for update to authenticated
  using (exists (select 1 from public.athletes a where a.id = video_coachsvar.athlete_id and a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.athletes a where a.id = video_coachsvar.athlete_id and a.user_id = (select auth.uid())));

-- Kun athlete_seen_at må ændres, og kun fra tom til et tidspunkt. Service-rollen (auth.uid() er null) går fri.
create or replace function public.video_coachsvar_kun_set()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
begin
  if (select auth.uid()) is null then return new; end if;
  if new.id is distinct from old.id or new.analysis_id is distinct from old.analysis_id
     or new.athlete_id is distinct from old.athlete_id or new.coach_id is distinct from old.coach_id
     or new.lift is distinct from old.lift or new.video_path is distinct from old.video_path
     or new.video_mime is distinct from old.video_mime or new.size_bytes is distinct from old.size_bytes
     or new.duration_ms is distinct from old.duration_ms or new.focus is distinct from old.focus
     or new.created_at is distinct from old.created_at
     or old.athlete_seen_at is not null or new.athlete_seen_at is null then
    raise exception 'Kun "set" kan ændres på et videosvar' using errcode = '42501';
  end if;
  return new;
end
$function$;

drop trigger if exists a_video_coachsvar_kun_set on public.video_coachsvar;
create trigger a_video_coachsvar_kun_set before update on public.video_coachsvar
  for each row execute function public.video_coachsvar_kun_set();

-- Lageret: coachen lægger og læser i sin egen atlets mappe; atleten læser kun sin egen mappe.
drop policy if exists "coachsvar_coach_insert" on storage.objects;
create policy "coachsvar_coach_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'video-coachsvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.coach_id = (select auth.uid())));

drop policy if exists "coachsvar_coach_select" on storage.objects;
create policy "coachsvar_coach_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'video-coachsvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.coach_id = (select auth.uid())));

drop policy if exists "coachsvar_coach_delete" on storage.objects;
create policy "coachsvar_coach_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'video-coachsvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.coach_id = (select auth.uid())));

drop policy if exists "coachsvar_athlete_select_own" on storage.objects;
create policy "coachsvar_athlete_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'video-coachsvar'
    and exists (select 1 from public.athletes a
      where a.id::text = (storage.foldername(objects.name))[1] and a.user_id = (select auth.uid())));

commit;
