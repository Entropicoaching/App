#!/usr/bin/env node
// Ordre 1537a: node scripts/kostplan/lav-uge.mjs <uge-ind.json> --ud ugeplan.json
// Bygger en ugeplan til skriv-forslag.mjs med generatoren (samme mønster som u10e-toer.test.mjs)
// og skriver ugen som læsbar tekst til chatten. Med --fri <0 til 30> viser teksten også de skalerede gram, atleten ser (2385). Ingen database, nøgler eller net.
// uge-ind.json: { athleteId, goal, intensity, rationale, basisAsOf, calculationBasis?,
//   targets: { kcal, protein, as_of }, carb, fat, start: 'ÅÅÅÅ-MM-DD',
//   dagtyper: [[{ name, items: ['Havregryn', ...] }, ...], ...] }  (dag i bruger dagtyper[i % antal])
// Ordre 4423: valg: 2 eller 3 giver alternative retter pr. måltid (skrives også til <ud>.valg.json), og
//   oensker: { retter: [{ maaltid, varer }], tekster: ['højst 80 tegn'], vilIkke: ['Varenavn'] } bruges (valg4423.mjs).
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { generateGramPlan } from '../../src/entropi2/kostplan/generator/index.mjs'
import { DANSKE_DAGLIGVARER, MAKRO_TOLERANCE } from '../../src/entropi2/kostplan/realisme.mjs'
import { portionSpaend, retForhold } from '../../src/entropi2/kostplan/portioner.mjs'
import { FOODS } from '../../src/entropi2/kostplan/foedevarer/index.mjs'
import { hovedretRolle } from '../../src/entropi2/kostplan/portionSpaend.mjs'
import { maaltidsLoft, maaltidsType, erHovedmaaltid, erSnack, hovedretVarer, fordelLoft, snackMaxGram, anbefaletAntal, anbefalTekst } from '../../src/entropi2/kostplan/maaltidsRegler.mjs'
import { skalerMaaltider, fordelDag } from '../../src/entropi2/kostplan/friPulje.mjs'
import { ForslagFejl, friProcent, tjekUgeplan } from './forslag.mjs'
import { lavAlternativer, holdDagen, udenVilIkke, tjekOensker, RESERVE } from '../../src/entropi2/kostplan/valg4423.mjs'
import { kobletAntal } from '../../src/entropi2/kostplan/kobletAften4420.mjs'

