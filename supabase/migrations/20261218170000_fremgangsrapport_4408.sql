-- Ordre 4408 (Marc 18. dec.: "Atletens fremgangsrapport", månedlig rapport til atleten med e1RM og top sets, vægt,
-- logget pas og måltider, med en kort kommentar fra coachen). Coachen gemmer rapporten som et øjebliksbillede
-- (tallene fra maanedsRapport og en kommentar på højst 500 tegn). Ikke kørt i prod; venter på Dhurva lokal.
-- Kun tilføjelser: én ny tabel, to funktioner, én trigger. Ingen eksisterende tabeller eller regler røres.
-- Coachen skriver og læser egne atleters rapporter. Atleten læser kun sine egne, og kun dem der er sendt.
-- Sendte rapporter kan ikke rettes eller slettes fra browseren; en rettelse er en ny rapport.
create table public.fremgangsrapport_v1 (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  coach_id uuid,
  periode_fra date not null,
  periode_til date not null,
  label text not null check (char_length(label) between 1 and 60),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 20000),
  kommentar text not null default '' check (char_length(kommentar) <= 500),
  sendt_at timestamptz,
  oprettet timestamptz not null default now(),
  check (periode_fra <= periode_til)
);
create index fremgangsrapport_v1_atlet on public.fremgangsrapport_v1 (athlete_id, sendt_at desc);
alter table public.fremgangsrapport_v1 enable row level security;
revoke all on table public.fremgangsrapport_v1 from public, anon;
grant select, insert, update on table public.fremgangsrapport_v1 to authenticated;

create function public.fremgangsrapport_v1_coach(p_athlete uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.athletes a where a.id = p_athlete and a.coach_id = auth.uid())
$$;
create function public.fremgangsrapport_v1_atlet(p_athlete uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.athletes a where a.id = p_athlete and a.user_id = auth.uid())
$$;
revoke all on function public.fremgangsrapport_v1_coach(uuid), public.fremgangsrapport_v1_atlet(uuid) from public, anon;
grant execute on function public.fremgangsrapport_v1_coach(uuid), public.fremgangsrapport_v1_atlet(uuid) to authenticated;

create policy fremgangsrapport_v1_coach_read on public.fremgangsrapport_v1 for select to authenticated
  using (public.fremgangsrapport_v1_coach(athlete_id));
create policy fremgangsrapport_v1_atlet_read on public.fremgangsrapport_v1 for select to authenticated
  using (sendt_at is not null and public.fremgangsrapport_v1_atlet(athlete_id));
create policy fremgangsrapport_v1_coach_insert on public.fremgangsrapport_v1 for insert to authenticated
  with check (public.fremgangsrapport_v1_coach(athlete_id));
-- Kun kladder (ikke sendt) kan rettes, og kun af coachen.
create policy fremgangsrapport_v1_coach_update on public.fremgangsrapport_v1 for update to authenticated
  using (sendt_at is null and public.fremgangsrapport_v1_coach(athlete_id))
  with check (public.fremgangsrapport_v1_coach(athlete_id));

-- Coachens id og oprettet sættes af databasen; sendt_at kan ikke ligge i fremtiden eller flyttes, når den er sat.
create function public.fremgangsrapport_v1_stempel() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.coach_id := auth.uid();
    if tg_op = 'INSERT' then new.oprettet := now(); else new.oprettet := old.oprettet; new.athlete_id := old.athlete_id; end if;
    if new.sendt_at is not null and (tg_op = 'INSERT' or old.sendt_at is null) then new.sendt_at := now(); end if;
  end if;
  return new;
end $$;
revoke all on function public.fremgangsrapport_v1_stempel() from public, anon, authenticated;
create trigger fremgangsrapport_v1_stempel before insert or update on public.fremgangsrapport_v1
  for each row execute function public.fremgangsrapport_v1_stempel();
