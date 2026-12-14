// 4163: kendte opskrifter giver Fridas tal (±2 %), og ukendt er undtagelsen med fødevarens navn.
// Forventede tal er regnet i hånden fra Frida 5.5-rækkerne (FoodID i kommentaren) og planens makroer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { RECIPES } from '../opskrifter/recipes.mjs'
import { LOCAL_FOODS } from '../../../athlete/lokaleFoedevarer.js'
import { FRIDA_KOBLING } from '../../../../scripts/kostplan/fridaKobling.mjs'
import { FRIDA_NAERING } from './naeringsdata.data.mjs'
import { LOKAL_TIL_FRIDA, MANGLER_I_FRIDA } from './naeringsdataKobling.mjs'
import { fridaRaekke, maaltidsTabel, mikroSum, STOFFER, KILDE_NNR } from './naeringsopslag.mjs'

const lokal = new Map(LOCAL_FOODS.map(f => [f.name, f]))
const navnAf = ing => decodeURIComponent(ing.foodId.replace(/^local:/, ''))
// Som en godkendt plan med lokale navne: kun navn, gram og planens makroer, intet snapshot.
const maaltid = id => {
  const r = RECIPES.find(x => x.id === id)
  return { id, name: r.name, foods: r.ingredients.map((ing, i) => {
    const f = lokal.get(navnAf(ing))
    return { id: `${id}:${i}`, name: f.name, grams: ing.grams,
      kcal100: f.kcal100, protein100: f.protein100, carb100: f.carb100, fat100: f.fat100 }
  }) }
}
const naer = (actual, expected) => assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * 0.02,
  `${actual} skulle være ${expected} ±2 %`)
const stof = (liste, key) => liste.find(s => s.key === key)

test('Skyr med havre og bær: tabel pr. ingrediens og i alt', () => {
  const t = maaltidsTabel(maaltid('skyr-havre-baer'))
  assert.deepEqual(t.raekker.map(r => [r.navn, r.gram]), [['Skyr naturel', 250], ['Havregryn', 60], ['Blåbær', 100]])
  naer(t.total.energyKcal, 436.5) // planens kcal: 250*0,63 + 60*3,70 + 100*0,57
  naer(t.total.proteinG, 36.3)
  naer(t.total.fibreG, 8.86) // Frida 1693, 480, 1848
  naer(t.raekker[1].fibreG, 6.2)
  assert.equal(t.total.gram, 410)
  assert.deepEqual(t.mangler, [])
  assert.deepEqual(t.raekker.map(r => r.kilde.foodId), [1693, 480, 1848])
})

test('Æg på rugbrød: dagens vitaminer med procent af NNR 2023 og lav markering', () => {
  const m = mikroSum(maaltid('aeg-rugbroed').foods, { koen: 'm' })
  assert.equal(m.length, 12)
  naer(stof(m, 'vitaminDUg').value, 2.64) // Frida 1662: 2,201 µg pr. 100 g * 120 g
  naer(stof(m, 'folateUg').value, 156.1)
  naer(stof(m, 'vitaminAUg').value, 403.5)
  naer(stof(m, 'iodineUg').value, 55.15)
  naer(stof(m, 'seleniumUg').value, 24.78)
  naer(stof(m, 'vitaminCMg').value, 17.81)
  assert.equal(stof(m, 'vitaminDUg').procent, 26)
  assert.equal(stof(m, 'vitaminDUg').lav, true)
  assert.equal(stof(m, 'vitaminAUg').ref, 800)
  assert.equal(mikroSum(maaltid('aeg-rugbroed').foods, { koen: 'f' }).find(s => s.key === 'vitaminAUg').ref, 700)
  assert.ok(m.every(s => s.mangler.length === 0))
  assert.match(KILDE_NNR, /nord2023-003/)
})

test('ugesnit deler med antal dage', () => {
  const foods = maaltid('skyr-havre-baer').foods
  const dag = mikroSum(foods), uge = mikroSum(Array(7).fill(foods).flat(), { dage: 7 })
  for (const s of dag) naer(stof(uge, s.key).value, s.value)
})

test('en ukendt fødevare gør ikke dagen ukendt; den nævnes ved navn', () => {
  // 4206: Hummus har nu en nærmeste række (kogte kikærter); Quinoa kogt er stadig uden.
  const m = mikroSum(maaltid('linse-quinoa').foods)
  const jern = stof(m, 'ironMg')
  assert.ok(jern.value > 0)
  assert.deepEqual(jern.mangler, ['Quinoa kogt'])
  assert.deepEqual(maaltidsTabel(maaltid('linse-quinoa')).mangler, ['Quinoa kogt'])
  assert.deepEqual(maaltidsTabel(maaltid('hummus-aeg')).mangler, [])
})

test('alle opskrifternes fødevarer er koblet, undtagen dem Frida ikke har', () => {
  const navne = new Set(RECIPES.flatMap(r => r.ingredients.map(navnAf)))
  const ukoblet = [...navne].filter(n => !fridaRaekke({ name: n })).sort()
  // 4206: Hummus og Tortilla wrap har nu nærmeste række; i coachens liste mangler kun Quinoa kogt.
  assert.deepEqual(ukoblet, ['Quinoa kogt'])
  for (const n of ukoblet) assert.ok(MANGLER_I_FRIDA.includes(n), n)
  for (const [navn, id] of Object.entries(FRIDA_KOBLING)) assert.equal(`frida55:${LOKAL_TIL_FRIDA[navn].foodId}`, id, navn)
})

test('planens Frida-snapshot og Fridas præcise navn finder samme række', () => {
  assert.equal(fridaRaekke({ name: 'Skyr, 0.2 % fedt' }).foodId, 1693)
  const snap = { id: 'frida55:480', name: 'Planens navn', basisGrams: 100, nutrientsPer100g: { ironMg: 99 } }
  assert.equal(fridaRaekke({ name: 'Planens navn', nutrition: snap }).foodId, 480)
  // Et snapshot fra en anden linje (andet navn) bruges ikke.
  assert.equal(fridaRaekke({ name: 'Andet navn', nutrition: snap }), null)
  assert.equal(fridaRaekke({ name: 'Ukendt vare' }), null)
  assert.equal(fridaRaekke({ name: 'Græsk yoghurt 0%' }).slags, 'naermeste')
})

test('datafilen har alle stoffer pr. 100 g og ingen negative tal', () => {
  const keys = ['energyKcal', 'proteinG', 'carbohydrateG', 'fatG', 'fibreG', 'saltG', ...STOFFER.map(s => s.key)]
  for (const row of Object.values(FRIDA_NAERING)) for (const key of keys) {
    const v = row.values[key]
    assert.ok(v === null || (Number.isFinite(v) && v >= 0), `${row.name} ${key}`)
  }
})
