// 4163 (Marc 13. dec.): appens lokale dagligvarenavne koblet til én række i Frida 5.5.
// 'direkte' er samme fødevare i samme tilstand. 'naermeste' er den nærmeste række, fordi Frida
// ikke har varen; visningen siger det. Hummus, Quinoa kogt og Tortilla wrap findes ikke i
// Frida 5.5 (quinoa kun rå), så de står ikke her og vises som den fødevare, der mangler data.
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
].map(([navn, foodId]) => [navn, Object.freeze({ foodId, slags: 'direkte' })]).concat([
  // Nye i 4163, nærmeste: Frida har ingen græsk yoghurt 0 % og ingen "let dressing" som sådan.
  ['Græsk yoghurt 0%', 1693], ['Dressing let', 612],
].map(([navn, foodId]) => [navn, Object.freeze({ foodId, slags: 'naermeste' })]))))

export const MANGLER_I_FRIDA = Object.freeze(['Hummus', 'Quinoa kogt', 'Tortilla wrap'])
