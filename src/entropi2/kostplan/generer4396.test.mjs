import test from 'node:test'
import assert from 'node:assert/strict'
import { generateCoachGrams } from './coach/gramPlan.mjs'
import { catalogFoods } from './coach/model.mjs'
import { forslagSkabelon } from './coach/PortalPlan.mjs'
import { FOODS } from './foedevarer/index.mjs'
import * as regler from './maaltidsRegler.mjs'
import { lavUge } from '../../../scripts/kostplan/lav-uge.mjs'

// Ordre 4396 (Marc 17. dec.: "ja til flere måltider ved store kcal-mål"; 4319 og 4348: 3.300 til 3.800 kcal på 4
// måltider lå op til 12 % under målet med 450 g-loftet). Generér vælger selv antal måltider efter kcal-målet: 4 under
// 2.800, 5 til 3.400 og 6 over. Syntetiske mål (45 % kulhydrat, resten fedt), ingen rigtige data.
const foods = catalogFoods(FOODS)
const byId = new Map(FOODS.map(food => [food.id, food]))
const maal = (kcal, pp) => {
  const protein = Math.round(kcal * pp / 4), carb = Math.round(kcal * 0.45 / 4)
  return { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9) }
}
const tomme = [[{ foodId: '' }], [{ foodId: '' }], [{ foodId: '' }]]

test('4396: anbefalet antal måltider efter kcal (4 under 2.800, 5 til 3.400, 6 over)', () => {
  assert.equal(typeof regler.anbefaletAntal, 'function')
  assert.deepEqual([1800, 2400, 2799, 2800, 3300, 3400, 3401, 3800, 4500].map(regler.anbefaletAntal), [4, 4, 4, 5, 5, 5, 6, 6, 6])
  // Coachens valg vinder; et lavere valg end anbefalet giver linjen med anbefalingen.
  assert.deepEqual(regler.antalTilGenerer('', 3600), { antal: '6', hold: true, anbefal: null, aften: true })
  assert.deepEqual(regler.antalTilGenerer('4', 3600), { antal: '4', hold: true, anbefal: 6 })
  assert.deepEqual(regler.antalTilGenerer('6', 3600), { antal: '6', hold: true, anbefal: null })
  // 4417 (Marc 18. dec.: "for mange måltider mellem 7-16"): også under 2.800 kcal vælger Generér uden valg det anbefalede
  // antal (4), så mellemmåltidet ligger efter kl. 16. Uden kendt kcal-mål er det som før.
  assert.deepEqual(regler.antalTilGenerer('', 2400), { antal: '4', hold: true, anbefal: null, aften: true })
  assert.deepEqual(regler.antalTilGenerer('', undefined), { antal: '', hold: false, anbefal: null })
  assert.deepEqual(regler.antalTilGenerer('3', 2400), { antal: '3', hold: true, anbefal: 4 })
  assert.equal(regler.anbefalTekst(6, 3600), '6 måltider anbefales ved 3.600 kcal')
})

test('4396: coachens Generér uden valg rammer kcal og protein inden for 5 % ved 2.400, 3.300, 3.600 og 3.800 kcal', () => {
  const brud = [], loft = []
  for (const kcal of [2400, 3300, 3600, 3800]) for (const pp of [0.25, 0.27, 0.30, 0.35]) {
    const t = maal(kcal, pp), valg = regler.antalTilGenerer('', kcal)
    const plan = generateCoachGrams(forslagSkabelon(tomme, valg.antal, true), t, foods, { holdAntal: valg.hold })
    const all = plan.meals.flatMap(m => m.items), sum = key => all.reduce((s, it) => s + it.food.per100g[key] * it.grams / 100, 0)
    const dk = (sum('kcal') - t.kcal) / t.kcal * 100, dp = (sum('protein') - t.protein) / t.protein * 100
    const navn = `${kcal} kcal, ${Math.round(pp * 100)} % protein, ${plan.meals.length} måltider`
    if (kcal >= 2800) assert.equal(plan.meals.length, regler.anbefaletAntal(kcal), navn)
    if (Math.abs(dk) > 5 || Math.abs(dp) > 5) brud.push(`${navn}: kcal ${dk.toFixed(1)} %, protein ${dp.toFixed(1)} %`)
    for (const m of plan.meals) {
      const g = m.items.reduce((s, it) => s + it.grams, 0)
      if (g > regler.maaltidsLoft(m.name, kcal, plan.meals.length)) loft.push(`${navn} ${m.name} ${g} g`)
    }
  }
  assert.deepEqual(brud, [])
  assert.deepEqual(loft, [])
})

// lav-uge: en dagtype med 4 måltider får selv mellemmåltider op til det anbefalede antal (varer fra dagens eget
// mellemmåltid), og hver dag rammer kcal og protein inden for 5 %.
const morgen = { name: 'Morgenmad', items: ['Havregryn', 'Mælk minimælk', 'Æble', 'Valnødder'] }
const frokost = { name: 'Frokost', items: ['Rugbrød', 'Kyllingebryst', 'Æg helt', 'Agurk', 'Tomat'] }
const mellem = { name: 'Mellemmåltid', items: ['Skyr naturel', 'Müsli uden sukker', 'Banan'] }
const aften1 = { name: 'Aftensmad', items: ['Ris kogt', 'Laks fersk', 'Broccoli', 'Olivenolie'] }
const aften2 = { name: 'Aftensmad', items: ['Kartofler kogte', 'Hakket oksekød 8%', 'Peberfrugt rød', 'Rapsolie'] }
const ind = (kcal, protein) => {
  const fat = Math.round(0.3 * kcal / 9 / 5) * 5
  return { athleteId: '43960000-0000-4000-8000-00000000a001', goal: 'vedligehold', intensity: 0.5, rationale: 'Syntetisk kostklient.',
    basisAsOf: '2026-12-17', targets: { kcal, protein, as_of: '2026-12-17' }, fat, carb: Math.round((kcal - 4 * protein - 9 * fat) / 4 / 5) * 5,
    start: '2026-12-21', dagtyper: [[morgen, frokost, mellem, aften1], [morgen, frokost, mellem, aften2]] }
}

test('4396: lav-uge vælger selv antal måltider og rammer 2.400, 3.300 og 3.800 kcal hver dag', () => {
  const brud = []
  for (const [kcal, protein] of [[2400, 160], [3300, 200], [3600, 210], [3800, 220]]) {
    let ugeplan, tekst
    try { ({ ugeplan, tekst } = lavUge(ind(kcal, protein))) } catch (e) { brud.push(`${kcal}: ${e.message.slice(0, 160)}`); continue }
    const antal = regler.anbefaletAntal(kcal)
    if (antal > 4) assert.match(tekst, new RegExp(`${antal} måltider anbefales ved`), `${kcal}`)
    for (const day of ugeplan.days) {
      assert.equal(day.meals.length, Math.max(4, antal), `${kcal} ${day.date}`)
      assert.equal(new Set(day.meals.map(m => m.name)).size, day.meals.length, `${kcal} ${day.date} navne`)
      let k = 0, p = 0
      for (const meal of day.meals) for (const x of meal.portions) {
        k += x.grams * byId.get(x.foodId).nutrientsPer100g.energyKcal / 100
        p += x.grams * byId.get(x.foodId).nutrientsPer100g.proteinG / 100
      }
      if (Math.abs(k - kcal) > 0.05 * kcal || Math.abs(p - protein) > 0.05 * protein) brud.push(`${kcal} ${day.date}: ${Math.round(k)} kcal, ${Math.round(p)} g protein`)
    }
  }
  assert.deepEqual(brud, [])
})
