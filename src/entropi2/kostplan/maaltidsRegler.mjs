import { hovedretRolle, hovedretSpaend } from './portionSpaend.mjs'

// Ordre 4227 (Marc 15. dec.: "urealtiske måltider"): måltidsreglerne ét sted. Skillens lav-uge (scripts/kostplan) og
// coachens Generér i appen (generator/index.mjs) bruger samme måltidsloft i gram, samme hovedretsspænd og samme
// grænser for mellemmåltider og hovedmåltider. Spændene for den enkelte vare står i portionSpaend.mjs.

// 2378: 450 g pr. måltid er bunden og mellemmåltidets loft.
export const MAX_MAALTID_GRAM = 450
// 4223: et hovedmåltid vejer ca. dets andel af dagen delt med energitætheden: aftensmad ca. 30 % af dagen ved ca.
// 1,3 kcal/g (kød, ris, grønt) giver 0,23 g pr. dags-kcal, så 3.000 kcal giver ca. 690 g; frokost ca. 25 % ved 1,25
// kcal/g giver 0,20; morgenmad ca. 20 % ved 1,1 kcal/g (grød med mælk) giver 0,18. Toppene (800, 700, 600 g) er det,
// en stor spiser kan nå ved ét bord.
const LOFT_PR_KCAL = { aftensmad: 0.23, frokost: 0.20, morgenmad: 0.18 }
const LOFT_TOP = { aftensmad: 800, frokost: 700, morgenmad: 600 }
// 4224 og 4227: et mellemmåltid har højst en fjerdedel af dagens kcal og højst 600 kcal.
export const MELLEMMAALTID_ANDEL = 0.25
export const MELLEMMAALTID_LOFT_KCAL = 600
// 4227 (4224: "ved meget lavt kulhydrat kan et hovedmaaltid blive ca. 130 kcal"): et hovedmåltid har mindst en
// femtedel af dagen.
export const HOVEDMAALTID_ANDEL = 0.20
// 4227 (4223: "hytteost kan stadig blive 300 g som aftensnack"): hytteost, kvark og skyr som mellemmåltid højst 250 g.
export const SNACK_MEJERI_GRAM = 250
const SNACK_MEJERI = /^(?:hytteost|kvark|skyr)/i

// 'morgenmad', 'frokost', 'aftensmad', 'snack' eller null (ukendt navn, fx "Måltid 2"). Navne med klokkeslæt
// ("07:00 Morgenmad") genkendes også.
export function maaltidsType(navn = '') {
  const n = String(navn).toLowerCase()
  if (/snack|mellem|formiddag|eftermiddag/.test(n)) return 'snack'
  if (/aften|middag/.test(n)) return 'aftensmad'
  if (/frokost/.test(n)) return 'frokost'
  if (/morgen/.test(n)) return 'morgenmad'
  return null
}
export const erHovedmaaltid = navn => ['morgenmad', 'frokost', 'aftensmad'].includes(maaltidsType(navn))
export const erSnack = navn => maaltidsType(navn) === 'snack'

// Måltidsloftet i gram efter dagens kcal og måltidstypen. Andelene gælder fem måltider; med færre måltider bærer hvert
// mere (fire måltider til 2.300 kcal regnes som 2.875). Dage på højst 1.800 kcal og mellemmåltider holdes på 450 g.
export function maaltidsLoft(navn, kcal, antal = 5) {
  const type = maaltidsType(navn)
  if (!LOFT_TOP[type] || !(kcal > 1800)) return MAX_MAALTID_GRAM
  const effektiv = kcal * 5 / Math.min(5, Math.max(1, antal))
  return Math.min(LOFT_TOP[type], Math.max(MAX_MAALTID_GRAM, Math.floor(effektiv * LOFT_PR_KCAL[type] / 5) * 5))
}

// Med flere mellemmåltider deles det, hovedmåltiderne ikke skal have (mindst 22 % hver), mellem dem, dog aldrig under
// 15 % af dagen: tre hovedmåltider og tre mellemmåltider giver 15 % hver (450 kcal ved 3.000 kcal).
export const mellemmaaltidLoft = (dagKcal, antalHoved = 0, antalSnacks = 1) => Math.min(MELLEMMAALTID_LOFT_KCAL,
  Math.round(dagKcal * Math.min(MELLEMMAALTID_ANDEL, Math.max(0.15, (1 - (HOVEDMAALTID_ANDEL + 0.02) * antalHoved) / Math.max(1, antalSnacks)))))
export const hovedmaaltidMin = dagKcal => Math.round(dagKcal * HOVEDMAALTID_ANDEL)

// Højeste portion af en vare i et mellemmåltid (null = ingen særlig grænse).
export const snackMaxGram = name => SNACK_MEJERI.test(String(name ?? '')) ? SNACK_MEJERI_GRAM : null

// 4223: i frokost og aftensmad får første protein og første kulhydrat hovedretsspændet (portionSpaend.mjs); frokost er
// ofte rugbrød med pålæg, så proteinet må ned til 90 g. Giver én post pr. navn: { rolle, spaend } eller null.
export function hovedretVarer(maaltidsnavn, navne) {
  const type = maaltidsType(maaltidsnavn), brugt = new Set()
  return navne.map(name => {
    const rolle = type === 'frokost' || type === 'aftensmad' ? hovedretRolle(name) : null
    if (!rolle || brugt.has(rolle)) return null
    brugt.add(rolle)
    const h = hovedretSpaend(name)
    return { rolle, spaend: rolle === 'protein' && type === 'frokost' ? { min: Math.min(h.min, 90), max: h.max } : h }
  })
}

// 4223: fordel måltidets loft efter rolle, ikke jævnt. items: [{ minGrams, maxGrams, rolle, kcal100, protein100, drikke }].
// Alle varer beholder deres mindste portion; pladsen derover deles i forhold til hver vares spænd gange dens vægt:
// hovedproteinet og kulhydratet 3, tætte varer (mindst 250 kcal pr. 100 g) 2, drikke og mejeri 1, frugt, grønt og sovs
// under 80 kcal og 8 g protein pr. 100 g ½. Små varer (højst 50 g: olie, nødder) beholder hele spændet, når der er plads.
// Giver nye maxGrams i samme rækkefølge; overstiger mindsteportionerne loftet, ændres intet.
export function fordelLoft(items, loft) {
  const sumMin = items.reduce((s, i) => s + i.minGrams, 0)
  if (sumMin > loft || items.reduce((s, i) => s + i.maxGrams, 0) <= loft) return items.map(i => i.maxGrams)
  const vaegt = i => i.rolle ? 3 : i.kcal100 >= 250 ? 2 : i.kcal100 < 80 && !i.drikke && i.protein100 < 8 ? 0.5 : 1
  const smaa = i => i.maxGrams <= 50
  const fri = items.reduce((s, i) => s + (smaa(i) ? i.maxGrams : i.minGrams), 0) <= loft
  const max = (i, k) => fri && smaa(i) ? i.maxGrams : Math.max(i.minGrams, Math.floor((i.minGrams + Math.min(1, vaegt(i) * k) * (i.maxGrams - i.minGrams)) / 5) * 5)
  const sum = k => items.reduce((s, i) => s + max(i, k), 0)
  let lav = 0, hoej = 1
  for (let n = 0; n < 40; n++) { const k = (lav + hoej) / 2; if (sum(k) <= loft) lav = k; else hoej = k }
  return items.map(i => max(i, lav))
}
