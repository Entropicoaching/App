-- Kopi til prøver (ordre 3182). Kørt i prod af Dhurva 5. dec. 2026 kl. 20:18 som meet_results_athlete_write_2948, jf. MARC-SVAR-20261205.md.
-- Ordre 2948: atletens skriveret til egne stævneresultater i public.meet_results. UDKAST, ikke kørt mod prod.
-- Marc 5. dec.: "1" til pakken i plan\2944\SPOERGSMAAL.md ("atletens stævneforsøg").
-- Dhurva kører den under det ja. Coachens politikker (meet_results_select og coachens insert, update, delete) røres ikke.
--
-- Valgt regel (mindste sikre):
-- 1. Én ny kolonne entered_by ('coach' eller 'athlete'), standard 'coach'. Alle eksisterende rækker og alt,
--    coachen indsætter uden at nævne kolonnen, bliver dermed coachens rækker. Ingen eksisterende data ændres.
-- 2. Atleten må indsætte en række, kun med athlete_id = my_athlete_id() og entered_by = 'athlete'.
-- 3. Atleten må rette en række, kun hvis den er hans egen (athlete_id = my_athlete_id()) og stadig
--    entered_by = 'athlete'. with check kræver det samme efter rettelsen, så athlete_id ikke kan flyttes
--    til en anden atlet, og atleten ikke kan gøre sin række til en coachrække.
-- 4. Coachen godkender eller overtager en række ved at sætte entered_by = 'coach' (med sin eksisterende
--    update-politik). Derefter er rækken låst for atleten. Det dækker både "coachen har lavet" og
--    "coachen har godkendt" med én kolonne og uden ny godkendelsesmekanik.
-- 5. Ingen delete-politik til atleten. Kun coachens eksisterende delete gælder.
-- Hvorfor ikke en separat forsøgstabel: appen viser og læser allerede meet_results (squat, bench, deadlift, total),
-- og athleteMeetModel.summarize giver netop bedste godkendte forsøg pr. løft og total. Én kolonne er den mindste ændring.
-- Forudsætter som i prod: public.my_athlete_id() findes, og RLS er slået til på meet_results.

begin;

alter table public.meet_results
  add column if not exists entered_by text not null default 'coach';

alter table public.meet_results
  drop constraint if exists meet_results_entered_by_check;
alter table public.meet_results
  add constraint meet_results_entered_by_check check (entered_by in ('coach', 'athlete'));

comment on column public.meet_results.entered_by is
  'Ordre 2948: coach (standard, låst for atleten) eller athlete (atleten må rette, til coachen sætter coach).';

drop policy if exists meet_results_athlete_insert on public.meet_results;
create policy meet_results_athlete_insert on public.meet_results
  for insert to authenticated
  with check (athlete_id = public.my_athlete_id() and entered_by = 'athlete');

drop policy if exists meet_results_athlete_update on public.meet_results;
create policy meet_results_athlete_update on public.meet_results
  for update to authenticated
  using (athlete_id = public.my_athlete_id() and entered_by = 'athlete')
  with check (athlete_id = public.my_athlete_id() and entered_by = 'athlete');

commit;