const stop = message => { throw new ForslagFejl(message) }
const plusDage = (value, n) => new Date(Date.parse(value + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const foodBy = new Map(FOODS.map(f => [f.id, f]))
const navnPaa = foodId => decodeURIComponent(foodId.replace(/^local:/, ''))

// Lofter, så atleten kan spise måltidet (2378): højst 300 g pr. vare (drikke 500 g), 15 g olie og 450 g pr. måltid.
export const MAX_VARE_GRAM = 300
export const MAX_DRIKKE_GRAM = 500
export const MAX_OLIE_GRAM = 15
export { MAX_MAALTID_GRAM, maaltidsLoft, maaltidsType } from '../../src/entropi2/kostplan/maaltidsRegler.mjs'
const erDrikke = name => /mælk/i.test(name)
const erOlie = name => /olie/i.test(name)

// 4223 og 4227: måltidsloftet efter kcal, hovedretsspændet og fordelingen af loftet står i den fælles regelfil
// src/entropi2/kostplan/maaltidsRegler.mjs, som coachens Generér i appen også bruger.
function vare(name, sted, hovedSpaend = null, snack = false) {
  const v = DANSKE_DAGLIGVARER[name]
  if (!v) stop(`${sted}: ${name} findes ikke blandt appens dagligvarer.`)
  // 4223: hovedmåltidets protein og kulhydrat bruger hovedretsspændet (portionSpaend.mjs); kogt ris og kartofler må
  // derfor over 300 g, ellers kan en aftensmad til 3.000 kcal ikke nås uden at proppe tilbehør i.
  // 4227: hytteost, kvark og skyr som mellemmåltid højst 250 g.
  const loft = hovedSpaend ? hovedSpaend.max : erOlie(name) ? MAX_OLIE_GRAM : erDrikke(name) ? MAX_DRIKKE_GRAM
    : Math.min(MAX_VARE_GRAM, (snack && snackMaxGram(name)) || MAX_VARE_GRAM)
  // 4217: normale portioner fra portioner.mjs (fx havregryn 50 til 100 g), ikke kun realismeprøvens yderpunkter.
  const s = hovedSpaend ?? portionSpaend(name) ?? { min: v.minGram, max: v.maxGram }
  const minGrams = Math.max(5, Math.ceil(Math.min(s.min, loft) / 5) * 5)
  const maxGrams = Math.max(minGrams, Math.floor(Math.min(s.max, loft) / 5) * 5)
  return { foodId: 'local:' + encodeURIComponent(name), minGrams, maxGrams, rolle: hovedSpaend ? hovedretRolle(name) : null }
}

// Varerne i et måltid; i et hovedmåltid får første protein og første kulhydrat hovedretsspændet. Over 2.000 kcal
// løftes deres mindste portion med dagen (halvvejs op i spændet ved 3.000 kcal og derover): generatoren rammer kun
// dagens tal og ville ellers hente de manglende kcal i snacks (hytteost 300 g) og lade risen stå på 150 g.
// Løftet er et ønske: kan dagen ikke nås med det (fx 2.600 kcal med kun 160 g protein), bygges den uden (lavUge).
const loeftFor = kcal => Math.min(0.5, Math.max(0, (kcal - 2000) / 2000))
function maaltidVarer(m, sted, loeft) {
  const hoved = hovedretVarer(m.name, m.items), snack = !erHovedmaaltid(m.name)
  return m.items.map((n, i) => {
    const s = hoved[i]?.spaend
    return vare(n, sted, s && { min: s.min + (s.max - s.min) * loeft, max: s.max }, snack)
  })
}

function begraensMaaltid(items, sted, loft) {
  const sumMin = items.reduce((s, i) => s + i.minGrams, 0)
  if (sumMin > loft) stop(`${sted}: mindstemængderne giver ${sumMin} g, over loftet på ${loft} g pr. måltid. Fjern en vare fra måltidet.`)
  const naering = i => foodBy.get(i.foodId)?.nutrientsPer100g ?? {}
  const max = fordelLoft(items.map(i => ({ ...i, kcal100: naering(i).energyKcal ?? 0, protein100: naering(i).proteinG ?? 0,
    drikke: erDrikke(navnPaa(i.foodId)) })), loft)
  return items.map(({ rolle, ...i }, k) => ({ ...i, maxGrams: max[k] }))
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

// Ordre 4396 (Marc 17. dec.: "ja til flere måltider ved store kcal-mål"): har en dagtype færre måltider end anbefalet
// ved dagens kcal (anbefaletAntal: 4 under 2.800, 5 til 3.400, 6 over), lægges mellemmåltider til med dagens eget
// mellemmåltids varer hveranden gang. holdAntal: true i uge-ind.json slår det fra.
// 4417 (Marc 18. dec.: "for mange måltider mellem 7-16"): de ekstra mellemmåltider lægges efter kl. 16 (sidst på dagen),
// og et mellemmåltid før frokosten flyttes til efter frokosten, så kun morgenmad og frokost ligger før kl. 16.
const EKSTRA_SNACK = ['Hytteost', 'Knækbrød', 'Æble']
export function medAnbefaletAntal(type, kcal, antal = anbefaletAntal(kcal)) {
  const navne = new Set(type.map(m => m.name))
  const frokost = type.findIndex(m => maaltidsType(m.name) === 'frokost')
  const formiddag = type.filter((m, j) => erSnack(m.name) && j < frokost)
  const ud = type.filter(m => !formiddag.includes(m))
  ud.splice(ud.indexOf(type[frokost]) + 1, 0, ...formiddag)
  const snack = type.find(m => erSnack(m.name))?.items ?? EKSTRA_SNACK
  for (let n = 2; ud.length < antal; n++) {
    const name = `Mellemmåltid ${n}`
    if (navne.has(name)) continue
    ud.push({ name, items: (ud.length - type.length) % 2 === 0 ? snack : EKSTRA_SNACK })
    navne.add(name)
  }
  return ud
}

// Ordre 4420 (koblet kost, 4394): aftensmadFra er den koblede atlets færdige ugeplan (fra lav-uge). Hver dag får samme
// aftensmad (samme varer, Aftensmad kl. 18-19.30) med egne gram; har denne atlet det største kcal-mål, får hver vare
// mindst den koblede atlets gram. Antallet følger kobletAntal: ved mindst 30 % mere end den koblede kommer et ekstra
// mellemmåltid efter aftensmaden frem for en større frokost.
export function aftenFraUge(ugeplan) {
  const ud = {}
  for (const d of ugeplan?.days ?? []) {
    const m = d.meals?.find(x => maaltidsType(x.name) === 'aftensmad')
    if (m?.portions?.length) ud[d.date] = m.portions.map(p => ({ name: navnPaa(p.foodId), grams: p.grams }))
  }
  if (!Object.keys(ud).length) stop('Den koblede uge har ingen aftensmad (lav den med lav-uge.mjs).')
  return ud
}

// Ordre 4423: med valg: 2 eller 3 i uge-ind får hvert måltid i hver dagtype så mange alternative retter (valg4423.mjs),
// og oensker ({ retter, tekster, vilIkke }) bruges: "vil ikke have"-varer tages ud af dagtyperne, ønskeretter står
// først. Ugens dage er første alternativ (atletens standard, når intet er valgt); svaret har valg med alle alternativer.
export function lavUge(ind, { fri = 0, aftensmadFra = null } = {}) {
  const { dagtyper: raa, start, carb, fat, holdAntal, valg: antalValg, oensker: raaOensker, ...felter } = ind ?? {}
  if (!Array.isArray(raa) || !raa.length || raa.some(d => !Array.isArray(d))) stop('dagtyper skal være en liste af dage med måltider.')
  if (antalValg !== undefined && ![2, 3].includes(antalValg)) stop('valg skal være 2 eller 3 (alternative retter pr. måltid).')
  let oensker
  try { oensker = tjekOensker(raaOensker) } catch (e) { stop(e.message) }
  let givne
  try { givne = oensker.vilIkke.length ? raa.map(type => udenVilIkke(type, oensker.vilIkke)) : raa } catch (e) { stop(e.message) }
  if (!(carb >= 0) || !(fat >= 0)) stop('carb og fat skal være tal i gram.')
  const maal = { kcal: felter.targets?.kcal, protein: felter.targets?.protein, carb, fat }
  const aften = aftensmadFra ? aftenFraUge(aftensmadFra) : null, andenKcal = Number(aftensmadFra?.targets?.kcal)
  const antal = aften && andenKcal > 0 && maal.kcal > 0 ? kobletAntal(maal.kcal, andenKcal) : anbefaletAntal(maal.kcal)
  const dagtyper = holdAntal === true || !(maal.kcal > 0) ? givne : givne.map(type => medAnbefaletAntal(type, maal.kcal, antal))
  const lagtTil = dagtyper.some((type, i) => type.length > givne[i].length)
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = plusDage(start, i)
    const fast = aften?.[date], stoerst = fast && maal.kcal > andenKcal
    const type = dagtyper[i % dagtyper.length].map(m => fast && maaltidsType(m.name) === 'aftensmad' ? { ...m, items: fast.map(v => v.name) } : m)
    const byg = loeft => {
      const meals = type.map((m, j) => {
        const sted = `${date}, ${m.name}`
        let items = maaltidVarer(m, sted, loeft)
        if (stoerst && maaltidsType(m.name) === 'aftensmad') items = items.map((v, k) => ({ ...v, minGrams: Math.min(v.maxGrams, Math.max(v.minGrams, Math.ceil(fast[k].grams / 5) * 5)) }))
        return { id: 'm' + j, name: m.name, items: begraensMaaltid(items, sted, maaltidsLoft(m.name, maal.kcal, type.length)) }
      })
      // 4245: lav-uge beholder skabelonens måltider; rammer dagen ikke, stopper lav-uge selv med besked (ingen ekstra måltider).
      const genereret = generateGramPlan({ targets: maal, mealCount: meals.length, meals, ekstraMaaltid: false })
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
  let valg = null
  if (antalValg) {
    const dagtypeFor = days.map((d, i) => i % dagtyper.length)
    const alternativer = dagtyper.map((type, t) => {
      const dag = days[dagtypeFor.indexOf(t)]
      if (!dag) return null
      try {
        const sum = key => dag.meals.reduce((s, m) => s + m.portions.reduce((t, p) => t + p.grams * (foodBy.get(p.foodId)?.nutrientsPer100g?.[key] ?? 0) / 100, 0), 0)
        const skala = { kcal: maal.kcal / sum('energyKcal'), protein: maal.protein / sum('proteinG') }
        return holdDagen(dag.meals.map(m => lavAlternativer({ name: m.name, items: m.portions.map(p => ({ foodId: p.foodId, grams: p.grams })) },
          { antal: antalValg, reserve: RESERVE, oensker, skala, goal: felter.goal, intensity: felter.intensity })), maal, antalValg)
      } catch (e) { stop(`${dag.date}: ${e.message}`) }
    })
    days.forEach((d, i) => { d.meals = alternativer[dagtypeFor[i]].map(alts => ({ name: alts[0].name,
      portions: alts[0].items.map(item => ({ foodId: item.foodId, grams: item.grams })) })) })
    valg = { antal: antalValg, dagtypeFor, alternativer: alternativer.map(type => type && type.map(alts => alts.map(a => ({ name: a.name, kilde: a.kilde, ...(a.faerre ? { faerre: true, grund: a.grund } : {}),
      portions: a.items.map(item => ({ foodId: item.foodId, grams: item.grams })), kcal: Math.round(a.totals.kcal), protein: Math.round(a.totals.protein) })))) }
  }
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
  const valgTekst = valg ? '\n\nValg pr. måltid (første er standard):\n' + valg.alternativer.map((type, t) => type && `Dagtype ${t + 1}:\n` + type.map(alts =>
    `  ${alts[0].name}: ${alts.map((a, k) => `${k + 1}) ${a.portions.map(p => `${navnPaa(p.foodId)} ${p.grams} g`).join(', ')} (${a.kcal} kcal, ${a.protein} g protein)`).join('  ')}${alts[0].grund ? `\n    ${alts[0].grund}` : ''}`).join('\n')).filter(Boolean).join('\n') : ''
  const ekstra = valg ? { valg } : {}
  if (lagtTil) return { ugeplan, tekst: `${anbefalTekst(antal, maal.kcal)}: mellemmåltider er lagt til dagtyper med færre (holdAntal: true slår det fra).\n${tekst}${valgTekst}`, ...ekstra }
  return { ugeplan, tekst: tekst + valgTekst, ...ekstra }
}

async function main(argv) {
  const file = argv.find((arg, i) => !arg.startsWith('--') && !['--ud', '--fri', '--aftensmad-fra'].includes(argv[i - 1]))
  const ud = argv[argv.indexOf('--ud') + 1]
  const fri = argv.includes('--fri') ? friProcent(argv[argv.indexOf('--fri') + 1]) : 0
  if (!file || !argv.includes('--ud') || !ud) stop('Brug: node scripts/kostplan/lav-uge.mjs <uge-ind.json> --ud ugeplan.json [--fri <0 til 30>] [--aftensmad-fra <koblet-ugeplan.json>]')
  const aftensmadFra = argv.includes('--aftensmad-fra') ? JSON.parse(readFileSync(argv[argv.indexOf('--aftensmad-fra') + 1], 'utf8')) : null
  const { ugeplan, tekst, valg } = lavUge(JSON.parse(readFileSync(file, 'utf8')), { fri, aftensmadFra })
  writeFileSync(ud, JSON.stringify(ugeplan, null, 1))
  if (valg) writeFileSync(ud.replace(/(\.json)?$/, '.valg.json'), JSON.stringify(valg, null, 1))
  process.stdout.write(tekst + '\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`Stop: ${error.message}\n`)
    process.exitCode = 1
  })
}
