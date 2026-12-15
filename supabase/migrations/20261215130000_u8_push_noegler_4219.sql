-- Ordre 4219: coachens push uden manuelle trin. Ikke kørt; Dhurva kører den efter KONTROL PASS (Marc 13. og 15. dec.).
-- Forudsætter 20261214150000_coach_push.sql. Ingen tabel oprettes eller ændres, og ingen nøgle står i filen.
--   u8_push_noegler(p_nye)  edge-funktionen u8-push læser sine nøgler i Vault. Er Vault tom, og sender funktionen et
--                           nyt sæt (laves i funktionen med WebCrypto ved første kald), gemmes det med vault.create_secret
--                           og returneres. Står der allerede et sæt, returneres det, og p_nye ignoreres.
--                           Kun service_role må kalde den.
--   u8_push_cron_kald()     kalder u8-push med {"action":"send"} og headeren x-u8-cron fra Vault (pg_net).
--                           Gør intet, før funktionen har gemt sine nøgler. Ingen rolle uden for databasen må kalde den.
--   cron-jobbet u8-push-send  hvert 5. minut, som 4190 forudsatte. cron.schedule med samme navn erstatter jobbet.
-- Prøvet mod PGlite (Vault, cron og pg_net er syntetiske dér) i src/entropi2/u8/u8PushNoegler4219.rls.test.mjs.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- ===== 1. Nøglerne i Vault =====
-- Ét Vault-hemmeligt felt 'u8_push' med publicKey, privateKey, cronSecret og url som JSON, så sættet altid hører sammen.
create or replace function public.u8_push_noegler(p_nye jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  gemt jsonb;
begin
  -- To samtidige første kald: kun ét sæt gemmes; det andet kald får det gemte.
  perform pg_advisory_xact_lock(hashtext('u8_push_noegler'));
  select s.decrypted_secret::jsonb into gemt from vault.decrypted_secrets s where s.name = 'u8_push' limit 1;
  if gemt is not null or p_nye is null then
    return gemt;
  end if;
  if jsonb_typeof(p_nye) <> 'object'
    or coalesce(p_nye->>'publicKey', '') !~ '^B[A-Za-z0-9_-]{86}$'
    or coalesce(p_nye->>'privateKey', '') !~ '^[A-Za-z0-9_-]{43}$'
    or coalesce(p_nye->>'cronSecret', '') !~ '^[A-Za-z0-9_-]{43,}$'
    or coalesce(p_nye->>'url', '') !~ '^https://[^[:space:]/]+/functions/v1/u8-push$' then
    raise exception 'u8_push_noegler: nøglerne har forkert form' using errcode = '22023';
  end if;
  gemt := jsonb_build_object('publicKey', p_nye->>'publicKey', 'privateKey', p_nye->>'privateKey',
    'cronSecret', p_nye->>'cronSecret', 'url', p_nye->>'url');
  perform vault.create_secret(gemt::text, 'u8_push', 'u8-push: VAPID-nøglepar, cron-hemmelighed og adresse (ordre 4219)');
  return gemt;
end;
$$;
revoke all on function public.u8_push_noegler(jsonb) from public, anon, authenticated;
grant execute on function public.u8_push_noegler(jsonb) to service_role;

-- ===== 2. Det planlagte kald =====
create or replace function public.u8_push_cron_kald()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  gemt jsonb;
begin
  select s.decrypted_secret::jsonb into gemt from vault.decrypted_secrets s where s.name = 'u8_push' limit 1;
  if gemt is null or coalesce(gemt->>'url', '') = '' or coalesce(gemt->>'cronSecret', '') = '' then
    return null;
  end if;
  return net.http_post(
    url := gemt->>'url',
    body := '{"action":"send"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-u8-cron', gemt->>'cronSecret'),
    timeout_milliseconds := 30000);
end;
$$;
revoke all on function public.u8_push_cron_kald() from public, anon, authenticated, service_role;

select cron.schedule('u8-push-send', '*/5 * * * *', 'select public.u8_push_cron_kald()');
