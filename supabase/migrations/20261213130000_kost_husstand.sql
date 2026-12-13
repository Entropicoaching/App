-- Ordre 4099: husstand i kosten (par og familie). Design: plan/4099/DESIGN.md.
-- Køres af Marc. Kræver athletes, meal_logs og kostplan_v1 (live siden 8. nov.).
-- Samtykke er tovejs: et aktivt medlem inviterer, modtageren accepterer. Først når begge er
-- accepteret i samme husstand, ser de hinandens godkendte kostuger og dagens kcal og protein.
-- Coachens regler røres ikke. Alle skrivninger går gennem de fire funktioner nederst.

create table public.kost_husstand_v1 (
  id uuid primary key default gen_random_uuid(),
  oprettet_af uuid not null references public.athletes(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.kost_husstand_medlem_v1 (
  husstand_id uuid not null references public.kost_husstand_v1(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  navn text not null check (char_length(navn) between 1 and 80),
  status text not null default 'accepteret' check (status in ('accepteret', 'forladt')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (husstand_id, athlete_id),
  check ((status = 'forladt') = (left_at is not null))
);
-- Højst én aktiv husstand pr. atlet.
create unique index kost_husstand_medlem_v1_en_aktiv on public.kost_husstand_medlem_v1 (athlete_id)
  where status = 'accepteret';

create table public.kost_husstand_invitation_v1 (
  id uuid primary key default gen_random_uuid(),
  husstand_id uuid not null references public.kost_husstand_v1(id) on delete cascade,
  inviteret_af uuid not null references public.athletes(id) on delete cascade,
  fra_navn text not null check (char_length(fra_navn) between 1 and 80),
  email text check (email is null or (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+$')),
  kode text not null unique check (kode ~ '^[A-HJ-NP-Z2-9]{8}$'),
  status text not null default 'aaben' check (status in ('aaben', 'accepteret', 'afvist', 'tilbagekaldt')),
  created_at timestamptz not null default now(),
  udloeber timestamptz not null default now() + interval '14 days',
  besvaret_af uuid references public.athletes(id) on delete set null,
  besvaret_at timestamptz
);
create index kost_husstand_invitation_v1_husstand on public.kost_husstand_invitation_v1 (husstand_id);
create index kost_husstand_invitation_v1_email on public.kost_husstand_invitation_v1 (email) where status = 'aaben';

alter table public.kost_husstand_v1 enable row level security;
alter table public.kost_husstand_medlem_v1 enable row level security;
alter table public.kost_husstand_invitation_v1 enable row level security;
revoke all on table public.kost_husstand_v1, public.kost_husstand_medlem_v1, public.kost_husstand_invitation_v1
  from public, anon, authenticated;
grant select on table public.kost_husstand_v1, public.kost_husstand_medlem_v1, public.kost_husstand_invitation_v1
  to authenticated;

-- Hjælpere. Definer, så reglerne ikke kalder sig selv gennem RLS.
create function public.kost_husstand_v1_min_atlet() returns uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.athletes a where a.user_id = (select auth.uid()) and auth.uid() is not null limit 1
$$;

create function public.kost_husstand_v1_min_husstand() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.husstand_id from public.kost_husstand_medlem_v1 m
  where m.status = 'accepteret' and m.athlete_id = public.kost_husstand_v1_min_atlet()
$$;

-- Sand kun, når den indloggede og atleten begge er accepteret i samme husstand.
create function public.kost_husstand_v1_ser(p_athlete uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.kost_husstand_medlem_v1 mig
    join public.kost_husstand_medlem_v1 anden on anden.husstand_id = mig.husstand_id
    where mig.athlete_id = public.kost_husstand_v1_min_atlet() and mig.status = 'accepteret'
      and anden.athlete_id = p_athlete and anden.status = 'accepteret' and anden.athlete_id <> mig.athlete_id
  )
$$;

revoke all on function public.kost_husstand_v1_min_atlet(), public.kost_husstand_v1_min_husstand(),
  public.kost_husstand_v1_ser(uuid) from public, anon;
grant execute on function public.kost_husstand_v1_min_atlet(), public.kost_husstand_v1_min_husstand(),
  public.kost_husstand_v1_ser(uuid) to authenticated;

create policy kost_husstand_v1_read on public.kost_husstand_v1 for select to authenticated
using (id = public.kost_husstand_v1_min_husstand());
create policy kost_husstand_medlem_v1_read on public.kost_husstand_medlem_v1 for select to authenticated
using (husstand_id = public.kost_husstand_v1_min_husstand());
-- Medlemmer ser husstandens invitationer; modtageren ser en åben invitation til sin login-e-mail.
create policy kost_husstand_invitation_v1_read on public.kost_husstand_invitation_v1 for select to authenticated
using (husstand_id = public.kost_husstand_v1_min_husstand()
  or (status = 'aaben' and udloeber > now() and email is not null
      and email = lower(btrim(coalesce((select auth.jwt()) ->> 'email', '')))));

-- Kostplanen: godkendte uger for de andre accepterede medlemmer. Lægges oven i de eksisterende regler.
create policy kostplan_v1_plans_husstand_read on public.kostplan_v1_plans for select to authenticated
using (status = 'godkendt' and public.kost_husstand_v1_ser(athlete_id));
create policy kostplan_v1_versions_husstand_read on public.kostplan_v1_versions for select to authenticated
using (exists (
  select 1 from public.kostplan_v1_plans p
  where p.id = kostplan_v1_versions.plan_id and p.status = 'godkendt' and public.kost_husstand_v1_ser(p.athlete_id)
    and exists (select 1 from public.kostplan_v1_approvals ap where ap.version_id = kostplan_v1_versions.id)
));
create policy kostplan_v1_approvals_husstand_read on public.kostplan_v1_approvals for select to authenticated
using (exists (
  select 1 from public.kostplan_v1_plans p
  where p.id = kostplan_v1_approvals.plan_id and p.athlete_id = kostplan_v1_approvals.athlete_id
    and p.status = 'godkendt' and public.kost_husstand_v1_ser(p.athlete_id)
));

-- Kode på 8 tegn fra gen_random_uuid (stærk tilfældighed): 32 tegn, to hex pr. tegn (256 mod 32 = 0).
create function public.kost_husstand_v1_ny_kode() returns text
language plpgsql volatile set search_path = '' as $$
declare
  tegn constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  hex text := replace(gen_random_uuid()::text, '-', '');
  ud text := '';
begin
  for i in 0..7 loop
    ud := ud || substr(tegn, (('x' || substr(hex, i * 2 + 1, 2))::bit(8)::int % 32) + 1, 1);
  end loop;
  return ud;
end $$;
revoke all on function public.kost_husstand_v1_ny_kode() from public, anon, authenticated;

-- Invitér (med e-mail eller kun kode). Første invitation opretter husstanden med afsenderen som medlem.
create function public.kost_husstand_v1_inviter(p_email text default null)
returns table (invitation_id uuid, kode text)
language plpgsql volatile security definer set search_path = '' as $$
declare
  mig uuid := public.kost_husstand_v1_min_atlet();
  mit_navn text;
  hus uuid;
  mail text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  ny_id uuid;
  ny_kode text;
begin
  if mig is null then raise exception 'Kun en atlet kan invitere.' using errcode = '42501'; end if;
  select coalesce(nullif(btrim(a.name), ''), 'Medlem') into mit_navn from public.athletes a where a.id = mig;
  hus := public.kost_husstand_v1_min_husstand();
  if hus is null then
    insert into public.kost_husstand_v1 (oprettet_af) values (mig) returning id into hus;
    insert into public.kost_husstand_medlem_v1 (husstand_id, athlete_id, navn) values (hus, mig, left(mit_navn, 80))
    on conflict (husstand_id, athlete_id) do update set status = 'accepteret', left_at = null, joined_at = now();
  end if;
  if (select count(*) from public.kost_husstand_medlem_v1 m where m.husstand_id = hus and m.status = 'accepteret') >= 8 then
    raise exception 'Husstanden har allerede 8 medlemmer.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.kost_husstand_invitation_v1 i where i.husstand_id = hus and i.status = 'aaben' and i.udloeber > now()) >= 5 then
    raise exception 'Der er allerede 5 åbne invitationer.' using errcode = 'P0001';
  end if;
  loop
    ny_kode := public.kost_husstand_v1_ny_kode();
    exit when not exists (select 1 from public.kost_husstand_invitation_v1 i where i.kode = ny_kode);
  end loop;
  insert into public.kost_husstand_invitation_v1 (husstand_id, inviteret_af, fra_navn, email, kode)
  values (hus, mig, left(mit_navn, 80), mail, ny_kode) returning id into ny_id;
  return query select ny_id, ny_kode;
end $$;

-- Acceptér med koden. Modtagerens samtykke; først nu deles data.
create function public.kost_husstand_v1_accepter(p_kode text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  mig uuid := public.kost_husstand_v1_min_atlet();
  mit_navn text;
  inv public.kost_husstand_invitation_v1;
  min_mail text := lower(btrim(coalesce((select auth.jwt()) ->> 'email', '')));
begin
  if mig is null then raise exception 'Kun en atlet kan acceptere.' using errcode = '42501'; end if;
  select * into inv from public.kost_husstand_invitation_v1 i
  where i.kode = upper(btrim(coalesce(p_kode, ''))) and i.status = 'aaben' and i.udloeber > now() for update;
  if not found then raise exception 'Koden findes ikke eller er udløbet.' using errcode = 'P0002'; end if;
  if inv.email is not null and inv.email <> min_mail then
    raise exception 'Invitationen er sendt til en anden e-mail.' using errcode = '42501';
  end if;
  if inv.inviteret_af = mig then raise exception 'Du kan ikke acceptere din egen invitation.' using errcode = 'P0001'; end if;
  if public.kost_husstand_v1_min_husstand() is not null then
    raise exception 'Du er allerede med i et fællesskab. Forlad det først.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.kost_husstand_medlem_v1 m where m.husstand_id = inv.husstand_id and m.status = 'accepteret') then
    raise exception 'Fællesskabet findes ikke længere.' using errcode = 'P0002';
  end if;
  select coalesce(nullif(btrim(a.name), ''), 'Medlem') into mit_navn from public.athletes a where a.id = mig;
  insert into public.kost_husstand_medlem_v1 (husstand_id, athlete_id, navn) values (inv.husstand_id, mig, left(mit_navn, 80))
  on conflict (husstand_id, athlete_id) do update set status = 'accepteret', left_at = null, joined_at = now(), navn = excluded.navn;
  update public.kost_husstand_invitation_v1 set status = 'accepteret', besvaret_af = mig, besvaret_at = now() where id = inv.id;
  return inv.husstand_id;
end $$;

-- Afvis en åben invitation til min e-mail.
create function public.kost_husstand_v1_afvis(p_invitation uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  mig uuid := public.kost_husstand_v1_min_atlet();
  min_mail text := lower(btrim(coalesce((select auth.jwt()) ->> 'email', '')));
begin
  if mig is null then raise exception 'Kun en atlet kan afvise.' using errcode = '42501'; end if;
  update public.kost_husstand_invitation_v1 set status = 'afvist', besvaret_af = mig, besvaret_at = now()
  where id = p_invitation and status = 'aaben' and email is not null and email = min_mail;
  return found;
end $$;

-- Forlad. Den forladte ser intet og bliver ikke set. Er der ingen tilbage, lukkes åbne invitationer.
create function public.kost_husstand_v1_forlad() returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  mig uuid := public.kost_husstand_v1_min_atlet();
  hus uuid := public.kost_husstand_v1_min_husstand();
begin
  if mig is null or hus is null then return false; end if;
  update public.kost_husstand_medlem_v1 set status = 'forladt', left_at = now() where husstand_id = hus and athlete_id = mig;
  update public.kost_husstand_invitation_v1 set status = 'tilbagekaldt' where husstand_id = hus and status = 'aaben'
    and (inviteret_af = mig or not exists (select 1 from public.kost_husstand_medlem_v1 m where m.husstand_id = hus and m.status = 'accepteret'));
  return true;
end $$;

-- Dagens kcal og protein for mig og de accepterede medlemmer. Kun summer, ingen måltider; kun i dag (plus/minus én dag for tidszone).
create function public.kost_husstand_v1_dagstal(p_dato date)
returns table (athlete_id uuid, kcal integer, protein integer)
language sql stable security definer set search_path = '' as $$
  select m.athlete_id, coalesce(sum(l.kcal), 0)::integer, coalesce(sum(l.protein), 0)::integer
  from public.kost_husstand_medlem_v1 m
  left join public.meal_logs l on l.athlete_id = m.athlete_id and l.date = p_dato
  where m.husstand_id = public.kost_husstand_v1_min_husstand() and m.status = 'accepteret'
    and p_dato between current_date - 1 and current_date + 1
  group by m.athlete_id
$$;

revoke all on function public.kost_husstand_v1_inviter(text), public.kost_husstand_v1_accepter(text),
  public.kost_husstand_v1_afvis(uuid), public.kost_husstand_v1_forlad(), public.kost_husstand_v1_dagstal(date)
  from public, anon;
grant execute on function public.kost_husstand_v1_inviter(text), public.kost_husstand_v1_accepter(text),
  public.kost_husstand_v1_afvis(uuid), public.kost_husstand_v1_forlad(), public.kost_husstand_v1_dagstal(date)
  to authenticated;

-- Tilbagerulning (køres kun efter aftale med Marc):
-- drop policy kostplan_v1_plans_husstand_read on public.kostplan_v1_plans;
-- drop policy kostplan_v1_versions_husstand_read on public.kostplan_v1_versions;
-- drop policy kostplan_v1_approvals_husstand_read on public.kostplan_v1_approvals;
-- drop function public.kost_husstand_v1_dagstal(date), public.kost_husstand_v1_forlad(), public.kost_husstand_v1_afvis(uuid),
--   public.kost_husstand_v1_accepter(text), public.kost_husstand_v1_inviter(text), public.kost_husstand_v1_ny_kode();
-- drop table public.kost_husstand_invitation_v1, public.kost_husstand_medlem_v1, public.kost_husstand_v1;
-- drop function public.kost_husstand_v1_ser(uuid), public.kost_husstand_v1_min_husstand(), public.kost_husstand_v1_min_atlet();
