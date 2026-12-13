PASS

# Kontrol 4101: Kost, Ugen (uafhængig kontrollant)

Metode: headless Chromium mod appens vite (port 5471) og e2e-mocken (port 8741), egen syntetisk uge i mocken (kostplan_v1_plans, _versions, _approvals; 7 versioner, én pr. ugedag 7.-13. dec., effective_from = dagen, calculation_basis.opskrift_ids peger på husstandsopskrifter for 6 aftensretter; søndag er uden opskrift). Kontroltidspunkt 14:3x, så Aftensmad er valgt fra start. Ingen src-filer ændret. Script: C:/Users/nugga/Hara-worker-worktrees/4101-kontrol/kontrol.mjs, rådata ud-efter.json og ud-udenplan.json. Porte lukket bagefter.

## Punkter
- Ingen sidelæns rulning, 390 px: document.documentElement.scrollWidth = 390 (også med opskrift åben). 1280 px: 1280. PASS.
- 7 aftensmåltider man til søn i rækkefølge på 390 px: Man 7. Pasta bolognese med gulerod, Tir 8., Ons 9., Tor 10., Fre 11., Lør 12., Søn 13. (Aftensret 7, uden opskrift: faldt tilbage på fødevarenavn). PASS.
- Aftensmad valgt fra start: aria-selected=true på Aftensmad, 0 tryk. PASS.
- I dag fremhævet: rækken Søn 13. har aria-current=date, lysere baggrund og fed skrift (billede). Kun denne række. PASS, men fremhævningen er diskret (ingen tekst "I dag"); se bemærkning.
- Tryk åbner opskrift: tryk på Ons 9. åbner "Se opskrift" (details open, 1 stk) med ingredienser i atletens gram (400 g) og fremgangsmåde, på både 390 og 1280. Ret uden opskrift (søn) viser fødevare og gram ("Aftensret 7 · 400 g"). PASS.
- Tryk-mål: faneknapper 44 px høje (bredde 79 til 120), alle retknapper målt 44 px eller højere i højden og 115 til 170 px i bredden. PASS.
- Tekst afkortes ikke: ingen knap har scrollWidth over clientWidth (alle trunc=false); lange navne ombrydes over 2 til 4 linjer på 390 px. PASS.
- 1280 px: alle fire kolonner (Morgenmad, Frokost, Aftensmad, Mellemmåltid) med overskrifter, 7 rækker. PASS.
- Coach (1280 px, Åbn programmet, Kost & mål): Ugen vises med samme tabel, I dag fremhævet, 4 kolonner. PASS.
- Uden plan vises intet nyt: atleten uden plan har ingen Kost-fane (nederste menu: Hjem, Program, Fremgang, Beskeder, Mere), og [data-uge-overblik] findes ikke. PASS. Komponenten selv er ikke renderet uden plan i mock, kun dækket af enhedsprøven i ugeOverblik4101.react.test.mjs (ikke kørt af mig).
- Browserfejl (pageerror): ingen.

## Antal tryk
- Før: ikke muligt at se alle 7 (kun I dag plus 3 dage, ingen tidligere). 4 aftensmåltider kræver 1 tryk på "Uge og indkøb" plus 3 valg, hver i en separat visning. Se FOER.md.
- Efter: 0 tryk når Aftensmad er valgt fra start (efter kl. 14), 1 tryk på fanen Aftensmad ellers. Alle 7 samtidigt i én liste.

## Skærmbilleder (plan/4101/skaermbilleder/)
efter-390-atlet-ugen.png, efter-390-atlet-ugen-udsnit.png, efter-390-atlet-opskrift-aaben.png, efter-390-atlet-opskrift-aaben-udsnit.png, efter-390-atlet-fri-ret-gram.png, efter-1280-atlet-ugen.png, efter-1280-atlet-ugen-udsnit.png, efter-1280-atlet-opskrift-aaben.png, efter-1280-coach-kost.png, efter-1280-coach-ugen-udsnit.png, uden-plan-390-hjem.png, uden-plan-1280-hjem.png, foer-390-kost-uden-ugen.png, foer-390-vaelg-plandato.png.

## Bemærkninger (ingen blokerende fejl)
1. src/entropi2/kostplan/atlet/UgeOverblik.mjs linje 15 (BRED = 640) og useBred: bredden vælges efter vinduet, ikke kortet. På 1280 ligger atletens indhold i en ca. 648 px kolonne, så fire kolonner bliver smalle; ord brydes midt i ("kokosmæl|k", "Havregrø|d 7" i fed i dag-række, "oksestrimler|"). Læseligt, men pænere med større tærskel eller min-bredde. Kosmetisk.
2. ugeOverblikModel.mjs maaltidsType: type læses af måltidsnavnet. Et måltid kaldt fx "Kl. 18:30 · Kyllingeskål" (uden ordet aften) havner under Mellemmåltid, ikke Aftensmad. Første kontrolkørsel viste det (søndag stod som "–" under Aftensmad). Er et kendt valg i koden, men coach-navngivning kan give tomme aftenceller.
3. I dag-fremhævningen er svag på mørkt tema; overvej et ord eller mærke. Kosmetisk.
4. Ikke verificeret: lyst tema, rigtig iPhone/Safari, rigtig produktionsdata. Kun mock og Chromium.
