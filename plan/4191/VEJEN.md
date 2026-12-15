# 4191: en ny familie fra invitation til første kostuge og fælles indkøb

Mock, syntetiske navne (Forælder A og B som coachens klienter med mål, børnene Lille 6 år og Store 11 år). Familien på 390 px, coachen på 1280 px. Scripts: `e2e/familie-start-4191.foer.mjs` (før rettelserne) og `e2e/familie-start-4191.skaerm.mjs` (efter). Hvert tryk og hver indtastning tæller som ét tryk; log i `plan/4191/skaerm/foer/tryk.txt` og `plan/4191/skaerm/efter/tryk.txt`.

## Før rettelserne: 37 tryk og 5 steder, hvor familien går i stå

Skærmbilleder i `plan/4191/skaerm/foer/`.

1. **Ingen Kost-fane** (00-a-ingen-kost-fane.png). En ny atlet uden sendt kostuge har ingen Kost-fane (kostpakke-reglen 4158); under Mere står kun "Kost er ikke slået til". Familien kan hverken invitere, oprette børn eller skrive ønsker, før coachen har sendt en uge. Og coachen kunne ikke sende en uge uden ønskerne. Hønen og ægget.
2. **A ser ikke B efter koden.** B bruger koden, men A's åbne Fælles viser stadig kun A. Der var ingen Opdatér; A måtte lukke og åbne Fælles (2 tryk).
3. **Ønskerne mangler.** Under Husstanden kunne A kun sætte mål, allergier og "kan ikke lide". Kan lide, budget pr. uge, tid pr. dag og antal måltider (kostskillens seks spørgsmål) fandtes ikke i appen, så coachen måtte spørge uden for appen.
4. **Fælles indkøbsliste er tom** (06-a-liste.png): "Forælder A: ingen sendt kostuge, ikke med i listen". Familien kan ikke komme videre uden coachen.
5. **Coachen ser ingen familie** (07-coach-forside.png, 08-coach-kost-a.png): to klienter uden tegn på, at de hører sammen, og i Kost & mål intet forslag og ingen knap til at lave en uge ud fra familiens oplysninger. Ugen blev lavet uden for appen (skillen entropi-kost).

Tom tilstand i Fælles (01-a-faelles-tom.png) sagde kun "Ingen er koblet på endnu", ikke hvad man skulle gøre, og Fælles ligger nederst under Kost i dag, så man skal rulle for at finde den.

## Efter rettelserne: 53 tryk fra coachens første spørgsmål til den fælles liste, ingen steder i stå

Skærmbilleder i `plan/4191/skaerm/efter/`. Tallet er højere end før, fordi vejen nu er hel: coachen udfylder seks spørgsmål for hver voksen (2 gange 8 tryk) og laver og sender to uger (2 gange 2 tryk), hvilket før slet ikke kunne gøres i appen.

| Hvem | Trin | Tryk | Billede |
| --- | --- | --- | --- |
| Coach | Log ind, Åbn Forælder A, Kost & mål | 5 | |
| Coach | Seks spørgsmål for A, Gem kostønsker | 8 | c-1280-kost-oensker-forælder-a.png |
| Coach | Lav første uge (udkast), Send uge til atleten | 2 | c-1280-udkast-forælder-a.png, c-1280-sendt-a.png |
| Coach | Tilbage, Forælder B, Kost & mål, seks spørgsmål, Lav, Send | 11 | c-1280-udkast-forælder-b.png |
| A | Log ind, Kost (fanen findes nu), Åbn Fælles | 5 | a-390-kost-oensker.png, a-390-faelles-start.png |
| A | Invitér (uden e-mail) | 1 | a-390-kode.png |
| B | Log ind, Kost, Åbn Fælles, skriv kode, Brug kode | 7 | b-390-koblet.png |
| A | Opdatér (ser B uden at lukke) | 1 | |
| A | To børn (navn, alder, allergi, Gem) | 9 | a-390-husstanden.png |
| A | Vælg fælles aftensmad, Lav fælles indkøbsliste | 2 | a-390-liste.png |
| Coach | Forsiden: Familie-mærke på begge, "Husstand med Forælder B · 2 børn" | 2 | c-1280-forside.png |

Det, der er rettet (alt i grenen familie-start-4191):

- **Første uge i appen.** Under Kost & mål, når atleten ingen uge har: "Første uge ud fra kostønskerne" med de seks spørgsmål (coachen kan udfylde dem fra samtalen), valg af startdag (næste mandag eller i morgen) og knappen "Lav første uge (udkast)". Regnemodellen er den eksisterende `opskriftUge` (flyttet uændret fra `scripts/kostplan/opskrift-uge.mjs` til `src/entropi2/kostplan/opskriftUge.mjs`, scriptet re-eksporterer den). Ugen skrives som udkast (7 planer med status forslag, version 1, `opskrift_ids` i `calculation_basis`) præcis som "Start fra sidste uge", og coachen godkender med det ene tryk "Send uge til atleten". A's uge: 2.411, 2.403, 2.410, 2.396, 2.406, 2.382 kcal mod mål 2.400, ingen fisk (allergi), ca. 900 kr af de 1.800 kr, der er delt på husstanden.
- **Kostønsker for atleten** under Kost (over Fælles): samme seks spørgsmål, Gem er låst til allergier er svaret ("Ingen" er et svar). Allergier og "kan ikke lide" kopieres til husstandens række første gang, så de fælles retter undgår dem.
- **Sådan kommer I i gang** i Fælles: seks trin med ✓, næste trin fremhævet, forsvinder når alt er gjort. "Koden venter på accept. Tryk Opdatér, når din partner har brugt den."
- **Opdatér** i medlemslisten (1 tryk i stedet for Luk og Åbn).
- **Coachen ser familien samlet**: husstandens medlemmer står efter hinanden med mærket Familie, og under ⋯ står "Husstand med Forælder B · 2 børn · budget". Funktionen `kost_husstand_v1_coach_oversigt` giver kun coachens egne klienter og kun antal om de andre (ingen børnenavne, ingen allergier).
- **Mocken kender husstandens funktioner** (`e2e/husstand-rpc.mjs`), så hele vejen kan prøves uden database.

Kendte grænser, der ikke er rettet her:

- Fælles ligger stadig nederst under Kost efter Kost i dag; man skal rulle.
- En ny atlet uden kostpakke (ingen uge sendt) har stadig ingen Kost-fane og kan ikke selv svare på kostønskerne i appen. Vejen er nu: coachen spørger og udfylder i Kost & mål, laver første uge, sender, og derefter kan familien alt selv. Et skema under Mere for atleter uden pakke ville kræve en klient i BundNav; ikke gjort.
- Regnemodellen stopper med en klar besked, hvis ønskerne ikke kan opfyldes (fx 30 minutter om dagen: "ingen ret passer inden for 30 minutter"; 45 minutter virker). Beskeden står i appen med råd om at rette ønskerne.
- Budgettet i kostønskerne er pr. person i skillen; i appen deles husstandens budget på voksne (1) og børn (0,5) før regnemodellen, og det står som note under knappen.
- Vandret bredde ved 390 px: 390 (ingen rulning).
