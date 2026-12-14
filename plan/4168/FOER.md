# 4168 prøve før og efter

Prøve: src/athlete/programOpvarmning4168.react.test.mjs (rigtig React, programReactLoader, syntetiske data).

Før (68c751c8, kun prøven lagt til):
not ok 1 - 4168: opvarmning står som egen blok uden præfiks før arbejdsøvelserne
not ok 2 - 4168: opvarmning tæller ikke i øvelser, sæt eller logger
ok 3 - 4168: lukket pas viser ingen opvarmning; pas uden opvarmning er uændret
not ok 4 - 4168: Program henter hjælperen uden ny import, og HomeSession indlæser den i appen
# tests 4
# pass 1
# fail 3

Efter:
ok 1 - 4168: opvarmning står som egen blok uden præfiks før arbejdsøvelserne
ok 2 - 4168: opvarmning tæller ikke i øvelser, sæt eller logger
ok 3 - 4168: lukket pas viser ingen opvarmning; pas uden opvarmning er uændret
ok 4 - 4168: Program henter hjælperen uden ny import, og HomeSession indlæser den i appen
# tests 4
# pass 4
# fail 0

Skærm 390 px (e2e/opvarmning-program-4168.skaerm.mjs, mock): før står tre navne med "Opvarmning:" i Program; efter 0, blokken "Opvarmning" med tre øvelser står før Squat, ingen sidelæns rulning.
Billeder: 4168-foer-program.png og 4168-efter-program.png.
