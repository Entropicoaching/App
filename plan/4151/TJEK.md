# 4151 TJEK: coachens morgen i mock (13. dec. 2026)

Grundlag: gren coach-faerdig-4151 (samlegren i plus 4095, 4104, 4107 og 4151s egne ændringer), klon Hara-worker-worktrees/4151, e2e-mock på 8951, vite på 5451, Chromium headless, 390 og 1280 px, opdigtede atleter ("Atlet W", "Atlet X"). Scripts: lib.mjs, h.mjs (opsætning), m.mjs (hele morgenen), k.mjs (video fra tråden med Gem og næste, Coach Briefing, check-in-svar, kostfane), k2.mjs (Send til atleten med felter fra tråden). Skærmbilleder og tekstlog i mapperne m-390, m-1280, k-390-foer, k-390-efter, k2-390-foer, k2-390-efter, k-1280-efter, k2-1280-efter.

## Morgenen (m.mjs): hvad virkede uden rettelse
| Trin | 390 | 1280 |
|---|---|---|
| Forside: Kræver dig i dag med besked, Også-linje og check-in-række | OK | OK |
| Siden sidst (⋯): "Første gang: herfra vises det nye siden dit besøg." uden nul-tal | OK | OK |
| Fjern én: "Fjernet. Fortryd", Fortryd giver rækken tilbage | OK | OK |
| Fjern alle: "Ingen kræver dig i dag.", Fortryd giver alle tilbage | OK | OK |
| Åbn beskedrække: tråden med Send, Gem og næste, Standardsvar, Mine hurtigsvar | OK | OK |
| Se video fra tråden: modalen med svarfelt og Send øverst, analysen bag "Vis analyse" | OK | OK |
| Svar i tråden: "Coach · i dag · Ikke læst endnu" | OK | OK |
| Oversigt: check-in med startsvar og forklaring ved tom liste; kostmål | OK | (fane ikke nået ved 1280, scriptets fanevalg) |
| Kost & mål: "Seneste kostlog: i går" og planfolden | OK | OK |
| Ingen sidefejl, ingen 4xx/5xx | OK | OK |
Coach Briefing viser check-in som "Check-in uge 50 · smerte 6/10 · 0 af 1 pas logget", samme tekst som forsiden (H rettelse 4 holder).

## Fundet og rettet i 4151 (rød før, grøn efter)
1. **Gem og næste fra videomodalen åbnet i tråden gik aldrig videre.** k-390-foer: svaret sendes, men coachen bliver på Atlet W, selv om Atlet X har en ulæst besked. To årsager: (a) gemOgNaeste krævede, at rækken fra Kræver dig var en video, og coachen havde åbnet en beskedrække; (b) køen (coachPriorityItems fra Dashboard) er altid tom i Entropi 2, fordi forsiden læser selv, så Gem og næste meldte "ingen" i alle tilfælde, også for beskeder. Efter: k-390-efter og k-1280-efter: Gem og næste sender videosvaret og åbner Atlet X's tråd (04-efter-gem-og-naeste). Køen registreres nu fra forsidens egne rækker (model.inbox) i CoachView.
2. **Send til atleten med udfyldte felter (fungerer, fokus, næste gang) fra tråden efter en beskedrække gjorde intet.** k2-390-foer: analysen bliver "draft", ingen fejl, modalen bliver stående. Årsag: modalen tog indbakkens vej (saveVideoAndNext), som kræver video-scope. Efter: k2-390-efter: analysen bliver "shared" med works, focus og next_set.
3. **To ens klip stod ens i tråden.** m-390 07: "Video · i dag 16:25 · Ulæst" to gange med samme sæt. Efter: anden række hedder "Video (2) · …" som i Vælg video (videoraekkeSkelnes4151.test.mjs).
4. **Kostfanens ordlyd.** "1 af 7 dage med log" (planfold og dageLoggetTekst) mod "N af 7 dage logget" (KostMaal, weekText). Efter: "dage logget" overalt; k-390-efter 08: "Plan og registreret kost · 1 af 7 dage logget · 900 kcal registreret af 2.605 plan".

Ved 1280 px gav k.mjs samme resultat for Gem og næste (Atlet X's tråd åbnes) og k2.mjs samme for Send til atleten (shared). To TRIN-FEJL ved 1280 (Coach Briefing-knappen og check-in-rækken) skyldes scriptets mobile knapnavne, ikke appen; Coach Briefing er en sidebar-tekst på bred skærm.

## Stadig besværligt (ikke rettet her, uden for ordrens filer eller kræver Marc)
- Forsidens udfoldede atletkort siger både "Kost 07.12.2026 – 13.12.2026: 1/7 dage registreret." og "Kostdage logget: 1/7" (to ordlyde for det samme, coachAtletkort).
- Kræver dig-rækkerne (model.inbox) er ikke den samme kø som Dashboards coachPriorityItems; i Entropi 2 er sidstnævnte tom. Dashboard er låst, så Gem og næste i modalen går via gemOgNaeste, når rækken fra Kræver dig var en besked, og via indbakkens egen vej, når den var en video.
- Mock, ikke app: ingen RLS. 4107s migration (coach_foelg_op_v1) er ikke kørt; uden tabellen bruger Følg op og Siden sidst browseren som før (prøvet i 4107, KONTROL PASS).
