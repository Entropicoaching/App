# 3127p tjek (samlet-3127, 390 px, mock, syntetiske data)
Gren: samlet-3127 = samlet-3117 + samlet-3106 (4877536) + main (allerede med) + e2e-3050-mandag-3120. samlet-3084 sprunget over: konflikt i src/bundleStoerrelse.test.js (git merge --abort).
Hurtige prøver grønne: saetLogEfterRender3106, checkinSoevnDagsform3105, bundleStoerrelse.
E2E grønne: checkin-send-2949, foerste-uge-dato-3050 (E2E_DAG 0 og 3), coach-indbakke-smerte-3055, coach-indbakke-checkin-alene-3004, dagens-pas (tre sæt, genindlæsning viser dem), checkin-soevn-3105.
To forældede specs rettet (kun e2e): checkin-send-2949 (kommentaren står åben siden 3013; selector :scope > summary pga. Om kladden) og foerste-uge-dato-3050 (3101 åbner ny træning af sig selv).
Kendt rød, også på origin/main og uden for denne flettes skyld: e2e/kost-1til1-2034f (Vis detaljer findes ikke). Rettes ikke her.
Billeder: atlet-saet-efter-genindlaesning, atlet-soevnforslag, atlet-kost, coach-checkin.
Fuld src-suite IKKE nået: stod i kø bag 3083p (lås fra 07:57, dens testproces hang uden aktivitet fra 08:01) til 2 t-grænsen. Ingen separat kontrol, intet pushet til main.
