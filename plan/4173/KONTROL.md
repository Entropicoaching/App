PASS
Rettelsen er lille: to linjer i KostIDag.mjs (ledetekst "Spist fra planen · tryk for at rette gram", kun når kanRettePlan og noget er spist) og én tekstlinje i KostvaneCheckin.mjs. Ingen migration, ingen nye data.
Prøven kostRetGram4173 er grøn (1/1) med rettelsen og rød (fail 1) med HEAD~1-udgaverne af begge src-filer; kopier lagt tilbage, git status viser kun plan/4173/gennemgang.txt som ny og src er uændret.
Gammel tekst "Gram rettes i kostloggen" findes ikke andre steder i src eller e2e. Naboprøver kostIDag, dayTargets, view.synthetic (43) og alle kostvane*-prøver (17) er grønne.
Rører ikke AthleteView/Dashboard, opvarmning, Hjem-kosttal, analyse eller familiekost. Kun syntetisk "Atlet W" og "<syntetisk>" i prøverne.
Den fulde suite er ikke kørt her (kører allerede).
