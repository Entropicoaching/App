-- Ordre 4150: husstand til familier. Design: plan/4150/DESIGN.md. Køres af Marc EFTER 20261213130000_kost_husstand.sql.
-- Fælles aftensmad med egen portion, børneprofiler uden login, allergier og "kan ikke lide", ugebudget og
-- afkrydsning af den fælles indkøbsliste. Kun accepterede medlemmer ser og skriver; alt går gennem funktionerne nederst.
-- Coachens regler og tabeller røres ikke.

alter table public.kost_husstand_v1
  add column budget_kr integer check (budget_kr is null or budget_kr between 0 and 100000);

alter table public.kost_husstand_medlem_v1
  add column kcal_maal integer check (kcal_maal is null or kcal_maal between 800 and 8000),
  add column protein_maal integer check (protein_maal is null or protein_maal between 20 and 500),
  add column allergier text[] not null default '{}',
  add column ikke_lide text[] not null default '{}';

-- Allergier er faste nøgler (samme som scripts/kostplan/opskrift-uge.mjs). "Kan ikke lide" er korte ord.
create function public.kost_husstand_v1_allergier_ok(p text[]) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null and cardinality(p) <= 11
    and p <@ array['maelk', 'gluten', 'aeg', 'fisk', 'skaldyr', 'noedder', 'jordnoedder', 'soja', 'sesam', 'selleri', 'sennep']::text[]
$$;
create function public.kost_husstand_v1_ord_ok(p text[]) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null and cardinality(p) <= 20
    and not exists (select 1 from unnest(p) o where o is null or char_length(btrim(o)) not between 1 and 40)
$$;
alter table public.kost_husstand_medlem_v1
  add constraint kost_husstand_medlem_v1_allergier check (public.kost_husstand_v1_allergier_ok(allergier)),
  add constraint kost_husstand_medlem_v1_ikke_lide check (public.kost_husstand_v1_ord_ok(ikke_lide));

