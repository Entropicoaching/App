#!/usr/bin/env node
// Ordre 1537a: node scripts/kostplan/lav-uge.mjs <uge-ind.json> --ud ugeplan.json
// Bygger en ugeplan til skriv-forslag.mjs med generatoren (samme mønster som u10e-toer.test.mjs)
// og skriver ugen som læsbar tekst til chatten. Med --fri <0 til 30> viser teksten også de skalerede gram, atleten ser (2385). Ingen database, nøgler eller net.
// uge-ind.json: { athleteId, goal, intensity, rationale, basisAsOf, calculationBasis?,
//   targets: { kcal, protein, as_of }, carb, fat, start: 'ÅÅÅÅ-MM-DD',
//   dagtyper: [[{ name, items: ['Havregryn', ...] }, ...], ...] }  (dag i bruger dagtyper[i % antal])
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { generateGramPlan } from '../../src/entropi2/kostplan/generator/index.mjs'
import { DANSKE_DAGLIGVARER, MAKRO_TOLERANCE } from '../../src/entropi2/kostplan/realisme.mjs'
import { portionSpaend, retForhold } from '../../src/entropi2/kostplan/portioner.mjs'
import { FOODS } from '../../src/entropi2/kostplan/foedevarer/index.mjs'
import { hovedretRolle, hovedretSpaend } from '../../src/entropi2/kostplan/portionSpaend.mjs'
import { skalerMaaltider, fordelDag } from '../../src/entropi2/kostplan/friPulje.mjs'
import { ForslagFejl, friProcent, tjekUgeplan } from './forslag.mjs'

