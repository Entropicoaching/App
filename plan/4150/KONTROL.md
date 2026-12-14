PASS

KONTROL ordre 4150 (gren kost-husstand-familie-4150, oven på 4099). Separat kontrol, 13. dec. 2026.

1. Git: de to øverste commits er 4150's (d2ee7492 gramtabel/TIL-MARC, 68b5a9b8 familie-funktionen), derunder face1d75 KONTROL 4099 PASS. Status: kun untracked plan/4150/PROEVER.md (og min egen skaerm-kontrol/). Ingen ændrede sporede filer.
2. Prøver: de seks filer gav 24 pass, 0 fail (faellesMaaltid, husstandFamilie.rls med PGlite, KostFamilie.react, KostFaelles.react, faellesIndkoeb, husstand.rls fra 4099).
3. Migration: RLS slået til på profil, maaltid og kryds. revoke all fra public/anon/authenticated, kun select til authenticated, select-politikker på min_husstand(). Al skrivning går gennem 6 security definer-funktioner med search_path tom, alle kalder kraev_medlem (kræver atlet og husstand; selve hjælperen er revoked fra alle). Ingen ny coach-politik; coachens mål læses kun fra den indloggedes egen athletes-række. git diff --stat nævner hverken AthleteView eller Dashboard (0 hits). Ingen nøgler eller tegn på kørsel mod produktion; tilbagerulning står som kommentar.
4. RLS-prøven dækker: fremmed og coach ser 0 rækker i alle tre tabeller og får 42501 på alle seks funktioner; anon afvises på tabeller og funktion; forladt ser intet og kan intet; direkte insert/update/delete afvises (profil, måltid, kryds, budget, medlem). Grænser: alder 20 afvist, ukendt allergi, ord over 40 tegn, andel 3, uge der ikke er mandag, dato 61 dage frem, tomt navn, dårligt opskrift-id, ukendt slot, negativt budget, mål 100 kcal, andres profil (P0002). Alder 0 som nedre grænse er kun sikret af check-betingelsen i SQL, ikke prøvet med 0 eller 18 (se fund).
5. Skærmscript (porte 5231/9031): endte med sidefejl [], bredde390: 390, krydsSetAfB: true, bredde1280: 1280. B ser "Brugt 45 kr af 900 kr." efter A's kryds. Billederne: husstanden på 390 viser mål, allergi-knapper, barnet Lille (6 år, 0,5 voksenportion, allergi nødder), fælles aftensmad med dagvælger. Gramtabel pr. person (A 90 g oksekød, B 75 g, Lille 85 g, i alt 250 g) og kcal/protein pr. person. Indkøbslisten har kryds og kr-felt pr. linje, overstreget købt linje og budgetkort. På 1280 står tabellen samlet. En familie kan bruge det. På 390 ruller tabellen vandret i egen kasse (kolonnen B klippes, scroll nødvendig).
6. Navne og nøgler: git grep efter service_role, supabase_key, eyJ giver 0 hits. E-mails i nye linjer er kun a@/b@/x@/coach@proeve.test og b@e2e.test. Kun Prøvebruger A/B og Lille som navne. Ingen rigtige navne set.
7. Mål 1 til 5 mod koden: (1) personPortion kalder husstandsplanens portion() fra husstand/plan.mjs, ingen ny regnemodel; barn uden mål bruger andel af grundportionen. (2) Børneprofiler uden login i kost_husstand_profil_v1 (navn, alder, andel eller kcal/protein, ingen konto). (3) fravalg/kandidater undgår alle medlemmers og børns allergener og "kan ikke lide", fravalgte retter vises med grund; testet. (4) Budget vises "Brugt 45 kr af 900 kr." (5) Afkrydsning i kost_husstand_kryds_v1 pr. husstand/uge/linje, set af B på A's kryds.
8. Processer: ingen lyttende porte på 5231 og 9031 (kun TIME_WAIT); jeg har ikke selv efterladt node/vite. De kørende node.exe er ikke mine.

Fund der ikke stopper PASS:
- plan/4150/PROEVER.md er ikke committet (skal med, så git er rent).
- plan/4150/skaerm-kontrol/ er min mappe med nye billeder; kan slettes af ordren/Marc, jeg har ikke slettet noget.
- Tilføj grænseprøver for alder 0 og 18 samt budget 100001.
- Migrationen skal køres af Marc/Dhurva efter 20261213130000; intet er kørt.
