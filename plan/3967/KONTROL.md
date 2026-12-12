KONTROL PASS

Ordre 3967, kontrol af diffen i src\entropi2\kostplan\atlet\ (ingen kildefiler rettet).
- manglerLinje i kostIDagModel.mjs viser hele tal (hele(Math.max(1, rest))). Rest og "nået" afgøres stadig uafrundet, så 0,4 g mangler vises som "1 g protein mangler." og 176,4 mod 176,4 er stadig "nået".
- Tilbage i dag i KostplanAtlet.mjs bruger heleKcal til både kcal og protein, kun i visningen. Modellen er uændret.
- Dagens kostplan: ny details med aria-label "Dagens plan" og summary "Vis dagens plan", lukket som standard. Hele det gamle indhold (status, måltider, mikro, råd) ligger inde i folden, intet fjernet.
- Fejl, varsler og "Hent dagen igen" og "ikke tilsluttet" er flyttet op over folden. Folden åbner selv ved uafklaret dag eller blokeret måltid.
- Rettede prøver (3228, 3818, 2387, view.synthetic) ændrer kun forventet tekst til hele tal og tjekker den ydre fold. Ny kostHeleTalFoldet3967.test.mjs dækker tal, nået, fold og intet fjernet.
- Kørt: node --test src/entropi2/kostplan/atlet/*.test.mjs giver 608 tests, 608 pass, 0 fail.
- Hele suiten meldt grøn af producenten, ikke kørt igen her.
