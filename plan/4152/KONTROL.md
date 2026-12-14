KONTROL 4152: PASS

Separat kontrol af atlet-uge-4152 (HEAD f644266a) mod før-tilstanden aa7249b7 (4152-foer). Egne porte: klon 5484/8754, før 5485/8755.
Script: plan/4152/ugen.mjs, scenarier mandag-morgen, aften og soendag (klon), mandag-morgen og aften (før). Logs: plan/4152/log-kontrol-*.txt og 4152-foer/plan/4152/log-kontrolfoer-*.txt.

## Tryk fra Hjem (egne målinger, 390 x 844, mock)

| Handling | Tryk før | Tryk efter | Note |
|---|---|---|---|
| Vejning fra Hjem (felt + Gem) | 2 | 2 | Gem står nu i samme række som feltet |
| Dagsform fra Hjem | 6 | 6 | uændret (4 svar + åbn + gem) |
| Se dagens måltider (Kost i dag) | 1 | 1 | Kost i bundmenuen |
| Næste måltid logget fra Hjem (Alt som planlagt via Kost) | 2 | 2 | uændret |
| Ugens måltider fra Kost i dag | ingen knap, Ugen 1013 px nede | 1 (knap "Ugens måltider", Ugen 140 px fra top) | ny data-kost-se-ugen |
| Se ugens måltider fra Hjem (aften) | 1 tryk + lang rulning (Ugen 987 px nede) | 1 (Ugen 72 px fra top, lige under topbjælken) | ny data-hjem-se-ugen |
| Se dagens træning | 0 (står øverst på Hjem) | 0 | uændret |
| Søndag: check-in 5, Ugen i Kost 1 | | 5 / 1 | kun efter målt |

## Kosttal og positioner

| Måling | Før | Efter |
|---|---|---|
| kosttal på Hjem, mandag morgen | (ingen) | 0 af 4 måltider · 0 af 1.650 kcal · 0 af 110 g protein |
| kosttal på Hjem, aften efter alt logget | (ingen) | 4 af 4 måltider · 1.650 af 1.650 kcal · 110 af 110 g protein |
| vægtfelt top / Udfyld dagsform top (mandag morgen) | 786 / 941 px | 866 / 969 px |
| Ugen efter tryk fra Hjem | 987 px nede (ingen rulning) | 72 px (scrollMarginTop 72) |
| Ugen efter tryk i Kost i dag | ingen knap, 1013 px nede | 140 px efter 900 ms (glat rulning) |

## Prøver
node --test på de seks filer (hjemKostTal4152, seUgen4152, hjemKostplan1690, u5TodayCard, ugeOverblik4101, kostIDag): 65 pass, 0 fail, 20 s.

## Diff aa7249b7..HEAD
8 filer: src/bundleStoerrelse.test.js, src/entropi2/home/today/{TodayCard.mjs, kostTalHjem.mjs, hjemKostTal4152.react.test.mjs}, src/entropi2/kostplan/atlet/{KostIDag.mjs, UgeOverblik.mjs, seUgenSignal.mjs, seUgen4152.react.test.mjs}. Ingen ændring i src/AthleteView.jsx eller Dashboard. Kcal- og proteinmål kommer fra planens targets i den eksisterende læsevej (todayRead.mjs), ingen ny læsning.

## Billeder set
kontrol/mandag-morgen-01-hjem.png: kosttal og "Se ugens måltider" læselige i I dag-kortet under Mad-knappen; vægtfelt og Gem vægt i én række; intet overlap, ingen vandret rulning.
kontrol/mandag-morgen-05b-ugen-rullet-frem.png: Ugen med faner synlig i øverste del af skærmen efter trykket i Kost i dag.
kontrol/aften-05-hjem-efter.png: "Klaret: mad" plus "4 af 4 måltider · 1.650 af 1.650 kcal · 110 af 110 g protein" og "Se ugens måltider" på Hjem, også når alt er logget.
kontrol/aften-06-ugen-fra-hjem.png: Ugen (Aftensmad-fanen, Man 7. fremhævet som i dag) står lige under topbjælken.
kontrolfoer/aften-05-hjem-efter.png: kun "Klaret: mad", intet kosttal, intet link, Gem vægt på egen række under feltet.

## Fund (ingen blokerer)
1. Første klon-kørsel af mandag-morgen fik blank side ved login (Vite-koldstart samtidig med før-kørslen); kørt igen alene: PASS. Producentens suite (suite-med-cache.mjs) kørte i samme klon under mine kørsler.
2. "Ret mængde" (300 g) i aften-scenariet ser ikke ud til at blive gemt i mocken inden for 2 s (formularen står åben, Morgenmad stadig 250 g); det samme sker i før-tilstanden, så det er ikke 4152. Derfor viser kosttallet 1.650 og ikke 1.725 kcal.
3. På mandag morgen står både den nye linje "0 af 4 måltider · 0 af 1.650 kcal · 0 af 110 g protein" og den gamle "Din kostplan i dag: 4 måltider, 1.650 kcal, 110 g protein" i samme kort. Dobbelt information, ikke en fejl.
4. Kosttalslinjen skubber vægtfeltet ca. 80 px ned (866 px); på 390 x 844 ligger både før og efter vægtfeltet lige under bundmenuen (788 px), så der skal rulles lidt i begge tilstande. Vejning er stadig 2 tryk.

Processer: ingen lukket. Script, Vite, mock og headless Chromium lukkede selv; porte 5484, 5485, 8754 og 8755 er fri efter kørslen. Producentens node-processer (PID 24568, 25528) er ikke rørt.
