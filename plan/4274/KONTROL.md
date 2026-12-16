PASS

Kontrol af ordre 4274 (gren ny-klient-smaa-4274, commit cfc10f70). E2E i mock ved 390 px, porte 5491/8491. Spec sluttede med "PASS ny-klient-4271", exit 0. Ingen kode ændret.

a) PASS. Coachens program for ny klient viser "Uge 1 har ingen pas endnu" (felt ugeUdenPas). Teksten "Programmet er udløbet" findes ikke i udskriften.
b) PASS. Torsdag-Hjem starter med "Klar til dit pas" og "Næste træning", før "I dag". Mandag-Hjem starter med dagens pas. "Ugens check-in" kommer først på Hjem efter ugens eneste pas er klaret (hjemSlut), hvilket er tilladt.
c) PASS. Torsdag: "Mangler i dag: vægt og dagsform", ingen mad. "Din kostplan starter mandag 14. dec." Mandag nævnes mad først, efter kostplanen er startet.
d) PASS. "Se planen og køb ind" står over "Log mad". Knappen (seKnapBoks) ligger ved y 680 til 724 px, over bundmenuen og synlig uden rulning ved 390 px. Skærmbilledets bredde er præcis 390 px (2x, 780 px), uden tegn på vandret rulning. Specen har ikke et eget felt for vandret rulning, så det er kun set på billederne.

Billeder: 5-klient-torsdag-hjem.png, 2-coach-program.png, 7-klient-mandag-hjem.png. Alle 11 billeder: outputs\_seneste\4274-kontrol.
