-- Ordre 4394 (Marc 17. dec.: "det skal være noget jeg bag scenen kobler atleter sammen med kost skillen"):
-- coachen kobler to af sine egne atleter (også sig selv som atlet) i samme husstand og fjerner koblingen igen.
-- Koblingen er den samme række som før: kost_husstand_medlem_v1 (husstand_id, athlete_id, status 'accepteret').
-- Den betyder samme aftensmad og fælles indkøb; hver får egne gram efter sine mål. Atleterne inviterer ikke selv.
-- Kræver 20261213130000_kost_husstand.sql. Ingen nye tabeller, ingen ændrede regler; kun to funktioner.

-- Kobl p_athlete med p_med. Er en af dem allerede i en husstand, kommer den anden med i den; ellers oprettes en ny.
-- Er begge i hver sin husstand, forlader p_athlete sin og kommer med i p_med's.
create function public.kost_husstand_v1_coach_kobl(p_athlete uuid, p_med uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  coach uuid := (select auth.uid());
  hus uuid;
  egen uuid;
begin
  if coach is null then raise exception 'Kun en coach kan koble.' using errcode = '42501'; end if;
  if p_athlete is null or p_med is null or p_athlete = p_med then
    raise exception 'Vælg to forskellige atleter.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.athletes a where a.id in (p_athlete, p_med) and a.coach_id = coach) <> 2 then
    raise exception 'Begge skal være dine atleter.' using errcode = '42501';
  end if;
  select m.husstand_id into hus from public.kost_husstand_medlem_v1 m where m.athlete_id = p_med and m.status = 'accepteret';
  select m.husstand_id into egen from public.kost_husstand_medlem_v1 m where m.athlete_id = p_athlete and m.status = 'accepteret';
  if hus is null and egen is not null then
    hus := egen;
  elsif hus is null then
    insert into public.kost_husstand_v1 (oprettet_af) values (p_med) returning id into hus;
  end if;
  if egen is not null and egen <> hus then
    update public.kost_husstand_medlem_v1 set status = 'forladt', left_at = now() where husstand_id = egen and athlete_id = p_athlete;
    if (select count(*) from public.kost_husstand_medlem_v1 m where m.husstand_id = egen and m.status = 'accepteret') < 2 then
      update public.kost_husstand_medlem_v1 set status = 'forladt', left_at = now() where husstand_id = egen and status = 'accepteret';
    end if;
  end if;
  insert into public.kost_husstand_medlem_v1 (husstand_id, athlete_id, navn)
  select hus, a.id, left(coalesce(nullif(btrim(a.name), ''), 'Medlem'), 80) from public.athletes a where a.id in (p_athlete, p_med)
  on conflict (husstand_id, athlete_id) do update set status = 'accepteret', left_at = null, joined_at = now(), navn = excluded.navn
    where public.kost_husstand_medlem_v1.status <> 'accepteret';
  return hus;
end $$;

-- Fjern p_athlete fra sin husstand. Står der kun én tilbage, er der ingen kobling, og den sidste fjernes også.
create function public.kost_husstand_v1_coach_fjern(p_athlete uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  coach uuid := (select auth.uid());
  hus uuid;
begin
  if coach is null or not exists (select 1 from public.athletes a where a.id = p_athlete and a.coach_id = coach) then
    raise exception 'Kun atletens coach kan fjerne koblingen.' using errcode = '42501';
  end if;
  select m.husstand_id into hus from public.kost_husstand_medlem_v1 m where m.athlete_id = p_athlete and m.status = 'accepteret';
  if hus is null then return false; end if;
  update public.kost_husstand_medlem_v1 set status = 'forladt', left_at = now() where husstand_id = hus and athlete_id = p_athlete;
  if (select count(*) from public.kost_husstand_medlem_v1 m where m.husstand_id = hus and m.status = 'accepteret') < 2 then
    update public.kost_husstand_medlem_v1 set status = 'forladt', left_at = now() where husstand_id = hus and status = 'accepteret';
  end if;
  update public.kost_husstand_invitation_v1 set status = 'tilbagekaldt' where husstand_id = hus and status = 'aaben';
  return true;
end $$;

revoke all on function public.kost_husstand_v1_coach_kobl(uuid, uuid), public.kost_husstand_v1_coach_fjern(uuid) from public, anon;
grant execute on function public.kost_husstand_v1_coach_kobl(uuid, uuid), public.kost_husstand_v1_coach_fjern(uuid) to authenticated;
