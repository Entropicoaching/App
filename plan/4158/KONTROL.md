PASS

Kontrol af ordre 4158 (separat kontrol, ingen kildeændringer).

Diff f6f924ad..HEAD: kun BundNav.jsx, KostIDag.mjs, prøver, e2e, plan og bundleStoerrelse.test.js (tal hævet 1034000 til 1035000, målt +666 byte). AthleteView og Dashboard er ikke rørt, ingen migration, ingen atletnavne (kun "Atlet W"). Forklaringen vises kun ved kostPakke === false, så coachens forhåndsvisning (felt mangler) viser intet nyt. Egne tal bruger samme felter og validering som manualDraft; gem kræver alle tal (viser "Mangler: Fedt (g)."), knappen er inaktiv under "Gemmer…", så ingen dobbelt gem.

Kørt:
- Enhedsprøver (5 filer): 70 pass, 0 fail.
- e2e EFTER (390 px, porte 5196/8996): exit 0, begge dele grønne.
- e2e FØR (samme spec, porte 5195/8995): exit 1, TimeoutError, forklaringen findes ikke (som forventet).
- Hop-måling FØR (eget script, slettet igen): scrollY før 0, efter 2216 (hop 2216 px). EFTER: spec kræver hop højst 120 px og består.

Skærmbilleder:
- plan\4158\kontrol-efter\uden-pakke.png: forklaringen er rolig og læselig, centreret tekst, knappen Skriv til din coach er tydelig, ingen Kost-fane i bundmenuen.
- plan\4158\kontrol-efter\egne-tal.png: felterne står lige under søgefeltet og "Ikke fundet"-knappen, alle felter på skærmen.
- plan\4158\kontrol-foer\egne-tal-hop.png: FØR-tilstanden efter hoppet.

Fund: ingen reelle fejl. Småting: forklaringsteksten er centreret (ikke venstrejusteret som menupunkterne), kun kosmetik.
