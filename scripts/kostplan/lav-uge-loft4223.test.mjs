// Ordre 4223 (Marc 15. dec.: "urealtiske måltider"): måltidsloftet følger kcal og måltidstype, hovedmåltidet får
// en rigtig portion protein og kulhydrat, og varerne fordeles efter rolle, ikke 75 g hver. Kun varenavne, syntetisk klient.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FOODS } from '../../src/entropi2/kostplan/foedevarer/index.mjs'
import { lavUge, maaltidsLoft } from './lav-uge.mjs'

const byId = new Map(FOODS.map(food => [food.id, food]))
const navn = id => decodeURIComponent(id.replace(/^local:/, ''))
const PROTEIN = new Set(['Hakket oksekød 8%', 'Svinekød mørbrad', 'Kyllingebryst', 'Laks fersk', 'Torsk'])
const KULHYDRAT = new Set(['Ris kogt', 'Kartofler kogte', 'Pasta kogt', 'Couscous kogt'])
const erSnack = name => /snack|mellem/i.test(name)

// Eksempelugen: tirsdag som i ordren; de andre dage er de retter, der blev for små (karry, tacos, laks).
const morgen = { name: 'Morgenmad', items: ['Havregryn', 'Mælk minimælk', 'Æble', 'Valnødder'] }
const mellem = { name: 'Mellemmåltid', items: ['Skyr naturel', 'Müsli uden sukker', 'Banan'] }
const tirsdag = [morgen, { name: 'Frokost', items: ['Rugbrød', 'Tun i vand', 'Græsk yoghurt 2%', 'Agurk'] }, mellem,
  { name: 'Aftensmad', items: ['Hakket oksekød 8%', 'Bønner kidney', 'Tomatpuré', 'Løg', 'Peberfrugt rød', 'Ris kogt'] },
  { name: 'Aftensnack', items: ['Hytteost', 'Knækbrød'] }]
const onsdag = [morgen, { name: 'Frokost', items: ['Rugbrød', 'Kyllingebryst', 'Æg helt', 'Agurk', 'Tomat', 'Hytteost'] }, mellem,
  { name: 'Aftensmad', items: ['Svinekød mørbrad', 'Kokosmælk', 'Løg', 'Peberfrugt rød', 'Ris kogt'] },
  { name: 'Aftensnack', items: ['Kvark naturel', 'Müsli uden sukker'] }]
const torsdag = [morgen, { name: 'Frokost', items: ['Rugbrød', 'Tun i vand', 'Græsk yoghurt 2%', 'Agurk'] }, mellem,
  { name: 'Aftensmad', items: ['Kyllingebryst', 'Tortilla wrap', 'Salsa', 'Peberfrugt rød', 'Salat iceberg', 'Bønner kidney', 'Ost 30+'] },
  { name: 'Aftensnack', items: ['Hytteost', 'Knækbrød'] }]
const fredag = [morgen, { name: 'Frokost', items: ['Rugbrød', 'Kyllingebryst', 'Æg helt', 'Agurk', 'Tomat', 'Hytteost'] }, mellem,
  { name: 'Aftensmad', items: ['Laks fersk', 'Kartofler kogte', 'Broccoli', 'Olivenolie'] },
  { name: 'Aftensnack', items: ['Kvark naturel', 'Müsli uden sukker'] }]

const makro = (kcal, protein) => { const fat = Math.round(0.3 * kcal / 9 / 5) * 5; return { fat, carb: Math.round((kcal - 4 * protein - 9 * fat) / 4 / 5) * 5 } }
const ind = (kcal, protein, dagtyper) => ({ athleteId: '33333333-3333-4333-8333-333333333333', goal: 'vedligehold', intensity: 0.5,
  rationale: 'Syntetisk kostklient.', basisAsOf: '2026-12-15', targets: { kcal, protein, as_of: '2026-12-15' },
  ...makro(kcal, protein), start: '2026-12-15', dagtyper })
const gram = meal => meal.portions.reduce((s, p) => s + p.grams, 0)

test('4223: eksempelugen til 3081 kcal og 205 g protein bygges uden stop med rigtige aftensmåltider', () => {
  const { ugeplan } = lavUge(ind(3081, 205, [tirsdag, onsdag, torsdag, fredag]))
  assert.equal(ugeplan.days.length, 7)
  for (const day of ugeplan.days) {
    let kcal = 0, protein = 0
    for (const meal of day.meals) {
      for (const p of meal.portions) {
        kcal += p.grams * byId.get(p.foodId).nutrientsPer100g.energyKcal / 100
        protein += p.grams * byId.get(p.foodId).nutrientsPer100g.proteinG / 100
      }
      if (erSnack(meal.name)) assert.ok(gram(meal) <= 450, `${day.date} ${meal.name} ${gram(meal)} g`)
      assert.ok(gram(meal) <= maaltidsLoft(meal.name, 3081), `${day.date} ${meal.name} over loftet`)
      // Ingen ens fordeling: et måltid med fire eller flere varer har ikke samme gram på dem alle.
      if (meal.portions.length >= 4) assert.ok(new Set(meal.portions.map(p => p.grams)).size > 1, `${day.date} ${meal.name} ens gram`)
    }
    const aften = day.meals.find(m => m.name === 'Aftensmad')
    const kød = aften.portions.find(p => PROTEIN.has(navn(p.foodId)))
    assert.ok(kød && kød.grams >= 125, `${day.date} aftensmad: ${kød ? navn(kød.foodId) + ' ' + kød.grams : 'intet'} g protein-vare`)
    const kh = aften.portions.find(p => KULHYDRAT.has(navn(p.foodId)))
    if (kh) assert.ok(kh.grams >= 150, `${day.date} aftensmad: ${navn(kh.foodId)} ${kh.grams} g`)
    assert.ok(Math.abs(kcal - 3081) <= 154, `${day.date} ${Math.round(kcal)} kcal`)
    assert.ok(Math.abs(protein - 205) <= 10.25, `${day.date} ${Math.round(protein)} g protein`)
  }
})

test('4223: loftet følger kcal og måltidstype, og 1.800 kcal-dage bliver ikke større end i dag (450 g)', () => {
  for (const name of ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Aftensnack']) assert.ok(maaltidsLoft(name, 1800) <= 450, name)
  const a = maaltidsLoft('Aftensmad', 3000)
  assert.ok(a >= 600 && a <= 800, `aftensmad ved 3000 kcal ${a} g`)
  assert.ok(maaltidsLoft('Aftensmad', 3081) > maaltidsLoft('Aftensnack', 3081))
  assert.ok(maaltidsLoft('Frokost', 3081) > maaltidsLoft('Mellemmåltid', 3081))
  assert.equal(maaltidsLoft('Aftensnack', 4000), 450)
  const type1 = [{ name: 'Morgenmad', items: ['Havregryn', 'Skyr naturel', 'Banan', 'Blåbær'] }, { name: 'Frokost', items: ['Rugbrød', 'Kyllingebryst', 'Agurk', 'Tomat'] },
    { name: 'Mellemmåltid', items: ['Skyr naturel', 'Mandler', 'Æble'] }, { name: 'Aftensmad', items: ['Ris kogt', 'Laks fersk', 'Broccoli', 'Olivenolie'] },
    { name: 'Aftensnack', items: ['Hytteost', 'Knækbrød'] }]
  const { ugeplan } = lavUge(ind(1800, 130, [type1]))
  for (const day of ugeplan.days) for (const meal of day.meals) assert.ok(gram(meal) <= 450, `${day.date} ${meal.name} ${gram(meal)} g`)
})
