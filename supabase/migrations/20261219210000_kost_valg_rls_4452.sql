-- Ordre 4452: atletens gemValg giver 42501 under de rigtige rettigheder, også ved det første valg.
-- Årsag: supabase-js upsert(raekker, { onConflict: 'version_id,maaltid_nr' }) bliver i PostgREST til
-- INSERT ... ON CONFLICT DO UPDATE SET version_id, maaltid_nr, alternativ_nr, athlete_id = excluded.*, og Postgres
-- kræver UPDATE-ret på alle kolonner i SET, før rækken overhovedet prøves. 4423 gav kun UPDATE på (alternativ_nr, valgt_at).
-- Rettelse: UPDATE-ret på de fire kolonner, som PostgREST sætter, og en udløser, der holder rækkens nøgle og ejer
-- uændret, så en update kun kan skifte ret. Politikkerne fra 4424 (egen godkendt uge, før dagen starter) gælder fortsat.
-- Kræver 20261218220000_kost_valg_4423.sql og 20261219100000_kost_valg_laas_4424.sql først.
-- Køres af Dhurva efter KONTROL PASS; ikke kørt i ordren.
begin;

grant update (version_id, maaltid_nr, alternativ_nr, athlete_id, valgt_at) on public.kost_valg_v1_valg to authenticated;

create function public.kost_valg_v1_valg_fast_noegle() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.version_id is distinct from old.version_id or new.maaltid_nr is distinct from old.maaltid_nr
    or new.athlete_id is distinct from old.athlete_id then
    raise exception 'kost_valg_v1_valg: kun alternativ_nr kan ændres' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.kost_valg_v1_valg_fast_noegle() from public, anon, authenticated;

create trigger kost_valg_v1_valg_fast_noegle before update on public.kost_valg_v1_valg
for each row execute function public.kost_valg_v1_valg_fast_noegle();

commit;
