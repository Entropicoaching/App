# 4229: kostens testuge, mandag til søndag som atlet

Mock, syntetisk "Atlet W", 390 x 844, mørk. Godkendt kostplan for hver dag mandag 14. til søndag 20. dec.
(Morgenmad med opskrift 478 kcal, Frokost med opskrift 434 kcal, Æble 78 kcal; planens dag 990 kcal, 72 g protein, coachens proteinmål 160 g).
Uret i browseren og i mocken flyttes én dag ad gangen, og samme mock bruges hele ugen.
Gennemgangen er e2e/kost-testuge-4229.spec.mjs; dens log står i plan/4229/testuge.txt.

## Hver dag, trin og tryk (Hjem er startsted)

| Trin | Hvad atleten gør | Tryk før | Tryk efter 4229 |
|---|---|---|---|
| Kost | Tryk Kost i bundmenuen | 1 | 1 |
| Vejning | Tryk feltet Vægt, skriv tallet, Gem vægt | 2 | 2 |
| Planmåltid | "Morgenmad som planlagt" | 1 | 1 |
| Ret gram | "Spist: Morgenmad · 308 g", tryk i feltet, slet 308, skriv 154, Gem | 3 plus sletning af 308 (6 på telefonen) | 2 (Ret, skriv 154, Enter eller Gem) |
| kcal og protein | Står øverst i Kost i dag, ingen tryk | 0 | 0 |
| Resten af dagen | "Alt som planlagt (2)" | 1 | 1 |
| Ugen | Tryk i morgen, tryk et måltid, opskriften står i måltidet, Tilbage | 3 | 3 |
| Indkøb fra i dag | "Uge og indkøb" (huskes åbent på enheden, så fra tirsdag 0 tryk) | 1 mandag, 0 resten | 1 mandag, 0 resten |

Tryk i alt (spec'ens tælling, hvor at skrive i et felt er ét tryk og sletning ikke tælles): før 4229 mandag 12, tirsdag til lørdag 11, søndag 10 (intet "i morgen"); efter 4229 mandag 11, tirsdag til lørdag 10, søndag 9. Før-loggen er plan/4229/testuge-foer.txt (rød), efter-loggen plan/4229/testuge.txt (PASS).

## Hvad hver dag viste

- Kost i dag starter på "I dag 0 af 990 kcal · 0 af 72 g protein (mål 160 g)" alle 7 dage; ingen rest fra i går.
- Vejning: "Vægt: 82,3 kg (i dag) · Snit 7 dage: 82,4 kg" fra tirsdag; én række i weight_logs med dagens dato hver dag.
- Morgenmad: 478 kcal. Ret til 154 g: 239 kcal. Resten: 751 af 990 kcal, 53 af 72 g protein. Tre rækker i meal_logs med dagens dato hver dag.
- Ugen: i dag fremhævet; i morgen viser tre måltider; Morgenmad åbner med ingredienser og opskrift ("Kog havregryn ...").
- Indkøb: mandag 7 dage valgt (14. til 20. dec.), tirsdag 6, ... søndag 1. Ingen forgangne dage. "Mangler at købe: 5 af 5 varer".
- Hjem efter dagen: "Klaret: vægt og mad", "3 af 3 måltider · 751 af 990 kcal".
- Søndag aften med næste uge sendt skifter indkøb til næste uges 7 dage, mandag 21. til søndag 27. dec. (3953, uændret, tjekket i spec'en).
- Ingen browserfejl, ingen vandret rulning ved 390 px.

## De tre fund (rettet i 4229)

1. **Ugen viste forkert spist.** Efter ret gram stod Kost i dag på 751 kcal, men Ugen viste "Spist 990 / 990 kcal" alle 7 dage. Ugen talte planens tal for et spist måltid. Nu får Ugen dagsmodellens spiste tal (de rettede gram) og viser 751.
2. **Ret gram krævede mange tryk.** Feltet fik ikke fokus, det gamle tal skulle slettes, og Enter på telefonens tastatur gemte ikke. Nu får feltet fokus med tallet markeret, så atleten bare skriver det nye tal, og Enter gemmer (formular).
3. **"Vægt gemt: 82.4 kg."** med punktum lige under "Vægt: 82,4 kg". Beskeden gentog det indtastede råt. Nu skrives den med komma som resten af appen.

## Set, ikke rettet (ikke i stykker)

- Planens protein (72 g) og coachens mål (160 g) står begge i linjen; det er seedens plan, der ligger langt fra målet. Rigtige planer ligger inden for 5 % (3854).
- Ugen viser "Plan" for andre dage end i dag, også for i går. Det er 4205's valg.
- "Uge og indkøb" huskes åbent på enheden efter genindlæsning (KostLag, med vilje).
