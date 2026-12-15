# KONTROL ordre 4219: u8-push laver selv sine noegler i Vault

Klon C:\Users\nugga\Hara-worker-worktrees\4219, gren push-noegler-4219, commit 662b8e8d, diff mod f8b6079a.
Separat kontrol, 15. dec. 2026. Ingen kode aendret, intet net mod Supabase, ingen fuld suite.

## Hvad jeg tjekkede
- Hele diffen: migration 20261215130000_u8_push_noegler_4219.sql, noegler.mjs, handler.mjs, index.ts, u8Send.test.mjs, bundle.
- `node scripts/u8-push-bundle.mjs --check`: "u8-push.bundle.js svarer til kilden", exit 0.
- `node --test` paa u8PushNoegler4219.test.mjs, u8PushNoegler4219.rls.test.mjs, u8Send.test.mjs, coachPush4190.rls.test.mjs: 19 af 19 groenne, 0 sprunget over.
- Roede foer: worktree paa f8b6079a med de to 4219-proever kopieret ind og node_modules via junction: begge filer fejler (2 fail, 0 pass), fordi migration og noegler.mjs mangler. Junction og worktree fjernet igen; `git worktree list` og `git status` er rene.
- Grep i diffen efter noegleagtige strenge (40+ tegn base64url, eyJ, console.log/error): intet fund. Proeverne bruger syntetiske 'a'.repeat-saet.

## Sikkerhed
- u8_push_noegler(jsonb): security definer, `set search_path = ''`, alle navne skemakvalificerede. `revoke all ... from public, anon, authenticated` fjerner ogsaa Supabases standard-execute fra default privileges; kun service_role faar execute. PGlite-proeven saetter netop `alter default privileges ... grant execute ... to anon, authenticated` op og viser 42501 for anon og authenticated paa laes, gem, cron og vault.decrypted_secrets.
- u8_push_cron_kald(): security definer, tom search_path, revoke ogsaa fra service_role. pg_cron koerer jobbet som postgres (ejer), saa det virker. Cron-kommandoen indeholder ingen hemmelighed; den laeses i Vault ved koersel.
- Foerste kald vinder: p_nye kommer kun fra edge-funktionen med service_role-noeglen (lavNoegler med WebCrypto). Klienten kan ikke paavirke body; public-key-kaldet sender kun `{action}`. Anon kan ikke kalde RPC'en direkte. En angriber kan kun udloese at noeglerne laves tidligere, ikke vaelge dem.
- Laek: public-key svarer kun `publicKey` eller null. Alle fejl i noegleKilde fanges og giver null uden log. send-grenen returnerer aldrig noegler. Ingen console-kald i diffen.
- Kapploeb: pg_advisory_xact_lock inden laes og create_secret i samme transaktion (PostgREST-kald er een transaktion). Andet kald faar det gemte saet og p_nye ignoreres. Hele saettet (offentlig, privat, cron, url) ligger i een Vault-hemmelighed som JSON, saa parret altid hoerer sammen. Formkontrol i SQL (B+86, 43, 43+, https-url til /functions/v1/u8-push) afviser andet med 22023.

## SQL paa rigtig Supabase
- vault.create_secret(tekst, navn, beskrivelse) positionelt og vault.decrypted_secrets: korrekt form. postgres har i Supabase adgang til create_secret og decrypted_secrets (samme vej som SQL-editoren); ikke proevet mod produktion.
- net.http_post med navngivne url, body, headers, timeout_milliseconds: matcher pg_net-signaturen.
- cron.schedule(name, schedule, command) med samme navn erstatter jobbet; migrationen kan koeres igen.
- `create extension if not exists pg_net with schema extensions` og `pg_cron with schema pg_catalog` er Supabases standard.
- Ingen tabel oprettes, aendres eller slettes.

## Noeglerne mod webPush og browseren
- Offentlig noegle = 0x04 || x || y (65 bytes, 87 tegn base64url, starter med B), privat = jwk.d (43 tegn). Samme form som scripts/u8-vapid-noegler.mjs; proeven viser at importVapid kan signere med dem. Formen er den, applicationServerKey forventer. Appen henter noeglen via functions.invoke('u8-push', {action:'public-key'}) i pushData.mjs og coachPushData.mjs; proeven bekraefter at der ikke er nogen konstant.

## Fund
1. Middel (funktion, ikke sikkerhed): saettes VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY og U8_CRON_SECRET i miljoeet, roeres Vault aldrig, og u8_push_cron_kald() returnerer null hver gang; cron kalder saa aldrig u8-push. Miljoevejen og cron-vejen haenger ikke sammen. I dag er der intet tegn paa at hemmelighederne er sat, og ordren lyder paa ingen manuelle hemmeligheder, saa standardvejen virker. Boer staa i overdragelsen: saet ikke disse tre i miljoeet, eller ret senere saa cron ogsaa kan bruge miljoeets hemmelighed.
2. Lav: public-key er uden JWT og koster op til to RPC-kald pr. kald, indtil noeglerne findes (fx hvis migrationen ikke er koert). Derefter huskes de pr. instans.
3. Lav: pg_net laegger anmodningen med x-u8-cron-headeren kortvarigt i net.http_request_queue. Det skema er ikke udstillet i PostgREST og ikke laesbart for anon/authenticated som standard; acceptabelt.
4. Lav: husket-cachen pr. instans betyder at en senere rotation i Vault foerst slaar igennem ved ny instans. Ingen rotation er planlagt.
5. Bemaerkning: u8Send.test.mjs er aendret (noKeys bruger sin egen world().fetch). Aendringen er begrundet: uden miljoenoegler spoerger funktionen nu Vault, og forventningen publicKey null er uaendret.

Ingen alvorlige fund.

KONTROL: PASS (ingen alvorlige fund; RPC og cron-funktion lukket for anon/authenticated med bevis i PGlite, ingen laek af privat noegle eller cron-hemmelighed, foerste kald vinder under laas, proever roede foer og groenne efter, bundle --check groen; fund 1 skal med i overdragelsen)
