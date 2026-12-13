# 4158: valg

## 1. Atlet uden kostpakke
Valgt: en rolig forklaring under Mere i bundmenuen. Kost-fanen selv forbliver skjult.

Begrundelse:
- Marc 23. nov. (ordre 2034f): kost sælges som pakke, "SKJULT for dem der ikke har". Står stadig i bibliotek/omraader/entropi-coaching.md. Hvis Kost-fanen blev vist med egen logning, ville kost reelt blive givet væk og Marcs dom brudt.
- Atleten får nu en forklaring i stedet for ingenting: under Mere står "Kost er ikke slået til". Et tryk åbner teksten på stedet (indfoldet, ingen sideskift) og knappen "Skriv til din coach", der åbner Beskeder.
- Vises kun, når atletens egen læsning har sat kostPakke === false. Mangler feltet (coachens forhåndsvisning, læsefejl, gamle øjebliksbilleder), vises intet nyt, ligesom Kost i dag vises som før.
- Ingen migration og ingen ændring i produktionsdata. Ingen ny læsning: feltet kostPakke findes allerede på atletrækken (laesninger.js).
- Bygget i BundNav.jsx (fanelisten for Kost hos atleten). AthleteView og Dashboard er ikke rørt. Den indfoldede del er en native details, så der er ingen ny tilstand og ingen ny import (BundNav-prøvernes godkendte importliste er uændret).
- Etiketten er "Kost er ikke slået til" og ikke "Kost", så ingen knap med navnet Kost dukker op for atleter uden pakke (eksisterende prøver for skjult Kost holder).

## 2. Egne tal
Valgt: "Egne tal" (og "Ikke fundet: notér med egne tal") åbner en lille formular lige under søgefeltet i Kost i dag: Måltid (udfyldt med det søgte), Energi (kcal), Protein (g), Kulhydrat (g), Fedt (g) og "Log egne tal". Ingen åbning af laget, intet hop til den gamle kostlog.

Begrundelse:
- Rapport J (11. dec.): "hopper til kostloggens søgefelt 6.000 px nede på siden". Formularen står nu dér, hvor atleten trykkede.
- Samme felter og samme validering som den gamle kostlog (manualDraft.mjs), og samme gem (tracker.log, som Log fri mad bruger). Kostloggens egen formular under "Uge og indkøb" er uændret.
- 1918 (Marc 19. nov.) "må ikke svigte tavst" holdes: mangler et tal, står "Mangler: ..." synligt; et gem i gang gør knappen inaktiv med teksten "Gemmer…". Den gamle prøve for 1918 er skrevet om til den nye vej.
