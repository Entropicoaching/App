-- Ordre 4359 (Marc 15. dec.: "kan ikke fjerne dem ... det irritere mig når jeg kan se tallet i appen"): coachens ×
-- på en atletvideo gemmes i video_analyses.coach_dismissed_at, så videoen og tallet er væk på alle coachens enheder.
-- Ikke kørt i prod; venter på Dhurva lokal. Uden kolonnen bruger appen localStorage som før.
-- Kun coachen for rækkens atlet kan sætte eller rydde feltet. Coachens opdatering går gennem den eksisterende
-- entropi_vc3_coach_update; atleten og andre afvises her i triggeren (også ved insert). Service-rollen må alt.
-- Skifter status (fx invalid -> draft), er det en ny kladde, og feltet ryddes.
alter table public.video_analyses
  add column if not exists coach_dismissed_at timestamptz null;

grant update (coach_dismissed_at) on public.video_analyses to authenticated;

create or replace function public.video_analyses_coach_kryds_4359()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.coach_dismissed_at = null;
    return new;
  end if;
  if new.coach_dismissed_at is not distinct from (case when tg_op = 'UPDATE' then old.coach_dismissed_at else null end) then
    return new;
  end if;
  -- Invoker: current_user er den rolle, der skriver. Kun browserroller kontrolleres.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if not exists (
    select 1 from public.athletes a
    where a.id = new.athlete_id and a.coach_id = auth.uid()
  ) then
    raise exception 'Kun coachen for atleten kan fjerne videoen';
  end if;
  return new;
end
$function$;

revoke all on function public.video_analyses_coach_kryds_4359() from public, anon, authenticated;

drop trigger if exists video_analyses_coach_kryds_4359 on public.video_analyses;
create trigger video_analyses_coach_kryds_4359
before insert or update on public.video_analyses
for each row execute function public.video_analyses_coach_kryds_4359();