-- Børneprofiler: ingen konto, kun navn eller kælenavn, alder og portion. Portion som andel af grundportionen
-- (0,10 til 1,50) eller som kcal- og proteinmål; mindst én af delene.
create table public.kost_husstand_profil_v1 (
  id uuid primary key default gen_random_uuid(),
  husstand_id uuid not null references public.kost_husstand_v1(id) on delete cascade,
  navn text not null check (char_length(navn) between 1 and 80),
  alder integer not null check (alder between 0 and 17),
  andel numeric(3,2) check (andel is null or andel between 0.10 and 1.50),
  kcal_maal integer check (kcal_maal is null or kcal_maal between 300 and 5000),
  protein_maal integer check (protein_maal is null or protein_maal between 5 and 300),
  allergier text[] not null default '{}' check (public.kost_husstand_v1_allergier_ok(allergier)),
  ikke_lide text[] not null default '{}' check (public.kost_husstand_v1_ord_ok(ikke_lide)),
  oprettet_af uuid references public.athletes(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (andel is not null or (kcal_maal is not null and protein_maal is not null))
);
create index kost_husstand_profil_v1_husstand on public.kost_husstand_profil_v1 (husstand_id);

-- Fælles måltid: én ret pr. husstand, dato og plads. Opskriften er et id fra husstandsopskrifterne.
create table public.kost_husstand_maaltid_v1 (
  id uuid primary key default gen_random_uuid(),
  husstand_id uuid not null references public.kost_husstand_v1(id) on delete cascade,
  dato date not null,
  slot text not null default 'aftensmad' check (slot in ('morgenmad', 'frokost', 'foer-traening', 'aftensmad', 'aftensnack')),
  opskrift_id text not null check (opskrift_id ~ '^[a-z0-9-]{3,80}$'),
  valgt_af uuid references public.athletes(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (husstand_id, dato, slot)
);

-- Afkrydsning af den fælles indkøbsliste: pr. husstand, uge (mandag) og linje. Prisen er valgfri.
create table public.kost_husstand_kryds_v1 (
  husstand_id uuid not null references public.kost_husstand_v1(id) on delete cascade,
  uge date not null check (extract(isodow from uge) = 1),
  noegle text not null check (char_length(noegle) between 1 and 200),
  kryds boolean not null default false,
  pris_kr numeric(8,2) check (pris_kr is null or pris_kr between 0 and 100000),
  af uuid references public.athletes(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (husstand_id, uge, noegle)
);

alter table public.kost_husstand_profil_v1 enable row level security;
alter table public.kost_husstand_maaltid_v1 enable row level security;
alter table public.kost_husstand_kryds_v1 enable row level security;
revoke all on table public.kost_husstand_profil_v1, public.kost_husstand_maaltid_v1, public.kost_husstand_kryds_v1
  from public, anon, authenticated;
grant select on table public.kost_husstand_profil_v1, public.kost_husstand_maaltid_v1, public.kost_husstand_kryds_v1
  to authenticated;
revoke all on function public.kost_husstand_v1_allergier_ok(text[]), public.kost_husstand_v1_ord_ok(text[]) from public, anon;
grant execute on function public.kost_husstand_v1_allergier_ok(text[]), public.kost_husstand_v1_ord_ok(text[]) to authenticated;

create policy kost_husstand_profil_v1_read on public.kost_husstand_profil_v1 for select to authenticated
using (husstand_id = public.kost_husstand_v1_min_husstand());
create policy kost_husstand_maaltid_v1_read on public.kost_husstand_maaltid_v1 for select to authenticated
using (husstand_id = public.kost_husstand_v1_min_husstand());
create policy kost_husstand_kryds_v1_read on public.kost_husstand_kryds_v1 for select to authenticated
using (husstand_id = public.kost_husstand_v1_min_husstand());

-- Hjælper: den indloggedes atlet og husstand, eller fejl.
create function public.kost_husstand_v1_kraev_medlem(out mig uuid, out hus uuid) returns record
language plpgsql stable security definer set search_path = '' as $$
begin
  mig := public.kost_husstand_v1_min_atlet();
  hus := public.kost_husstand_v1_min_husstand();
  if mig is null then raise exception 'Kun en atlet kan gøre det.' using errcode = '42501'; end if;
  if hus is null then raise exception 'Du er ikke med i et fællesskab.' using errcode = '42501'; end if;
end $$;
revoke all on function public.kost_husstand_v1_kraev_medlem() from public, anon, authenticated;

-- Budget for husstanden (null fjerner budgettet).
create function public.kost_husstand_v1_saet_budget(p_kr integer) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare m record;
begin
  select * into m from public.kost_husstand_v1_kraev_medlem();
  update public.kost_husstand_v1 set budget_kr = p_kr where id = m.hus;
  return found;
end $$;

-- Mit mål og mine allergier. Mål null kopierer coachens mål fra athletes (kun min egen række).
create function public.kost_husstand_v1_saet_medlem(p_kcal integer, p_protein integer, p_allergier text[], p_ikke_lide text[]) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  m record;
  kcal integer := p_kcal;
  protein integer := p_protein;
begin
  select * into m from public.kost_husstand_v1_kraev_medlem();
  if kcal is null or protein is null then
    select coalesce(kcal, a.kcal_target), coalesce(protein, a.protein_target) into kcal, protein from public.athletes a where a.id = m.mig;
  end if;
  update public.kost_husstand_medlem_v1
  set kcal_maal = kcal, protein_maal = protein,
      allergier = coalesce(p_allergier, allergier), ikke_lide = coalesce(p_ikke_lide, ikke_lide)
  where husstand_id = m.hus and athlete_id = m.mig and status = 'accepteret';
  return found;
end $$;

-- Børneprofil: ny (p_id null) eller ret. Højst 8 profiler pr. husstand.
create function public.kost_husstand_v1_profil_gem(p_id uuid, p_navn text, p_alder integer, p_andel numeric, p_kcal integer, p_protein integer,
  p_allergier text[] default '{}', p_ikke_lide text[] default '{}') returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  m record;
  nyt_navn text := left(btrim(coalesce(p_navn, '')), 80);
  ud uuid;
begin
  select * into m from public.kost_husstand_v1_kraev_medlem();
  if nyt_navn = '' then raise exception 'Barnet skal have et navn eller kælenavn.' using errcode = 'P0001'; end if;
  if p_id is null then
    if (select count(*) from public.kost_husstand_profil_v1 p where p.husstand_id = m.hus) >= 8 then
      raise exception 'Husstanden har allerede 8 børneprofiler.' using errcode = 'P0001';
    end if;
    insert into public.kost_husstand_profil_v1 (husstand_id, navn, alder, andel, kcal_maal, protein_maal, allergier, ikke_lide, oprettet_af)
    values (m.hus, nyt_navn, p_alder, p_andel, p_kcal, p_protein, coalesce(p_allergier, '{}'), coalesce(p_ikke_lide, '{}'), m.mig)
    returning id into ud;
  else
    update public.kost_husstand_profil_v1
    set navn = nyt_navn, alder = p_alder, andel = p_andel, kcal_maal = p_kcal, protein_maal = p_protein,
        allergier = coalesce(p_allergier, '{}'), ikke_lide = coalesce(p_ikke_lide, '{}'), updated_at = now()
    where id = p_id and husstand_id = m.hus
    returning id into ud;
    if ud is null then raise exception 'Profilen findes ikke i din husstand.' using errcode = 'P0002'; end if;
  end if;
  return ud;
end $$;

create function public.kost_husstand_v1_profil_slet(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare m record;
begin
  select * into m from public.kost_husstand_v1_kraev_medlem();
  delete from public.kost_husstand_profil_v1 where id = p_id and husstand_id = m.hus;
  return found;
end $$;

-- Fælles måltid: vælg (opskrift) eller fjern (opskrift null). Højst 60 dage frem og 7 dage tilbage.
create function public.kost_husstand_v1_vaelg_maaltid(p_dato date, p_opskrift text, p_slot text default 'aftensmad') returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  m record;
  ud uuid;
begin
  select * into m from public.kost_husstand_v1_kraev_medlem();
  if p_dato is null or p_dato < current_date - 7 or p_dato > current_date + 60 then
    raise exception 'Datoen skal ligge mellem 7 dage tilbage og 60 dage frem.' using errcode = 'P0001';
  end if;
  if p_opskrift is null then
    delete from public.kost_husstand_maaltid_v1 where husstand_id = m.hus and dato = p_dato and slot = p_slot;
    return null;
  end if;
  insert into public.kost_husstand_maaltid_v1 (husstand_id, dato, slot, opskrift_id, valgt_af)
  values (m.hus, p_dato, p_slot, p_opskrift, m.mig)
  on conflict (husstand_id, dato, slot) do update set opskrift_id = excluded.opskrift_id, valgt_af = excluded.valgt_af, created_at = now()
  returning id into ud;
  return ud;
end $$;

-- Kryds og pris på én linje i ugens fælles liste. Uge er mandagen.
create function public.kost_husstand_v1_kryds(p_uge date, p_noegle text, p_kryds boolean, p_pris numeric default null) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare m record;
begin
  select * into m from public.kost_husstand_v1_kraev_medlem();
  insert into public.kost_husstand_kryds_v1 (husstand_id, uge, noegle, kryds, pris_kr, af)
  values (m.hus, p_uge, p_noegle, coalesce(p_kryds, false), p_pris, m.mig)
  on conflict (husstand_id, uge, noegle) do update set kryds = excluded.kryds, pris_kr = excluded.pris_kr, af = excluded.af, updated_at = now();
  return true;
end $$;

revoke all on function public.kost_husstand_v1_saet_budget(integer), public.kost_husstand_v1_saet_medlem(integer, integer, text[], text[]),
  public.kost_husstand_v1_profil_gem(uuid, text, integer, numeric, integer, integer, text[], text[]), public.kost_husstand_v1_profil_slet(uuid),
  public.kost_husstand_v1_vaelg_maaltid(date, text, text), public.kost_husstand_v1_kryds(date, text, boolean, numeric)
  from public, anon;
grant execute on function public.kost_husstand_v1_saet_budget(integer), public.kost_husstand_v1_saet_medlem(integer, integer, text[], text[]),
  public.kost_husstand_v1_profil_gem(uuid, text, integer, numeric, integer, integer, text[], text[]), public.kost_husstand_v1_profil_slet(uuid),
  public.kost_husstand_v1_vaelg_maaltid(date, text, text), public.kost_husstand_v1_kryds(date, text, boolean, numeric)
  to authenticated;

-- Tilbagerulning (køres kun efter aftale med Marc):
-- drop function public.kost_husstand_v1_kryds(date, text, boolean, numeric), public.kost_husstand_v1_vaelg_maaltid(date, text, text),
--   public.kost_husstand_v1_profil_slet(uuid), public.kost_husstand_v1_profil_gem(uuid, text, integer, numeric, integer, integer, text[], text[]),
--   public.kost_husstand_v1_saet_medlem(integer, integer, text[], text[]), public.kost_husstand_v1_saet_budget(integer), public.kost_husstand_v1_kraev_medlem();
-- drop table public.kost_husstand_kryds_v1, public.kost_husstand_maaltid_v1, public.kost_husstand_profil_v1;
-- alter table public.kost_husstand_medlem_v1 drop column kcal_maal, drop column protein_maal, drop column allergier, drop column ikke_lide;
-- alter table public.kost_husstand_v1 drop column budget_kr;
-- drop function public.kost_husstand_v1_ord_ok(text[]), public.kost_husstand_v1_allergier_ok(text[]);
