PASS
Kontrol af 4218 (gren kost-coach-samlet-20261215-w, HEAD 279d7f07), mock paa egne porte 5518 til 5526 og 8518 til 8526, 390 px for atleten, 1280 px for coachens uge. Ingen kode aendret. Alle egne processer afsluttede (ingen lyttende porte tilbage).
Punkter:
1. Atlet Kost og Ugen med dagknapper (Man 14 til Soen 20, I dag valgt, ingen vandret rulning, scrollWidth 390): PASS (kontrol/ugen/1-ugen-390.png, kost-ugen-overblik-4205).
2. Maaltid med opskrift aabnet (Havregroed med skyr, opskrift og foedevaredata, indkoeb synligt): PASS (kontrol/ugen/2-maaltid-390.png).
3. Ny familie fra start til foerste uge (familie-start-4191, 53 tryk, ingen sidefejl): PASS. Faelles 'Saadan kommer I i gang', seks kostoensker, coach trykker 'Lav foerste uge (udkast)', sender, ugen A 2.382 til 2.411 kcal mod 2.400, B 1.883 til 1.917 mod 1.900; ingen fisk hos A. Skaerm i kontrol/familie/.
4. Coach forside med Familie-maerke (2 maerker, 'Husstand med Forælder B · 2 børn'): PASS (kontrol/familie/c-1280-forside.png).
5. Coach Indstillinger: 'Push-notifikationer · Fra' er standard (390 og 1280, tryk uden udrullet push slaar intet til): PASS (kontrol/push/).
6. Foerste uge-udkast i coachens Kost (fletningen i ClaudeWeek.mjs): PASS, udkastet vises med 7 dage, Mikronaering og Send; kontrol/familie/c-1280-udkast-*.png. Ogsaa kost-ny-klient-foerste-plan-2697 PASS.
7. 'Ret denne dag': PASS paa 390 og 1280 (coach-ret-dag-ved-dagen-4198: editor under dagen, Gem aendrer 1.425 til 1.725 kcal) og kost-ny-klient-ret-dag-2705 PASS (atleten ser den rettede frokost); kontrol/retdag/.
Fund (ingen stopper):
- Begrundelsen 'Første uge ud fra kostønskerne ... Ret dagene og send ugen.' staar stadig paa ugen efter afsendelse (kendt fra 4191, c-1280-sendt-a.png).
- Atletens Kost viser 'mål 95 g' ved siden af '119 g protein' i 2705 og 'mål 160 g' mod 156 i 2697 (seed-tal, ikke undersoegt naermere, ikke noget nyt fra fletningen).
- Ikke kørt: den fulde suite og lint (ikke bedt om).
