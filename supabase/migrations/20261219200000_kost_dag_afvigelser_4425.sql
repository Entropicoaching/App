-- 4425 (Marc 18. dec.: "der skal være både en kontrol men også en mulighed for individuel variation på dagen alt efter
-- hvad der passer i livet"). Atletens afvigelser fra coachens sendte dag: flyt, byt, saml, spring over, spist ude.
-- Coachens plan (kostplan_v1_versions) røres aldrig; afvigelserne ligger her, én række pr. atlet og dag.
-- Atleten skriver og læser sine egne; coachen og kost-skillen (coachens login) læser dem. Ingen sletning af andre.
begin;

create table public.kost_dag_afvigelser_v1 (
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  dato date not null,
  version_id uuid references public.kostplan_v1_versions(id) on delete set null,
  handlinger jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (athlete_id, dato),
  check (jsonb_typeof(handlinger) = 'array' and jsonb_array_length(handlinger) <= 40 and octet_length(handlinger::text) <= 20000),
  check (not jsonb_path_exists(handlinger,
    '$[*] ? (!(@.type == "flyt" || @.type == "byt" || @.type == "saml" || @.type == "spring" || @.type == "ude"))'))
);
create index kost_dag_afvigelser_v1_dato on public.kost_dag_afvigelser_v1 (athlete_id, dato desc);

alter table public.kost_dag_afvigelser_v1 enable row level security;
revoke all on public.kost_dag_afvigelser_v1 from public, anon, authenticated;
grant select, insert on public.kost_dag_afvigelser_v1 to authenticated;
grant update (handlinger, version_id, updated_at) on public.kost_dag_afvigelser_v1 to authenticated;

create policy kost_dag_afvigelser_v1_read on public.kost_dag_afvigelser_v1 for select to authenticated
using (exists (select 1 from public.athletes a where a.id = kost_dag_afvigelser_v1.athlete_id
  and (a.user_id = (select auth.uid()) or a.coach_id = (select auth.uid()))));
-- Kun atleten selv skriver, og kun i dag eller i går (en sen aftenlog); aldrig fremtidige dage.
create policy kost_dag_afvigelser_v1_insert on public.kost_dag_afvigelser_v1 for insert to authenticated
with check (dato between (now() at time zone 'Europe/Copenhagen')::date - 1 and (now() at time zone 'Europe/Copenhagen')::date
  and exists (select 1 from public.athletes a where a.id = kost_dag_afvigelser_v1.athlete_id and a.user_id = (select auth.uid())));
create policy kost_dag_afvigelser_v1_update on public.kost_dag_afvigelser_v1 for update to authenticated
using (exists (select 1 from public.athletes a where a.id = kost_dag_afvigelser_v1.athlete_id and a.user_id = (select auth.uid())))
with check (dato between (now() at time zone 'Europe/Copenhagen')::date - 1 and (now() at time zone 'Europe/Copenhagen')::date
  and exists (select 1 from public.athletes a where a.id = kost_dag_afvigelser_v1.athlete_id and a.user_id = (select auth.uid())));

commit;