const stop = message => { throw new ForslagFejl(message) }
const plusDage = (value, n) => new Date(Date.parse(value + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const foodBy = new Map(FOODS.map(f => [f.id, f]))
const navnPaa = foodId => decodeURIComponent(foodId.replace(/^local:/, ''))

// Lofter, så atleten kan spise måltidet (2378): højst 300 g pr. vare (drikke 500 g), 15 g olie og 450 g pr. måltid.
export const MAX_VARE_GRAM = 300
export const MAX_DRIKKE_GRAM = 500
export const MAX_OLIE_GRAM = 15
export const MAX_MAALTID_GRAM = 450
const erDrikke = name => /mælk/i.test(name)
const erOlie = name => /olie/i.test(name)

// 4223: måltidsloftet følger dagens kcal og måltidstypen. 450 g (2378) er bunden og snackens loft, så dage op til
// ca. 2.000 kcal er uændrede. Et hovedmåltid vejer ca. dets andel af dagen delt med energitætheden: aftensmad ca. 30 %
// af dagen ved ca. 1,3 kcal/g (kød, ris, grønt) giver 0,23 g pr. dags-kcal, så 3.000 kcal giver ca. 690 g; frokost ca.
// 25 % ved 1,25 kcal/g giver 0,20; morgenmad ca. 20 % ved 1,1 kcal/g (grød med mælk) giver 0,18. Toppene (800, 700,
// 600 g) er det, en stor spiser kan nå ved ét bord. Snacks bliver ved 450 g: større mellemmåltider er urealistiske.
const LOFT_PR_KCAL = { aftensmad: 0.23, frokost: 0.20, morgenmad: 0.18 }
const LOFT_TOP = { aftensmad: 800, frokost: 700, morgenmad: 600 }
export function maaltidsType(navn = '') {
  const n = String(navn).toLowerCase()
  if (/snack|mellem|formiddag|eftermiddag/.test(n)) return 'snack'
  if (/aften|middag/.test(n)) return 'aftensmad'
  if (/frokost/.test(n)) return 'frokost'
  if (/morgen/.test(n)) return 'morgenmad'
  return 'snack'
}
// Andelene gælder fem måltider; med færre måltider bærer hvert mere (fire måltider til 2.300 kcal regnes som 2.875).
// Dage på højst 1.800 kcal holdes på 450 g uanset antal måltider.
export function maaltidsLoft(navn, kcal, antal = 5) {
  const type = maaltidsType(navn)
  if (type === 'snack' || !(kcal > 1800)) return MAX_MAALTID_GRAM
  const effektiv = kcal * 5 / Math.min(5, Math.max(1, antal))
  return Math.min(LOFT_TOP[type], Math.max(MAX_MAALTID_GRAM, Math.floor(effektiv * LOFT_PR_KCAL[type] / 5) * 5))
}
const erHovedmaaltid = navn => ['aftensmad', 'frokost'].includes(maaltidsType(navn))

function vare(name, sted, hovedSpaend = null) {
  const v = DANSKE_DAGLIGVARER[name]
  if (!v) stop(`${sted}: ${name} findes ikke blandt appens dagligvarer.`)
  // 4223: hovedmåltidets protein og kulhydrat bruger hovedretsspændet (portionSpaend.mjs); kogt ris og kartofler må
  // derfor over 300 g, ellers kan en aftensmad til 3.000 kcal ikke nås uden at proppe tilbehør i.
  const loft = hovedSpaend ? hovedSpaend.max : erOlie(name) ? MAX_OLIE_GRAM : erDrikke(name) ? MAX_DRIKKE_GRAM : MAX_VARE_GRAM
  // 4217: normale portioner fra portioner.mjs (fx havregryn 50 til 100 g), ikke kun realismeprøvens yderpunkter.
  const s = hovedSpaend ?? portionSpaend(name) ?? { min: v.minGram, max: v.maxGram }
  const minGrams = Math.max(5, Math.ceil(s.min / 5) * 5)
  const maxGrams = Math.max(minGrams, Math.floor(Math.min(s.max, loft) / 5) * 5)
  return { foodId: 'local:' + encodeURIComponent(name), minGrams, maxGrams, rolle: hovedSpaend ? hovedretRolle(name) : null }
}

// Varerne i et måltid; i et hovedmåltid får første protein og første kulhydrat hovedretsspændet. Over 2.000 kcal
// løftes deres mindste portion med dagen (halvvejs op i spændet ved 3.000 kcal og derover): generatoren rammer kun
// dagens tal og ville ellers hente de manglende kcal i snacks (hytteost 300 g) og lade risen stå på 150 g.
// Løftet er et ønske: kan dagen ikke nås med det (fx 2.600 kcal med kun 160 g protein), bygges den uden (lavUge).
const loeftFor = kcal => Math.min(0.5, Math.max(0, (kcal - 2000) / 2000))
function maaltidVarer(m, sted, loeft) {
  const brugt = new Set()
  return m.items.map(n => {
    const rolle = erHovedmaaltid(m.name) ? hovedretRolle(n) : null
    const egen = rolle && !brugt.has(rolle)
    if (egen) brugt.add(rolle)
    // Frokost er ofte rugbrød med pålæg: proteinet må ned til 90 g (en dåse tun), aftensmaden holder 125 g.
    const h = egen ? hovedretSpaend(n) : null
    const s = h && rolle === 'protein' && maaltidsType(m.name) === 'frokost' ? { min: Math.min(h.min, 90), max: h.max } : h
    return vare(n, sted, s && { min: s.min + (s.max - s.min) * loeft, max: s.max })
  })
}

// 4223: fordel loftet efter rolle, ikke jævnt. Alle varer beholder deres mindste portion; pladsen derover deles i
// forhold til hver vares spænd gange dens vægt: hovedproteinet og kulhydratet 3 (de bærer retten), tætte varer som gryn,
// nødder, brød og ost 2 (få gram giver mange kcal), drikke og mejeri 1, frugt, grønt og sovs under 80 kcal pr. 100 g ½
// (tilbehør, der ellers fylder loftet uden at give kcal).
const vaegt = i => {
  if (i.rolle) return 3
  const kcal = foodBy.get(i.foodId)?.nutrientsPer100g?.energyKcal ?? 0
  return kcal >= 250 ? 2 : kcal < 80 && !erDrikke(navnPaa(i.foodId)) && (foodBy.get(i.foodId)?.nutrientsPer100g?.proteinG ?? 0) < 8 ? 0.5 : 1
}
function begraensMaaltid(items, sted, loft) {
  const sumMin = items.reduce((s, i) => s + i.minGrams, 0)
  if (sumMin > loft) stop(`${sted}: mindstemængderne giver ${sumMin} g, over loftet på ${loft} g pr. måltid. Fjern en vare fra måltidet.`)
  const uden = ({ rolle, ...i }) => i
  if (items.reduce((s, i) => s + i.maxGrams, 0) <= loft) return items.map(uden)
  // Små varer (højst 50 g: olie, nødder, tomatpuré) beholder hele spændet; de vejer intet, men bærer fedt og smag.
  const smaa = i => i.maxGrams <= 50
  const fri = items.reduce((s, i) => s + (smaa(i) ? i.maxGrams : i.minGrams), 0) <= loft
  const max = (i, k) => fri && smaa(i) ? i.maxGrams : Math.max(i.minGrams, Math.floor((i.minGrams + Math.min(1, vaegt(i) * k) * (i.maxGrams - i.minGrams)) / 5) * 5)
  const sum = k => items.reduce((s, i) => s + max(i, k), 0)
  let lav = 0, hoej = 1
  for (let n = 0; n < 40; n++) { const k = (lav + hoej) / 2; if (sum(k) <= loft) lav = k; else hoej = k }
  return items.map(i => uden({ ...i, maxGrams: max(i, lav) }))
}


// Når lofterne gør, at dagen ikke kan nå kcal og protein inden for 5 %, siges det højt (ikke stille overskridelse).
function tjekDagMod(date, meals, plan, maal) {
  const sum = key => plan.meals.reduce((s, m) => s + m.items.reduce((t, i) => t + i.grams * (foodBy.get(i.foodId)?.nutrientsPer100g?.[key] ?? 0) / 100, 0), 0)
  const mangler = []
  for (const [navn, key, mal] of [['kcal', 'energyKcal', maal.kcal], ['protein', 'proteinG', maal.protein]]) {
    const faktisk = sum(key)
    if (Math.abs(faktisk - mal) > mal * MAKRO_TOLERANCE.procent / 100) mangler.push(`${Math.round(faktisk)} af ${mal} ${navn === 'kcal' ? 'kcal' : 'g protein'}`)
  }
  if (!mangler.length) return
  const fyldt = plan.meals.map((m, j) => ({ navn: m.name, fyldt: m.items.every((i, k) => i.grams >= meals[j].items[k].maxGrams) })).filter(m => m.fyldt).map(m => m.navn)
  // 2392: kcal-hullet fordelt på de fyldte måltider (ellers alle), rundet til 5 kcal, så Claude kan se, hvor meget en tæt vare skal give.
  const hul = maal.kcal - sum('energyKcal'), antal = fyldt.length || plan.meals.length
  const pr = hul > 0 ? ` (ca. ${Math.max(5, Math.round(hul / antal / 5) * 5)} kcal)` : ''
  stop(`${date}: dagen når kun ${mangler.join(' og ')} med lofterne (højst ${MAX_VARE_GRAM} g pr. vare, ${MAX_OLIE_GRAM} g olie og måltidsloftet efter kcal: ${meals.map(m => m.name + ' ' + maaltidsLoft(m.name, maal.kcal, meals.length) + ' g').join(', ')}). ` +
    (fyldt.length ? `Måltid der mangler en tættere vare (fx nødder, olie, mejeri, kød): ${fyldt.map(n => n + pr).join(', ')}.` : `Tilføj en energi- eller proteintæt vare til et måltid${pr ? ' (ca. ' + Math.max(5, Math.round(hul / antal / 5) * 5) + ' kcal pr. måltid)' : ''}.`))
}

// Ordre 2385: med --fri skalerer atletens Kost i dag måltiderne til basen (skalerMaaltider, afrundet til 5 g).
// Udskriften viser både de byggede og de skalerede gram, så Marc godkender de tal, atleten ser.
function skalerDag(day, fri) {
  const meals = day.meals.map((m, j) => ({ id: 'm' + j, name: m.name, foods: m.portions.map(p => {
    const n = foodBy.get(p.foodId).nutrientsPer100g
    return { id: p.foodId, name: navnPaa(p.foodId), grams: p.grams, kcal100: n.energyKcal, protein100: n.proteinG }
  }) }))
  const skaleret = skalerMaaltider(meals, fri).meals
  const sum = (list, key) => Math.round(list.reduce((s, m) => s + m.foods.reduce((t, f) => t + f[key] * f.grams / 100, 0), 0))
  return { meals: skaleret, dag: { kcal: sum(meals, 'kcal100'), protein: sum(meals, 'protein100') }, base: { kcal: sum(skaleret, 'kcal100'), protein: sum(skaleret, 'protein100') } }
}

export function lavUge(ind, { fri = 0 } = {}) {
  const { dagtyper, start, carb, fat, ...felter } = ind ?? {}
  if (!Array.isArray(dagtyper) || !dagtyper.length || dagtyper.some(d => !Array.isArray(d))) stop('dagtyper skal være en liste af dage med måltider.')
  if (!(carb >= 0) || !(fat >= 0)) stop('carb og fat skal være tal i gram.')
  const maal = { kcal: felter.targets?.kcal, protein: felter.targets?.protein, carb, fat }
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = plusDage(start, i)
    const type = dagtyper[i % dagtyper.length]
    const byg = loeft => {
      const meals = type.map((m, j) => ({ id: 'm' + j, name: m.name,
        items: begraensMaaltid(maaltidVarer(m, `${date}, ${m.name}`, loeft), `${date}, ${m.name}`, maaltidsLoft(m.name, maal.kcal, type.length)) }))
      const genereret = generateGramPlan({ targets: maal, mealCount: meals.length, meals })
      // 4217: mælk til havregryn holdes på 2 til 3 gange grynenes vægt efter generatoren.
      const plan = { ...genereret, meals: genereret.meals?.map(m => ({ ...m, items: retForhold(m.items) })) }
      if (!plan.meals?.length) stop(`${date}: generatoren gav ingen gramplan (${plan.message ?? plan.status}).`)
      tjekDagMod(date, meals, plan, maal)
      return plan
    }
    let plan
    try { plan = byg(loeftFor(maal.kcal)) } catch (fejl) { if (!(fejl instanceof ForslagFejl) || !loeftFor(maal.kcal)) throw fejl; plan = byg(0) }
    return { date, meals: plan.meals.map(m => ({ name: m.name,
      portions: m.items.map(item => ({ foodId: item.foodId, grams: item.grams })) })) }
  })
  const ugeplan = { ...felter, days }
  // Samme prøver som skriv-forslag: realisme, kontrakt og 5 %-grænsen.
  const tjekket = tjekUgeplan(ugeplan)
  const pct = friProcent(fri)
  const tekst = tjekket.days.map((d, i) => {
    if (!pct) return [`${d.date}: ${Math.round(d.kcal)} kcal, ${Math.round(d.protein)} g protein`,
      ...days[i].meals.map(m => `  ${m.name}: ${m.portions.map(p => `${navnPaa(p.foodId)} ${p.grams} g`).join(', ')}`)].join('\n')
    const s = skalerDag(days[i], pct)
    return [`${d.date}: basen ${s.base.kcal} kcal, ${s.base.protein} g protein; hele dagen ${s.dag.kcal} kcal, ${s.dag.protein} g protein (fri pulje ${pct} %, ${fordelDag({ kcal: s.dag.kcal, protein: s.dag.protein }, pct).friKcal} kcal)`,
      ...s.meals.map((m, j) => `  ${m.name}: ${m.foods.map((f, k) => `${f.name} ${days[i].meals[j].portions[k].grams} g, atleten får ${f.grams} g`).join('; ')}`)].join('\n')
  }).join('\n')
  return { ugeplan, tekst }
}

async function main(argv) {
  const file = argv.find((arg, i) => !arg.startsWith('--') && argv[i - 1] !== '--ud' && argv[i - 1] !== '--fri')
  const ud = argv[argv.indexOf('--ud') + 1]
  const fri = argv.includes('--fri') ? friProcent(argv[argv.indexOf('--fri') + 1]) : 0
  if (!file || !argv.includes('--ud') || !ud) stop('Brug: node scripts/kostplan/lav-uge.mjs <uge-ind.json> --ud ugeplan.json [--fri <0 til 30>]')
  const { ugeplan, tekst } = lavUge(JSON.parse(readFileSync(file, 'utf8')), { fri })
  writeFileSync(ud, JSON.stringify(ugeplan, null, 1))
  process.stdout.write(tekst + '\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`Stop: ${error.message}\n`)
    process.exitCode = 1
  })
}
