KONTROL 4168: PASS
Kørt én ad gangen med node --test, alle grønne, 0 røde:
- programOpvarmning4168.react.test.mjs 4/4, programQol.react 3/3, prog5.test.js 13/13, programAccessibility.react 5/5
- programBlockReact 2/2, opvarmningBlok4162 8/8, homeOpvarmningBlok4162.react 2/2, opvarmStigeApp 8/8
Diff mod 68c751c8: 7 filer. Kun ProgramTab.jsx (atlet) og opvarmningBlok.mjs (+4 linjer: global) er kilde; src/dashboard og AthleteView er urørt.
Fund:
- Ingen nye imports i ProgramTab.jsx (0 tilføjede import-linjer); hjælperen hentes fra globalThis og er uden effekt, hvis den mangler.
- Kobling: opvarmningBlok.mjs sætter globalen ved indlæsning; HomeSession importerer modulet statisk, athleteEntry peger på HomeSession. Prøven 4 læser begge filer. Program er lazy-loadet, så globalen er sat før visning. Ikke kørt i ægte app (ingen e2e efter ordre).
- Omdannelsen af allWeeks/currentWeek sker øverst i ProgramTabFuld før alle hooks, er ikke selv en hook, og hooks-rækkefølgen er uændret. WeakMap-cachen giver samme objekter for samme indgang, så effekter på allWeeks (blokstatus) ikke gentriggres. Øvelses-id'er bevares, så logning, auto-udfyld og spring over virker som før. readOnly-visning bruger samme sti.
- Opvarmning ligger i session.opvarmning og vises som ren liste (ingen inputs); tæller ikke i "N øvelser · x/y sæt", Gennemført eller logs (prøve 2 dækker det).
- Pas der kun består af opvarmning vises som før (hjælperen splitter ikke dem).
- Billederne: før viser præfikset, efter viser overskriften "Opvarmning" med tre navne uden præfiks før Squat, uden sidelæns rulning.
- Syntetiske data (Cat-cow, Goblet squat, Glute bridge), ingen atletnavne.
Bemærkning (ikke blokerende): AthleteViews egne funktioner (fx autoCompleteSession) ser stadig de rå uger med opvarmning; det er uændret adfærd fra før og berører ikke visningen.
