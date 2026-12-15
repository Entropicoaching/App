-- Ordre 4191: kostønsker (de seks spørgsmål fra skillen entropi-kost) i appen, og coachens overblik over egne
-- klienters husstande. Køres af Dhurva lokalt efter KONTROL PASS, EFTER 20261213170000_kost_husstand_familie.sql.
-- Kun tilføjelser: en ny tabel, to regler, én funktion. Coachens øvrige regler og tabeller røres ikke.

-- 1. Kostønsker pr. atlet: kan lide, kan ikke lide, allergier (faste nøgler) og andre allergiord, budget pr. uge,
--    tid pr. dag og 4 eller 5 måltider. Rækken findes først, når spørgsmål 3 (allergier) er besvaret; [] er "ingen".
--    Atleten og atletens coach læser og skriver den (coachen kan udfylde den fra en samtale).
create table public.kost_praeferencer_v1 (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  kan_lide text[] not null default '{}' check (public.kost_husstand_v1_ord_ok(kan_lide)),
  ikke_lide text[] not null default '{}' check (public.kost_husstand_v1_ord_ok(ikke_lide)),
  allergier text[] not null default '{}' check (public.kost_husstand_v1_allergier_ok(allergier)),
  allergi_ord text[] not null default '{}' check (public.kost_husstand_v1_ord_ok(allergi_ord)),
  budget_uge integer check (budget_uge is null or budget_uge between 100 and 10000),
  tid_pr_dag integer check (tid_pr_dag is null or tid_pr_dag between 5 and 300),
  maaltider integer check (maaltider is null or maaltider in (4, 5)),
  opdateret timestamptz not null default now(),
  opdateret_af uuid
);
alter table public.kost_praeferencer_v1 enable row level security;
revoke all on table public.kost_praeferencer_v1 from public, anon;
grant select, insert, update on table public.kost_praeferencer_v1 to authenticated;

create function public.kost_praeferencer_v1_min(p_athlete uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.athletes a where a.id = p_athlete and (a.user_id = auth.uid() or a.coach_id = auth.uid()))
$$;
revoke all on function public.kost_praeferencer_v1_min(uuid) from public, anon;
grant execute on function public.kost_praeferencer_v1_min(uuid) to authenticated;

create policy kost_praeferencer_v1_read on public.kost_praeferencer_v1 for select to authenticated
  using (public.kost_praeferencer_v1_min(athlete_id));
create policy kost_praeferencer_v1_write on public.kost_praeferencer_v1 for insert to authenticated
  with check (public.kost_praeferencer_v1_min(athlete_id));
create policy kost_praeferencer_v1_update on public.kost_praeferencer_v1 for update to authenticated
  using (public.kost_praeferencer_v1_min(athlete_id)) with check (public.kost_praeferencer_v1_min(athlete_id));

create function public.kost_praeferencer_v1_stempel() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.opdateret := now();
  new.opdateret_af := auth.uid();
  return new;
end $$;
create trigger kost_praeferencer_v1_stempel before insert or update on public.kost_praeferencer_v1
  for each row execute function public.kost_praeferencer_v1_stempel();

-- 2. Coachens overblik: for hver af coachens egne klienter, der er accepteret medlem af en husstand, husstandens id,
--    medlemmets navn, antal medlemmer og børn og husstandens ugebudget. Kun summer om de andre; ingen børnenavne,
--    ingen allergier, ingen andre coachers klienter. Coachen læser stadig ikke husstandens tabeller direkte.
create function public.kost_husstand_v1_coach_oversigt()
returns table (husstand_id uuid, athlete_id uuid, navn text, antal_medlemmer integer, antal_boern integer, budget_kr integer)
language sql stable security definer set search_path = '' as $$
  select m.husstand_id, m.athlete_id, m.navn,
    (select count(*)::integer from public.kost_husstand_medlem_v1 x where x.husstand_id = m.husstand_id and x.status = 'accepteret'),
    (select count(*)::integer from public.kost_husstand_profil_v1 p where p.husstand_id = m.husstand_id),
    h.budget_kr
  from public.kost_husstand_medlem_v1 m
  join public.athletes a on a.id = m.athlete_id
  join public.kost_husstand_v1 h on h.id = m.husstand_id
  where m.status = 'accepteret' and a.coach_id = auth.uid()
$$;
revoke all on function public.kost_husstand_v1_coach_oversigt() from public, anon;
grant execute on function public.kost_husstand_v1_coach_oversigt() to authenticated;
