import test from 'node:test'
import assert from 'node:assert/strict'
import { generateCoachGrams } from './coach/gramPlan.mjs'
import { catalogFoods } from './coach/model.mjs'
import { FOODS } from './foedevarer/index.mjs'
import { frugtAndel, FRUGT_ANDEL_MAX } from './maaltidsRegler.mjs'
import { dagFund } from './kostPortioner4341.test.mjs'

// Ordre 4350 (Marc 15. dec.: realistiske portioner; KONTROL 4341: 53 planer med en sidevare over 60 % af måltidet,
// oftest frugt i et mellemmåltid med lille hovedret, fx banan 210 af 260 g og æble 115 af 165 g). Frugt fylder højst
// 60 % af måltidets gram, når måltidet har en hovedret; resten dækkes af hovedretten (skyr, yoghurt, kvark, hytteost,
// æg) inden for grænsetabellen. Frugt alene eller med nødder er stadig et mellemmåltid (ingen hovedret).
const foods = catalogFoods(FOODS)
const id = name => 'local:' + encodeURIComponent(name)
const NAVNE = { 3: ['Morgenmad', 'Frokost', 'Aftensmad'], 5: ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2'] }
const maal = (kcal, pp) => {
  const protein = Math.round(kcal * pp / 4), carb = Math.round(kcal * 0.45 / 4)
  return { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9) }
}
// De to eksempler fra KONTROL 4341 (syntetiske mål, ingen rigtige data): Generér uden valgt antal.
const EKSEMPLER = [
  { navn: 'banan 210 af 260 g', kcal: 2200, pp: 0.30, mc: 3, valg: ['Skyr naturel', 'Havregryn', 'Banan'], plads: 1 },
  { navn: 'æble 115 af 165 g', kcal: 1800, pp: 0.25, mc: 5, valg: ['Skyr naturel', 'Havregryn'], plads: 0 },
]
const plan = ({ kcal, pp, mc, valg, plads }) => {
  const sel = NAVNE[mc].map((name, i) => ({ id: `m${i}`, name,
    items: i === plads ? valg.map(n => ({ foodId: id(n), minGrams: 5, maxGrams: 1000 })) : [] }))
  return generateCoachGrams(sel, maal(kcal, pp), foods, { holdAntal: false })
}
const varer = (...v) => v.map(([name, grams]) => ({ name, grams }))

test('4350: reglen fanger frugt over 60 % med hovedret og lader frugt alene eller med nødder være', () => {
  assert.equal(FRUGT_ANDEL_MAX, 0.6)
  assert.deepEqual(frugtAndel(varer(['Æg helt', 50], ['Banan', 210])), { frugt: 1, rest: 50, hoej: 75 })
  assert.deepEqual(frugtAndel(varer(['Hytteost', 50], ['Æble', 115])), { frugt: 1, rest: 50, hoej: 75 })
  assert.equal(frugtAndel(varer(['Skyr naturel', 150], ['Havregryn', 50], ['Banan', 80])), null)
  assert.equal(frugtAndel(varer(['Æble', 180], ['Mandler', 25])), null)
  assert.equal(frugtAndel(varer(['Banan', 120])), null)
})

for (const e of EKSEMPLER) test(`4350: Generér giver ikke længere ${e.navn}; frugten højst 60 % og dagen rammer målet`, () => {
  const p = plan(e)
  for (const m of p.meals) {
    const total = m.items.reduce((s, it) => s + it.grams, 0)
    assert.equal(frugtAndel(m.items.map(it => ({ name: it.food.name, grams: it.grams }))), null,
      `${m.name}: ${m.items.map(it => `${it.food.name} ${it.grams}`).join(', ')} (${total} g)`)
  }
  assert.deepEqual(dagFund({ dag: e.navn, maal: maal(e.kcal, e.pp), mc: e.mc, hold: false, plan: p }, e.kcal), [])
})
