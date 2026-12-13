KONTROL PASS

Ændrede filer (git diff HEAD~1): EnkelUge.mjs, HomeSession.mjs og ny prøve enkelKunIDag4015.test.mjs. ProgramEnkel.mjs, AthleteHome.mjs, AthleteView.jsx, enkelVisning.js og kostplan er ikke rørt.
HomeSession: kun én linje ændret (EnkelUge får kunIDag: true og onSeUgen, som kalder setTab('program') og kun sættes, når setTab er en funktion).
Prøver: node --test på src/entropi2/enkel og src/entropi2/home (som filglob, mappeformen fejler på Node 24 uden prøver): 627 pass, 0 fail.
Logik:
- kunIDag: kun passene med dag 'idag' vises, overskrift 'I dag', knap 'Se hele ugen' (kun hvis onSeUgen findes), 'Fra sidste uge' skjules.
- Hviledag: første kommende pas efter ugedag vises med 'Næste pas: <dag>'.
- Ingen flere pas: beskeden 'Ingen flere pas i denne uge.' og stadig linket.
- Uden kunIDag er alt uændret (alle pas, 'Ugens program', intet link, sidste uge). ProgramEnkel kalder EnkelUge uden kunIDag, så Program viser hele ugen som før.
Små noter, ikke fejl: HomeSession-linjen er lang; forrige uges pas skjules på Hjem med vilje. Ingen egne processer blev efterladt.
