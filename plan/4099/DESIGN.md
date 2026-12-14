# 4099 Husstand i kosten (par og familie)

Marc 13. dec.: "en fælles side hvor man kunne se andre brugere der er koblet på ens kost og tracking, og så lave en fælles liste".

## Begreber
- Husstand: et par eller en familie, højst 8 medlemmer. En atlet er aktivt medlem af højst én husstand ad gangen.
- Medlem: en atletrække (athletes.id) med status accepteret eller forladt. Navnet kopieres fra athletes.name, når medlemmet går ind.
- Invitation: laves af et aktivt medlem, med e-mail eller uden. Har altid en kode på 8 tegn (A til Z og 2 til 9, uden I, O, 0 og 1). Udløber efter 14 dage.

## Samtykke (tovejs)
1. A trykker "Invitér" (med e-mail eller kun kode). Første invitation opretter husstanden med A som medlem. Det er A's samtykke.
2. B ser invitationen under Fælles (samme e-mail som login) eller skriver koden. B trykker "Acceptér". Det er B's samtykke.
3. Først når begge er accepteret, kan de se hinandens delte data. En åben invitation viser ingen data, hverken for A eller B.
4. Alle kan forlade når som helst ("Forlad fællesskabet"). Den forladte ser intet og bliver ikke set; rækken bliver stående som forladt (historik).
5. En invitation med e-mail kan kun accepteres med den e-mail. En invitation kan afvises af modtageren og bruges kun én gang.
6. En familie: invitationen er til husstanden. Den, der accepterer, ser alle aktive medlemmer, og alle ser den nye. Medlemslisten står øverst på siden, så alle kan se, hvem der er med, og forlade.

## Hvad deles
- Kostplanens godkendte uger (kostplan_v1_plans, kostplan_v1_versions, kostplan_v1_approvals), kun status godkendt. Det giver ugeplan og indkøbsliste.
- Dagens kcal og protein: kun summen pr. medlem for i dag (i går og i morgen tilladt for tidszone), via funktionen kost_husstand_v1_dagstal. Ingen enkelte måltider, ingen madvarer.

## Hvad deles ikke
Vægt, readiness, træning, kostlog i detaljer, coachnoter, mål, athletes-rækken. Forslag og arkiverede planer. Ingen ny adgang til athletes, meal_logs eller andre tabeller.

## Coachen
Uændret. Coachens politikker røres ikke; husstanden giver coachen ingen adgang til andre end egne atleter. Husstandens tabeller kan coachen ikke læse.

## Database (supabase/migrations/20261213130000_kost_husstand.sql, køres af Marc)
- kost_husstand_v1, kost_husstand_medlem_v1, kost_husstand_invitation_v1. RLS på alle; authenticated har kun select, alle skrivninger går gennem fire funktioner (security definer, search_path tom): kost_husstand_v1_inviter, _accepter, _afvis, _forlad.
- kost_husstand_v1_ser(atlet): sand, når den indloggede og atleten begge er accepteret i samme husstand og ikke er den samme.
- Tre nye læseregler på kostplanens tabeller bruger ser(). De lægges oven i de eksisterende (permissive, eller).
- Prøver i PGlite: src/entropi2/kostplan/faelles/husstand.rls.test.mjs (accepteret ser, åben invitation ser intet, forladt ser intet, fremmed ser intet, coach uændret, kun dagens sum).

## Appen (Kost, Fælles)
- Ny mappe src/entropi2/kostplan/faelles. Én indgang i Kost: kortet "Fælles" under kostdagen.
- Probe: select på kost_husstand_medlem_v1 med limit 0. Fejl 42P01 eller PGRST205 (tabellen findes ikke, som i produktion i dag): intet vises.
- Siden viser medlemmer med dagens kcal og protein, invitation via e-mail eller kode, åbne invitationer til mig, Forlad.
- Fælles indkøbsliste: for hvert aktivt medlem læses resten af den sendte uge med den samme læsning som "Indkøb fra kostplanen" (createApprovedShopping). Varerne lægges sammen og regnes i hele pakninger efter afdeling med husstandens bygIndkoeb (samme som scripts/kostplan/opskrift-uge.mjs). Varer uden kendt pakning står i gram under deres afdeling. Print-knap.
- Ingen ny regnemodel.
