// Ordre 4217 (Marc 15. dec.: "30g havregryn nærmest er intet" og "250g skyr go 200g havgryn ... meget svært at få
// end"): normale spænd for ÉN portion. Smallere end realismeprøven (databasens yderste grænse); opskriftbanken,
// coachens Generér, skillens lav-uge, husstandsplanen og fri-puljen holder sig inden for dem. Varer uden eget spænd
// bruger realismens grænser (portioner.mjs). Modulet har ingen imports, så friPulje og u8-push-bundlen forbliver små.
const SPAEND = {
  'Havregryn': [50, 100],
  'Müsli uden sukker': [40, 120],
  'Skyr naturel': [150, 300],
  // 4341 (tabellen i ordren: skyr og yoghurt 150 til 500 g): græsk yoghurt har samme mindste skål som skyr.
  'Græsk yoghurt 0%': [150, 300],
  'Mælk minimælk': [100, 300],
  // 4223: alle mælketyper og plantedrikke til grød har samme spænd som minimælk.
  'Mælk letmælk': [100, 300],
  'Mælk sødmælk': [100, 300],
  'Havremælk': [100, 300],
  'Sojamælk': [100, 300],
}

export function normaltSpaend(name) {
  return SPAEND[name] ? { min: SPAEND[name][0], max: SPAEND[name][1] } : null
}

// Ordre 4223 (Marc 15. dec.: "urealtiske måltider", chili med 75 g oksekød og 100 g ris ved 3.081 kcal): spænd for
// hovedproteinet og kulhydratkilden i et hovedmåltid (frokost og aftensmad). Én portion kød, kylling eller fisk til
// en voksen er 125 til 250 g rå vægt (en bakke hakket kød på 500 g er to til fire portioner); torsk er mager og
// spises i større stykker. Kogt ris, pasta, bulgur og couscous: 150 g er en lille tallerken, 400 g svarer til ca.
// 140 g tørvare. Kartofler vejes kogte og fylder mere pr. kcal. Kun første protein og første kulhydrat i måltidet
// bruger spændet; resten af måltidet og alle snacks følger de normale spænd.
const HOVEDPROTEIN = {
  'Kyllingebryst': [125, 250], 'Kyllingelår u/skind': [125, 250], 'Kalkun': [125, 250],
  'Hakket oksekød 8%': [125, 250], 'Hakket svinekød': [125, 250], 'Bøf/oksefilet': [125, 250],
  'Svinekød mørbrad': [125, 250], 'Svinekam': [125, 250], 'Laks fersk': [125, 250], 'Torsk': [150, 300],
  'Tun i vand': [90, 180], 'Tofu fast': [125, 250],
}
const HOVEDKULHYDRAT = {
  'Ris kogt': [150, 400], 'Pasta kogt': [150, 400], 'Bulgur kogt': [150, 400], 'Couscous kogt': [150, 400],
  'Quinoa kogt': [150, 350], 'Kartofler kogte': [200, 500], 'Søde kartofler': [200, 500],
}

// Rolle i et hovedmåltid: 'protein', 'kulhydrat' eller null.
export function hovedretRolle(name) {
  return HOVEDPROTEIN[name] ? 'protein' : HOVEDKULHYDRAT[name] ? 'kulhydrat' : null
}

export function hovedretSpaend(name) {
  const s = HOVEDPROTEIN[name] ?? HOVEDKULHYDRAT[name]
  return s ? { min: s[0], max: s[1] } : null
}
