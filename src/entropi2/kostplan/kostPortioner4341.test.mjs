import test from 'node:test'
import assert from 'node:assert/strict'
import { generateCoachGrams } from './coach/gramPlan.mjs'
import { catalogFoods } from './coach/model.mjs'
import { FOODS } from './foedevarer/index.mjs'
import { hovedretRolle } from './portionSpaend.mjs'
import { basisSlags, maaltidsLoft } from './maaltidsRegler.mjs'

// Ordre 4341 (Marc 15. dec.: "oplever stadig der er urealtiske måltider fx 30g havregryn og 250ml mælk ... 250g skyr go
// 200g havgryn hvilket er meget svært at få"). 4226p, 4298 og 4319 rettede enkelte regler; her går prøven en hel uge
// igennem for tre syntetiske profiler (ca. 1.800, 2.800 og 3.800 kcal, ingen rigtige data), som coachen laver den med
// Generér: skiftende mål (træning og hvile), 3 til 6 måltider, med og uden valgt antal, og nogle dage med coachens egen
// morgenmad eller eget mellemmåltid. Hvert måltid holder de faste grænser i tabellen, og dagen rammer kcal inden for 7 %
// og protein inden for 10 % (som kostHoejeMaal4304 og kostGenererIgen4321).
export const GRAENSER = Object.freeze([
  { vare: 'Havregryn', regel: /^Havregryn$/, min: 40, max: 120 },
  { vare: 'Skyr og yoghurt', regel: /^(?:Skyr|Græsk yoghurt|Yoghurt)/, min: 150, max: 500 },
  { vare: 'Mælk og plantedrik', regel: /mælk$/i, min: 0, max: 400 },
])
export const ANDEL_MAX = 0.6
const GRYN = /^(?:Havregryn|Müsli)/
const MAELK = /mælk$/i

// Hovedretten i et måltid: hovedretsvarerne (kød, fisk, ris, kartofler), de fyldige baser (gryn, brød, skyr, hytteost,
// æg) og mælken i en grød, når den står højst 3 gange grynene (portioner.mjs FORHOLD). Alt andet (frugt, grønt, nødder,
// mælk uden grød eller ud over forholdet) må højst fylde 60 % af måltidets vægt, når måltidet har en hovedret.
function hovedret(item, items) {
  const name = item.food.name
  if (hovedretRolle(name) || basisSlags(name)) return true
  const gryn = items.filter(it => GRYN.test(it.food.name)).reduce((s, it) => s + it.grams, 0)
  return MAELK.test(name) && gryn > 0 && item.grams <= 3 * gryn + 5
}

export function fund4341(meal) {
  const items = meal.items.filter(it => it.grams > 0), ud = []
  const total = items.reduce((s, it) => s + it.grams, 0)
  for (const it of items) for (const g of GRAENSER) {
    if (g.regel.test(it.food.name) && (it.grams < g.min || it.grams > g.max)) ud.push(`${meal.name} ${it.food.name} ${it.grams} g uden for ${g.min} til ${g.max}`)
  }
  if (items.some(it => hovedret(it, items))) for (const it of items) {
    if (!hovedret(it, items) && it.grams > ANDEL_MAX * total) ud.push(`${meal.name} ${it.food.name} ${it.grams} af ${total} g`)
  }
  return ud
}

const foods = catalogFoods(FOODS)
const id = name => 'local:' + encodeURIComponent(name)
const NAVNE = { 3: ['Morgenmad', 'Frokost', 'Aftensmad'], 4: ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad'],
  5: ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2'],
  6: ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2', 'Mellemmåltid 3'] }
const maal = (kcal, pp, cp = 0.45) => {
  const protein = Math.round(kcal * pp / 4), carb = Math.round(kcal * cp / 4)
  return { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9) }
}
// Coachens egne varer i ét måltid (Generér med valgte varer, grænser 5 til 1.000 g, som editoren spænder ind).
const VALG = { groed: ['Havregryn', 'Mælk minimælk'], skyrGryn: ['Skyr naturel', 'Havregryn'],
  groedBanan: ['Havregryn', 'Mælk letmælk', 'Banan'], skyrGrynBanan: ['Skyr naturel', 'Havregryn', 'Banan'], skyr: ['Skyr naturel'],
  // KONTROL 4341: græsk yoghurt 0 % med havregryn og blåbær faldt til 100 g, da morgenmaden fik tilbehør.
  yoghurtBlaabaer: ['Græsk yoghurt 0%', 'Havregryn', 'Blåbær'], skyrAeble: ['Skyr naturel', 'Havregryn', 'Æble'] }
