KONTROL: PASS
Kontrol af ordre 4190 (grenen coach-push-4190, HEAD f76f6a44 plus uncommittet arbejdstræ, se fund 1). Ingen kildekode ændret.

Kørt:
- node --test på de fem 4190-prøver plus u8Send og u8Push: 47 prøver, 47 pass, 0 fail.
- Skærmbilleder på egne porte 5693/8693: fra, til og mangler ved 390 og 1280 px, alle seks "PASS coach-push-4190 ...", ingen konsolfejl.
- AthleteView.jsx og Dashboard.jsx: ikke i diff mod origin/kost-coach-samlet-20261214-q..HEAD (26 filer) og ikke i arbejdstræet. Intet push mod main.

Skærmbilleder (plan/4190/kontrol/): k-fra-390, k-fra-1280, k-til-390, k-til-1280, k-mangler-390, k-mangler-1280 (+ k-fra-390-tryk, k-fra-1280-tryk).
- fra 390 og 1280: Indstillinger nederst under Ugen og Mere; kontakten "Push-notifikationer · Fra" tydeligt slukket; forklaringen læsbar, ingen overlap, ingen vandret rulning (scriptet tjekker scrollWidth).
- til: kontakten gylden "Til", tre hændelser, smertegrænse 6/10, stille 22.00 til 07.00; læsbart, intet overlap.
- mangler: kontakten slukket og deaktiveret, teksten "Push er ikke klar endnu" forklarer migration og u8-push.
- Folden er lukket som standard (scriptet asserter el.open === false); billederne er taget efter åbning.

Kode (mål a til h):
a) coach_push_v1.aktiv default false (migration linje 15). OK.
b) handler.mjs runCoachSend læser kun aktiv=eq.true. OK.
c) u8-push kaldes kun i hentOffentligNoegle, som kun kaldes ved tryk (coachPushData.mjs:28). OK.
d) push-payload (coachPushBesked) har kun tal og typer, ingen navne. OK.
e) iStilleTimer håndterer a>b (over midnat) med minut>=a eller minut<b. OK.
f) loggen (claim) skrives før afsendelsen; slettes igen kun hvis ingen enhed nåede. OK.
g) ingen nøgler; kun RFC-testvektorer (offentlige) i u8Send.test.mjs. OK.
h) COACH-PUSH-UDRUL.cmd udruller kun ved kørsel med project ref, har --proeve uden udrulning, ingen nøgler. OK. RLS bevist i PGlite (coachPush4190.rls.test, bestået).

Fund:
1. Uden spærring, men skal rettes før flet: arbejdstræet har uncommittede ændringer (CoachPushKort.mjs, CoachScreen.mjs, bundleStoerrelse.test.js, to prøvefiler) og en urørt ny fil src/entropi2/coach/coachPushVaert.mjs, som Kortet importerer. Jeg kørte prøver og billeder mod arbejdstræet; HEAD f76f6a44 alene er ikke prøvet. Producenten skal committe coachPushVaert.mjs og resten, ellers mangler grenen en fil.
2. Uden spærring: gren-diffen indeholder kun mine nye PNG-filer under plan/4190/kontrol/ som uspores; commit dem eller slet dem efter ønske.

Marc kan se: forsiden nederst har en lukket fold Indstillinger med kontakten "Push-notifikationer · Fra". Før migration og udrulning står der "Push er ikke klar endnu". Intet sendes, før han selv slår til.
