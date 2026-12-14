# 4190 STATUS: coachens push bag én kontakt, slået fra som standard (14. dec. 2026)

Grundlag: origin kost-coach-samlet-20261214-q (525f5153). Gren coach-push-4190. Marc 12. dec.: "vent til den er blevet udbedret og færdig arbejdet"; 14. dec. kl. 08: "byg videre".

## Migration (ikke kørt, venter på Dhurva lokal efter KONTROL PASS)
`supabase/migrations/20261214150000_coach_push.sql`: coach_push_v1 (kontakten aktiv default false, video, besked, checkin_smerte, smerte_graense 5..8 default 6, stille_fra 22:00, stille_til 07:00), coach_push_enheder_v1 (coachens enheder, unik pr. coach og endpoint), coach_push_log_v1 (kun service_role, unik pr. coach, art og reference). RLS: egen række, og kun for en bruger med mindst én atlet; force row level security på alle tre. Bevis: `src/entropi2/coach/coachPush4190.rls.test.mjs` (PGlite, grøn). Ingen eksisterende tabel røres. Uden migrationen viser appen "Push er ikke klar endnu" og u8-push sender intet til coachen.

## Edge-funktion (som fil, ikke udrullet)
`supabase/functions-udkast/u8-push/handler.mjs`: `runCoachSend` læser kun coaches med aktiv = true og mindst én enhed, finder nyt (ulæste atletbeskeder, atletvideoer i udkast, check-ins med smerte >= grænsen uden coachens Set-markør), kun egne synlige atleter, kun efter første tilmelding og højst 24 t tilbage, skriver loggen før afsendelsen (aldrig to gange), sender ét samlet push til alle coachens enheder, sletter afmeldte enheder (410), ruller loggen tilbage hvis alle enheder fejler, sender intet i stille timer. `runAll` kører atlet- og coachdelen hver for sig, så manglende pakke D ikke stopper coachen. Bundle bygget om: `u8-push.bundle.js`. Udrulning: `C:\Users\nugga\Hara\COACH-PUSH-UDRUL.cmd` (Marc; `--proeve` tjekker kun bundlen).

## App
- `src/entropi2/coach/coachPushRegler.mjs`: delte rene regler (standardvalg, stille timer, nytTilCoach, logRaekker, coachPushBesked uden atletnavne, med badge).
- `src/entropi2/coach/coachPushData.mjs`: læsning (missing/error/ready), kontakten til/fra, tilmeld enhed, gem valg, rydCoachPush (lukker notifikationer med tag coach-nyt, sætter/rydder ikon-tal).
- `src/entropi2/coach/CoachPushKort.mjs`: kortet (switch med aria-checked, enhed, tre hændelser, smertegrænse, stille timer, Gem valg) og CoachPushRyd (rydder kun når kontakten er til og tallet falder).
- `src/entropi2/coach/coachPushVaert.mjs`: det lille i coachens chunk (useCoachPush, coachPushTilstand, CoachPushRyd, browserEnv).
- `src/entropi2/coach/CoachScreen.mjs`: fold "Indstillinger" nederst på forsiden (efter Mere, lukket), kun med klient; kortet hentes lazy, når folden åbnes (IndstillingerFold); CoachPushRyd i både forside og indbakke med antallet af åbne opgaver. AthleteView og Dashboard urørt.
- `src/bundleStoerrelse.test.js`: målt samlet 1110950 og dashboardGzip 171376 (uden lazy chunk 175007); tallene hævet 1052800 -> 1058100 og 162900 -> 163300 efter reglen målt/1,05.
- `public/sw.js`: pushets badge-tal sættes på appens ikon (Badging API), ellers som før.
- `e2e/mock-supabase.mjs`: rettet gammel fejl, så E2E_HIDE_TABLES svarer 42P01 i stedet for 500.

## Prøver
Nye: coachPushRegler4190, coachPushSend4190, coachPushKort4190 (ægte React), coachPushIndstillinger4190, coachPush4190.rls (PGlite). Rettet: u8Send.test.mjs (svaret har nu feltet coach; manglende pakke D alene giver 200 med atletFejl). e2e: `e2e/coach-push-4190.skaerm.mjs` i tilstandene fra, til og mangler ved 390 og 1280 (skærmbilleder i plan/4190/k-*.png), alle PASS.

## KONTROL
plan/4190/KONTROL.md: PASS (separat subagent, prøver 47/47, seks skærmbilleder i plan/4190/kontrol/, mål a til h OK, AthleteView og Dashboard urørt). Fund 1 og 2 (uncommittet arbejdstræ og KONTROLs PNG-filer) er lukket af commit b97d1c89, som committer alt.

## Venter på
Marc: slå kontakten til efter migration og udrulning; sætte hemmeligheder og cron for u8-push. Dhurva: migrationen efter KONTROL PASS.