// Ugen: [kcal-faktor, proteinandel, måltider, valgt antal, coachens valg, måltidets plads].
const UGE = [
  [1.00, 0.30, 4, true, null], [1.05, 0.30, 5, true, 'groed', 0], [0.95, 0.25, 3, true, 'skyrGryn', 0],
  [1.00, 0.35, 4, false, null], [1.10, 0.30, 5, false, 'skyrGrynBanan', 0], [0.90, 0.30, 4, true, 'groedBanan', 0],
  [1.00, 0.30, 6, true, 'skyr', 2],
  // KONTROL 4341: ekstra dage 8 og 9 med coachens yoghurt eller skyr, havregryn og bær eller æble.
  [0.80, 0.25, 4, true, 'yoghurtBlaabaer', 0], [1.00, 0.25, 4, true, 'skyrAeble', 0],
]
export const PROFILER = [1800, 2800, 3800]

export function uge(kcal) {
  return UGE.map(([f, pp, mc, hold, valg, plads], d) => {
    const t = maal(Math.round(kcal * f / 50) * 50, pp)
    const sel = NAVNE[mc].map((name, i) => ({ id: `d${d}m${i}`, name,
      items: valg && i === plads ? VALG[valg].map(n => ({ foodId: id(n), minGrams: 5, maxGrams: 1000 })) : [] }))
    return { dag: d + 1, maal: t, mc, hold, plan: generateCoachGrams(sel, t, foods, { holdAntal: hold }) }
  })
}

export function dagFund({ dag, maal: t, mc, hold, plan }, kcal) {
  const ud = [], label = `${kcal}/dag ${dag}`
  // Uden valgt antal må Generér stadig lægge et måltid til (4289); med valgt antal aldrig (4298).
  if (hold && plan.meals.length !== mc) ud.push(`${label}: ${plan.meals.length} måltider`)
  const all = plan.meals.flatMap(m => m.items)
  const sum = key => all.reduce((s, it) => s + it.food.per100g[key] * it.grams / 100, 0)
  const dk = (sum('kcal') - t.kcal) / t.kcal * 100, dp = (sum('protein') - t.protein) / t.protein * 100
  // Samme undtagelse som kostHoejeMaal4304: 3 måltider, hvor alle er fulde (seks varer eller mindst 85 % af gramloftet),
  // må ligge under målet, når afvigelsen vises; det løses kun ved et højere gramloft, som er Marcs valg (4314).
  const fuld = mc === 3 && plan.meals.every(m => m.items.length >= 6 || m.items.reduce((s, it) => s + it.grams, 0) >= 0.85 * maaltidsLoft(m.name, t.kcal, mc))
  if ((Math.abs(dk) > 7 || Math.abs(dp) > 10) && !(fuld && dk >= -10 && Math.abs(dp) <= 10 && /afvigelserne/.test(plan.result.message))) {
    ud.push(`${label}: kcal ${dk.toFixed(1)} %, protein ${dp.toFixed(1)} %`)
  }
  for (const m of plan.meals) for (const f of fund4341(m)) ud.push(`${label}: ${f}`)
  return ud
}

const maaltid = (name, ...varer) => ({ name, items: varer.map(([n, grams]) => ({ food: { name: n }, grams })) })

test('4341: grænserne fanger Marcs to eksempler (30 g havregryn med 250 ml mælk, 250 g skyr med 200 g havregryn)', () => {
  assert.deepEqual(fund4341(maaltid('Morgenmad', ['Havregryn', 30], ['Mælk minimælk', 250])),
    ['Morgenmad Havregryn 30 g uden for 40 til 120', 'Morgenmad Mælk minimælk 250 af 280 g'])
  assert.deepEqual(fund4341(maaltid('Morgenmad', ['Skyr naturel', 250], ['Havregryn', 200])),
    ['Morgenmad Havregryn 200 g uden for 40 til 120'])
  // Almindelige måltider er grønne: grød 80 g med 240 ml mælk, skyr 250 g med 60 g gryn, frugt og nødder alene.
  assert.deepEqual(fund4341(maaltid('Morgenmad', ['Havregryn', 80], ['Mælk minimælk', 240], ['Banan', 100])), [])
  assert.deepEqual(fund4341(maaltid('Morgenmad', ['Skyr naturel', 250], ['Havregryn', 60])), [])
  assert.deepEqual(fund4341(maaltid('Mellemmåltid', ['Æble', 150], ['Mandler', 20])), [])
  assert.deepEqual(fund4341(maaltid('Mellemmåltid', ['Hytteost', 135], ['Banan', 210])), ['Mellemmåltid Banan 210 af 345 g'])
})

test('4341: 27 genererede dage (1.800, 2.800 og 3.800 kcal, 7 dage hver plus 2 KONTROL-dage) holder portionsgrænserne og rammer kcal og protein', () => {
  const fund = []
  for (const kcal of PROFILER) for (const dag of uge(kcal)) fund.push(...dagFund(dag, kcal))
  assert.deepEqual(fund, [])
})
