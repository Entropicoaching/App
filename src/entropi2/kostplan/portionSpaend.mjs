// Ordre 4217 (Marc 15. dec.: "30g havregryn nærmest er intet" og "250g skyr go 200g havgryn ... meget svært at få
// end"): normale spænd for ÉN portion. Smallere end realismeprøven (databasens yderste grænse); opskriftbanken,
// coachens Generér, skillens lav-uge, husstandsplanen og fri-puljen holder sig inden for dem. Varer uden eget spænd
// bruger realismens grænser (portioner.mjs). Modulet har ingen imports, så friPulje og u8-push-bundlen forbliver små.
const SPAEND = {
  'Havregryn': [50, 100],
  'Müsli uden sukker': [40, 120],
  'Skyr naturel': [150, 300],
  'Græsk yoghurt 0%': [100, 300],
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
