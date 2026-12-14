-- Ordre 4190: coachens push-notifikationer. Ikke kørt; Dhurva lokal kører den efter KONTROL PASS (Marc 13. dec.).
-- Uden tabellerne viser appen kontakten som "ikke klar", og edge-funktionen u8-push sender intet til coachen.
-- Tre nye tabeller, ingen eksisterende tabel røres:
--   coach_push_v1          én række pr. coach: kontakten (aktiv, FRA som standard), hvilke hændelser, smertegrænse, stille timer.
--   coach_push_enheder_v1  coachens telefoner og pc'er (push-adresse og to offentlige nøgler fra browseren), én række pr. enhed.
--   coach_push_log_v1      hvad u8-push har sendt; én række pr. besked, video eller check-in, så intet pushes to gange.
--                          Kun service_role (edge-funktionen) kan se den.
-- RLS: coachen ser, opretter, retter og sletter kun sine egne rækker, og kun hvis han er coach for mindst én atlet.
-- Atleter og anon ser intet. Prøvet mod PGlite i src/entropi2/coach/coachPush4190.rls.test.mjs.

-- ===== 1. Kontakten og valgene =====
create table public.coach_push_v1 (
  coach_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  aktiv boolean not null default false,
  video boolean not null default true,
  besked boolean not null default true,
  checkin_smerte boolean not null default true,
  smerte_graense smallint not null default 6,
  stille_fra time not null default '22:00',
  stille_til time not null default '07:00',
  opdateret timestamptz not null default now(),
  constraint coach_push_v1_graense check (smerte_graense between 5 and 8),
  constraint coach_push_v1_stille check (extract(minute from stille_fra) = 0 and extract(second from stille_fra) = 0
    and extract(minute from stille_til) = 0 and extract(second from stille_til) = 0)
);
alter table public.coach_push_v1 enable row level security;
alter table public.coach_push_v1 force row level security;
revoke all on table public.coach_push_v1 from public, anon, authenticated;
-- update på alle kolonner, fordi PostgREST-upsert sætter hele rækken; politikkerne holder coach_id på plads.
grant select, insert, update, delete on table public.coach_push_v1 to authenticated;
grant select, insert, update, delete on table public.coach_push_v1 to service_role;
create policy coach_push_v1_select on public.coach_push_v1 for select to authenticated
  using (coach_id = (select auth.uid()));
create policy coach_push_v1_delete on public.coach_push_v1 for delete to authenticated
  using (coach_id = (select auth.uid()));
create policy coach_push_v1_insert on public.coach_push_v1 for insert to authenticated
  with check (coach_id = (select auth.uid()) and exists (select 1 from public.athletes a where a.coach_id = (select auth.uid())));
create policy coach_push_v1_update on public.coach_push_v1 for update to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()) and exists (select 1 from public.athletes a where a.coach_id = (select auth.uid())));

-- ===== 2. Enheder =====
-- Samme adresse kan have haft en anden bruger (atletens push i pakke D ligger i sin egen tabel); nøglen er (coach_id, endpoint).
create table public.coach_push_enheder_v1 (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null check (endpoint ~ '^https://[^[:space:]]+$' and length(endpoint) <= 1000),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{86,88}={0,2}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{21,24}={0,2}$'),
  user_agent text check (length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  unique (coach_id, endpoint)
);
alter table public.coach_push_enheder_v1 enable row level security;
alter table public.coach_push_enheder_v1 force row level security;
revoke all on table public.coach_push_enheder_v1 from public, anon, authenticated;
grant select, insert, delete on table public.coach_push_enheder_v1 to authenticated;
grant select, insert, update, delete on table public.coach_push_enheder_v1 to service_role;
create policy coach_push_enheder_v1_select on public.coach_push_enheder_v1 for select to authenticated
  using (coach_id = (select auth.uid()));
create policy coach_push_enheder_v1_insert on public.coach_push_enheder_v1 for insert to authenticated
  with check (coach_id = (select auth.uid()) and exists (select 1 from public.athletes a where a.coach_id = (select auth.uid())));
create policy coach_push_enheder_v1_delete on public.coach_push_enheder_v1 for delete to authenticated
  using (coach_id = (select auth.uid()));

-- ===== 3. Afsendelseslog =====
-- Rækken skrives FØR afsendelsen; den unikke nøgle gør, at to samtidige kørsler aldrig sender det samme to gange.
-- Nåede pushet ingen enhed på grund af en fejl, sletter funktionen rækkerne igen, så næste kørsel prøver.
create table public.coach_push_log_v1 (
  id bigint generated always as identity primary key,
  coach_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('besked', 'video', 'checkin')),
  ref text not null check (length(ref) between 1 and 100),
  sent_at timestamptz not null default now(),
  unique (coach_id, kind, ref)
);
alter table public.coach_push_log_v1 enable row level security;
alter table public.coach_push_log_v1 force row level security;
revoke all on table public.coach_push_log_v1 from public, anon, authenticated;
grant select, insert, delete on table public.coach_push_log_v1 to service_role;
