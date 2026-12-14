# 4152: atletens uge ende til ende på telefonen (390 px, mock)

Målt med plan/4152/ugen.mjs: headless Chromium 390 x 844, mørkt tema, syntetisk atlet med ét pas og en godkendt kostuge
(mandag til søndag, fire måltider pr. dag, 1.650 kcal og 110 g protein i planen). Klokken i browseren er fast pr. scenarie.
Grundlag: samlegren kost-coach-samlet-20261213-h plus kost-ugeoverblik-4101 (fletning aa7249b7). Rettelser i f644266a.
Ét tryk = ét klik. Tastning tælles ikke som tryk, men står noteret. Billeder: plan/4152/skaermbilleder/foer og efter.

## Trykantal

| Scenarie | Handling | Før | Efter | Note |
|---|---|---|---|---|
| Mandag 07:30 | Se næste måltid (Hjem) | 0 | 0 | "Kl. 08:00 · Morgenmad som planlagt" står i "I dag"-kortet |
| Mandag 07:30 | Måltid afkrydset fra Hjem | 1 | 1 | Knappen bestiller måltidet og åbner Kost, hvor det gemmes (3178) |
| Mandag 07:30 | Se dagens kcal og protein på Hjem | ikke muligt | 0 | Før stod kun planens tal; nu "0 af 4 måltider · 0 af 1.650 kcal · 0 af 110 g protein" |
| Mandag 07:30 | Vejning fra Hjem | 2 | 2 | Felt plus Gem. Felt og Gem står nu i én række |
| Mandag 07:30 | Dagsform fra Hjem | 6 | 6 | Udfyld dagsform, fire svar, Gem. Uændret (4012) |
| Mandag 07:30 | Se dagens måltider (Kost i dag) | 1 | 1 | Kost i bundmenuen |
| Mandag 07:30 | Ugens måltider fra Kost i dag | 1 + lang rulning | 1 | Ny knap "Ugens måltider" øverst i Kost i dag ruller til Ugen |
| Mandag 07:30 | Se opskrift på aftensmaden | 1 | 1 | "Se opskrift" under måltidet |
| Mandag 07:30 | Indkøb | 1 | 1 | "Uge og indkøb" åbner listen med afkrydsning og Kopiér |
| Onsdag 17:00 | Se dagens træning fra Hjem | 0 til 1 | 0 til 1 | Passet står øverst; "Se øvelser og coachnoter" er ét tryk |
| Onsdag 17:00 | Start pas og log første sæt | 2 til 4 | 2 til 4 | Start, "Som planlagt" (2); med egen vægt og reps 4 |
| Onsdag 17:00 | Film sættet | 1 | 1 | "Film sættet" i passet, derefter "Optag eller vælg video" |
| Mandag 19:30 | Alt som planlagt | 2 | 2 | Kost, "Alt som planlagt (4)" |
| Mandag 19:30 | Anden mængde på et måltid | 3 | 3 | "Ret mængde", felt, Gem |
| Mandag 19:30 | Hjem efter aftenens kost | kun "Klaret: mad ✓" | kosttal | "4 af 4 måltider · 1.650 af 1.650 kcal · 110 af 110 g protein" |
| Mandag 19:30 | Se ugens måltider fra Hjem | 1 + lang rulning | 1 | "Se ugens måltider" åbner Kost rullet til Ugen (0 px fra toppen) |
| Søndag 18:00 | Ugens check-in | 5 | 5 | "Ugens check-in mangler" øverst, tre svar, Send til coach |
| Søndag 18:00 | Ugens kost (Ugen) | 1 | 1 | Kost; Ugen (4101) står under Kost i dag |

Målt afstand fra Hjems top (mandag morgen): vægtfeltet lå 786 px nede før og 866 px efter, "Udfyld dagsform" 941 før og 969 efter.
Kosttallet og "Se ugens måltider" koster ca. 80 px i "I dag"-kortet, og den enrækkede vægt sparer ca. 56 px igen.
Begge dele ligger under første skærm (bundmenuen begynder ved 788 px), fordi pas-kortet øverst (U9) fylder ca. 470 px.

## De fem mest besværlige ting og hvad der er rettet

1. Hjem sagde intet om spist kcal og protein. Efter "Alt som planlagt" stod kun "Klaret: mad ✓". Rettet: TodayCard viser
   måltider, kcal og protein spist mod planen (kostTalHjem.mjs), også når alt er logget.
