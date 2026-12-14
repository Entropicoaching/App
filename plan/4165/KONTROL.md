KONTROL 4165: PASS

Separat kontrol af c28c247a (gren kost-familie-faelles-aftensmad-4165) oven på 61180ff5. Intet committet, intet pushet.

Tjekket
- Diff 61180ff5..HEAD i src, scripts og e2e læst linje for linje.
- erAftensmad bruger samme regel som generator/suggestions.mjs (^aftensmad( tal)?$, små bogstaver); appens planer (PortalPlan, opskrift-uge SLOT_NAVN, husstand.mjs) hedder "Aftensmad". Matcher.
- Fjernelse sker kun, når datoen er i faellesDage OG dagen har et aftensmåltid; andre måltider og dage urørt.
- Fælles liste (KostFaelles): faellesDage kræver harFamilie, slot aftensmad, kendt opskrift (opskrift()) og dato i perioden, altså samme betingelse som faellesIndkoebsPost, der lægger retten på listen. Konsistent.
- approvedShoppingController: læsningen af fælles aftensmad sker efter al evidens, i try/catch (fejl giver []), og efterfølges af `if (!alive() || token !== attempt) return false`. Race håndteret som resten af load.
- Uden husstand/før migration: laesFaellesAftensmad giver [] ved error, manglende tabel eller kast; listen er som før. Eneste ændring er én ekstra select pr. load (kun i KostShoppingFrame, husstand: true).
- Priser: husstand/priser.mjs importeres af praeferencer.mjs og opskrift-uge.mjs (genudsendt). 61180ff5 gav 90 priser, sha256 1d10020ac566d40e både i app og script; HEAD giver det samme (prøven kræver samme objekt og samme hash). Ingen talændringer.
- `git diff 61180ff5 HEAD --stat -- supabase`: tom.
- Ingen rigtige navne: kun Prøvebruger A/B og Lille.

Kommandoer og resultater
- `node --test src/entropi2/kostplan/faelles/*.test.mjs src/entropi2/kostplan/atlet/approvedShopping*.test.mjs scripts/kostplan/opskrift-uge*.test.mjs` (16 filer): 99 pass, 0 fail.
- Ny prøve faellesAftensmad4165.test.mjs kopieret midlertidigt til 4165-foer (61180ff5) og kørt: fail (laesFaellesAftensmad findes ikke). Også adfærdsmæssigt ville den fejle: den gamle controller ignorerer faellesAftensmad, så Linser er 450 g, ikke 422 g. Filen fjernet igen; 4165-foer er ren (git status tom).
- e2e-log 4165-e2e.log: kyllingFaelles "planen bruger 1890 g", noteFaelles "taget af listen", kyllingEgen 1080 g, skyrEgen 2100 g (morgenmad uændret), bredde 390, sidefejl [].
- Skærmbillede a-390-egen-liste.png: noten om fælles aftensmad mandag 14. dec., Kyllingebryst 1080 g, ingen vandret scroll. Den faste topbjælke ligger over dagslisten i billedet (kun skærmbilledets placering, ikke en fejl).

Fund (ikke blokerende)
1. laesFaellesAftensmad (personlig liste) kræver kun opskrift_id != null, ikke at opskriften er kendt. Er en ret fjernet fra kataloget, mister den personlige liste eget aftensmåltid, mens den fælles liste ikke lægger retten på. Kan rettes med samme opskrift()-tjek som i KostFaelles.
2. Coach-navne som "Middag" matcher ikke erAftensmad; så står eget aftensmåltid stadig der (sikker retning: for meget, aldrig for lidt).
3. laesFaellesAftensmad læser hele husstandens tabel uden datofilter (RLS begrænser til husstanden). Lille mængde, men kunne filtreres med .in('dato', dates).

Efter kontrollen (producenten): fund 1 rettet. laesFaellesAftensmad tæller kun retter, der findes i kataloget (opskrift()), som den fælles liste. Prøven har nu en ukendt ret, der ikke fjerner eget aftensmåltid. Målrettede prøver 100 af 100 grønne. Fund 2 og 3 er ikke ændret: Middag giver for meget på listen, aldrig for lidt; læsningen er få rækker.
