KONTROL FAIL (ordren stoppet uden kodeændringer)
Første forsøg (commit 8319a97e) sendte planKommende fra KostDayFrame og gav 0 af 7 kostdage i mock ved 390 og 1280 px, men brød prøver:
- Læsning under rendering i KostDayFrame: samlet SSR-prøverne (src/athlete/samletProeve.test.mjs, 5 røde, "SSR attempted an external capability") og kostDinUgeOeverst3002 (stub uden useEffect).
- Egen læsning med effekt i KostvaneCheckin: kostNyPlanLaesefejl3457.react.test.mjs fejler (tæller gte-læsninger, forventer én; ekstra læsning giver løkke og "Array buffer allocation failed").
Læsningen af næste plans start sker allerede i KostIDag.mjs (readNextPlanStart, linje ca. 630). Rent fix kræver, at KostIDag.mjs/KostLag giver nextStart videre (fx som planKommende til children eller et kald), og det er en fil uden for ordren.
Koden er ført tilbage til 5344aaa1; grenen er grøn som 3968.