2. Ugens måltider (Marcs ord 13. dec.) lå kun i Kost under hele Kost i dag-kortet, ca. 1.500 px nede. Rettet: "Se ugens
   måltider" på Hjem åbner Kost og ruller til Ugen (seUgenSignal.mjs, UgeOverblik ruller flere gange, mens Kost i dag hentes).
3. Samme vej inde i Kost: knappen "Ugens måltider" øverst i Kost i dag ruller til Ugen med ét tryk.
4. Vægtfeltet og Gem stod i to rækker på Hjem og skubbede dagsformen ned. Rettet: én række som i Kost i dag.
5. Ugen landede bag den faste topbjælke efter rulning. Rettet: rullemargen på sektionen.

Ikke rettet, bevidst: dagsformen koster 6 tryk første gang ("Fire korte svar. Næste gang er det ét tryk", 4012). Check-in søndag
koster 5 tryk (tre svar plus Send; 4022). "Morgenmad som planlagt" fra Hjem fører til Kost, hvor måltidet gemmes (3178-designet).
Pas-kortets højde (U9) afgør, at vægt og dagsform ligger under første skærm; det er en designbeslutning uden for denne ordre.
Prøveseeden har planens tal (1.650 kcal, 110 g) forskellige fra atletens mål (2.600 kcal, 160 g), så Kost i dag siger "(mål 160 g)".
Kontrollens fund: den gamle linje "Din kostplan i dag: 4 måltider, 1.650 kcal, 110 g protein." står stadig under kosttallet, fordi
prøverne 1690, 2353 og 2359 kræver den (planlinjen med "N af M logget"). Dobbelt tal, ikke rettet i denne ordre.

## Overlap med dagens ordrer

Ugen (4101) er flettet ind og ikke bygget igen. 4015 (enkel Hjem), 4012 (dagsform), 4022 (check-in-knapper), 4010 (uden net)
rører Hjem og er uændrede. 4106 (Hjem uden net) venter på Marc og er ikke rørt. 4150 (husstand) rører ikke Hjem.
Enkel visning (EnkelKost, 3289) havde allerede kosttal og næste måltid; fuld Hjem har nu det samme.

## Skærmbilleder

Før: skaermbilleder/foer/mandag-morgen-01-hjem.png (Hjem med Mad-rækken uden kosttal), aften-05-hjem-efter.png ("Klaret: mad"
uden tal), mandag-morgen-05-kost-i-dag.png (Kost i dag med Ugen langt nede), traeningsdag-03-pas-aabent.png, soendag-02-checkin-aaben.png.
Efter: skaermbilleder/efter/mandag-morgen-01-hjem.png (kosttal, "Se ugens måltider", vægt i én række), aften-05-hjem-efter.png
(alt logget med kcal og protein), aften-06-ugen-fra-hjem.png (Ugen øverst efter ét tryk fra Hjem), mandag-morgen-05b-ugen-rullet-frem.png
(Ugen efter "Ugens måltider" i Kost i dag), mandag-morgen-03-dagsform-aaben.png.
Rådata: ugen-foer-<scenarie>.json, ugen-efter-<scenarie>.json, log-foer-*.txt, log-efter-*.txt.

## Prøver

Nye: src/entropi2/home/today/hjemKostTal4152.react.test.mjs (4 prøver), src/entropi2/kostplan/atlet/seUgen4152.react.test.mjs (4 prøver).
Røde før rettelsen: 3 af 7 (proever-roede-foer.txt). Grønne efter. Berørte ældre prøver (1690, 2345, 2353, 2359, U5, 4101, Kost i dag) grønne.
Fuld suite: suite-foer.log (fletningen, hurtig delsuite rød alene på bundletallet 1084174 over 1083600 efter 4101),
suite-efter.log: fuld suite grøn 14. dec. 01:54 (SUITE 56c012a0, hurtig delsuite 0 røde, alle blokke 0 fail, i alt 2903+2107+1512+1695+1850+1602 pass).
En tidligere kørsel (suite-efter-1-belastning.log, ikke i git) var rød alene på loaderRegistry.test.js under 91 % CPU-last fra andre suiter; grøn alene på 4 s. Bundletallet er hævet 1032000 til 1034000 med begrundelse i bundleStoerrelse.test.js.
