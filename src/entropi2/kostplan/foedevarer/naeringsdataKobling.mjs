// 4163 (Marc 13. dec.): appens lokale dagligvarenavne koblet til én række i Frida 5.5.
// 'direkte' er samme fødevare i samme tilstand. 'naermeste' er den nærmeste række, fordi Frida
// ikke har varen; visningen siger det. Varer uden nogen brugbar række står i MANGLER_GRUND og
// vises som den fødevare, der mangler data (4206: Hummus og Tortilla wrap har nu en nærmeste række).
// De første 37 er de samme som scripts/kostplan/fridaKobling.mjs (en prøve holder dem ens).
export const LOKAL_TIL_FRIDA = Object.freeze(Object.fromEntries([
  ['Agurk', 388], ['Banan', 3], ['Blomkål', 14], ['Blåbær', 1848], ['Broccoli', 17],
  ['Bønner kidney', 1810], ['Champignon', 961], ['Edamame bønner', 1806], ['Græsk yoghurt 2%', 1765],
  ['Grønkål', 23], ['Gulerod', 24], ['Havregryn', 480], ['Hindbær', 1850], ['Hvidkål', 26],
  ['Hytteost', 1678], ['Kalkun', 732], ['Kartofler kogte', 801], ['Kikærter kogte', 1812],
  ['Kyllingebryst', 795], ['Laks fersk', 1658], ['Linser kogte', 1807], ['Løg', 716], ['Mandler', 35],
  ['Mælk minimælk', 1066], ['Olivenolie', 1467], ['Pasta kogt', 1296], ['Peberfrugt rød', 38],
  ['Rapsolie', 1483], ['Ris kogt', 1973], ['Rugbrød', 1671], ['Sesamfrø', 370], ['Skyr naturel', 1693],
  ['Spinat', 50], ['Tomat', 52], ['Torsk', 72], ['Valnødder', 647], ['Æble', 2],
  // Nye i 4163, direkte.
  ['Cornflakes', 395], ['Feta', 73], ['Franskbrød', 861], ['Grovbrød', 1523], ['Grønne bønner', 764],
  ['Hakket oksekød 8%', 1739], ['Honning', 1176], ['Jordbær', 1], ['Kakaomælk', 1205],
  ['Knækbrød', 375], ['Müsli uden sukker', 461], ['Ost 30+', 1274], ['Pesto', 1958], ['Pære', 9],
  ['Riskager naturel', 1748], ['Salat iceberg', 479], ['Soja sauce', 92], ['Syltetøj', 1057],
  ['Tofu fast', 272], ['Tun i vand', 825], ['Æg helt', 1662], ['Ærter frosne', 1821],
  // 4206 (Marc 14. dec.: "koblet rigtige opskrifter på"): opskriftbankens øvrige varer, direkte.
  ['Appelsin', 70], ['Græskarkerner', 1507], ['Laks røget', 1552], ['Smør', 1052], ['Makrel i tomat', 960],
  ['Skinke mager', 693], ['Kvark naturel', 307], ['Tomatpuré', 1216], ['Parmesan', 309], ['Hvedemel', 1301],
  ['Porre', 824], ['Søde kartofler', 714], ['Rødkål', 629], ['Rosenkål', 41], ['Svinekød mørbrad', 771],
  ['Svinekam', 1003], ['Hakket svinekød', 1612], ['Rejer', 518],
].map(([navn, foodId]) => [navn, Object.freeze({ foodId, slags: 'direkte' })]).concat([
  // Nye i 4163, nærmeste: Frida har ingen græsk yoghurt 0 % og ingen "let dressing" som sådan.
  ['Græsk yoghurt 0%', 1693], ['Dressing let', 612],
  // 4206, nærmeste: Frida har ingen hummus (nærmest kogte kikærter, hummus' hovedvare), ingen tortilla
  // (nærmest fint pitabrød, også fladt hvedebrød), rødbeder kun rå eller på glas, og "bøf" er ikke et
  // udskæringsnavn (tykstegsfilet uden kappe).
  ['Hummus', 1812], ['Tortilla wrap', 1704], ['Rødbede kogte', 492], ['Bøf/oksefilet', 805],
].map(([navn, foodId]) => [navn, Object.freeze({ foodId, slags: 'naermeste' })]))))

// 4206: varer uden nogen brugbar række i Frida 5.5. De vises som "Ukendt, mangler data", aldrig med gættede tal.
export const MANGLER_GRUND = Object.freeze({
  'Quinoa kogt': 'Frida 5.5 har kun rå quinoa; rå tal ville give omkring tre gange for meget pr. 100 g kogt.',
  'Bulgur kogt': 'Frida 5.5 har kun rå bulgur; rå tal ville give omkring tre gange for meget pr. 100 g kogt.',
  'Couscous kogt': 'Frida 5.5 har ingen couscous.',
  'Kokosmælk': 'Frida 5.5 har ingen kokosmælk, kun rå kokosnød og kokosolie.',
  'Salsa': 'Frida 5.5 har ingen salsa eller tomatdip.',
  'Proteinmælk': 'Frida 5.5 har ingen proteinberiget mælk.',
  'Cremefraiche 9%': 'Frida 5.5 har kun creme fraiche 18 % og mere; 18 % ville give omkring dobbelt så meget fedt.',
  'Kyllingelår u/skind': 'Frida 5.5 har kun kyllingelår med skind; det ville give for meget fedt.',
})
export const MANGLER_I_FRIDA = Object.freeze(Object.keys(MANGLER_GRUND))
