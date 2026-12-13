# Kontrol 4090 (offline genindlaesning)

PASS

Begrundelse:
- Diff f1ec07c3..HEAD (commit 8faa039c) rummer kun 4 nye filer: src/swOffline4090.test.mjs, plan/4090/offline-proeve.mjs og to skaermbilleder.
- `node src/swOffline4090.test.mjs` giver OK. `node src/swPrecache3961.test.mjs` giver OK (swPrecache3961, ignoreVary).
- public/sw.js er uaendret mod f1ec07c3.
- Ingen filer under src/entropi2/kostplan, ingen AthleteView.jsx eller Dashboard.jsx i diffen.
- Ingen atletnavne eller noegler i diffen (soegt paa key, secret, token, password, eyJ, sk-).

Bemaerkning: ordren ændrer ikke sw.js, saa proeven bekraefter kun, at den eksisterende sw.js allerede opfoerer sig rigtigt.
