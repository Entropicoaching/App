import test from 'node:test'
import assert from 'node:assert/strict'
import { statusLinje, manglerLinje, koeTael } from './kostIDagModel.mjs'
import { nyMaengde } from './retMaengdeModel.mjs'
import { scaledMeal } from './dayModel.mjs'

// 3818: forældet sum, kø-sum og én afrundingsregel (3747 fund 4 og 6, 3705 F4 og F5, 3185 fund 16 og 17).
const snap = (kcal, protein, ekstra = {}) => ({ loaded: true, date: '2026-12-10', logs: [], totals: { kcal, protein },
  targets: { kcal: 2000, protein: 176.4 }, ...ekstra })

test('3818 fejlet genhentning: sidste gode sum får "kan være forældet", en frisk sum gør ikke', () => {
  assert.doesNotMatch(statusLinje(snap(500, 40)), /forældet/)
  assert.match(statusLinje(snap(500, 40, { foraeldet: true })), /kan være forældet/)
})

test('3818 kø: rækker for i dag tæller med, en række kostloggen har tælles ikke to gange', () => {
  const rows = [{ id: 'aaaaaaaa-1', date: '2026-12-10', meal: 'A', kcal: 300, protein: 20 },
    { id: 'aaaaaaaa-2', date: '2026-12-09', meal: 'B', kcal: 999, protein: 99 },
    { id: 'aaaaaaaa-3', date: '2026-12-10', meal: 'C', kcal: 100, protein: 10 }]
  const s = snap(500, 40, { logs: [{ id: 'aaaaaaaa-3' }] })
  const koe = koeTael(s, rows)
  assert.equal(koe.length, 1)
  assert.match(statusLinje(s, [], koe), /^I dag 800 af 2\.000 kcal · 60 af 176 g protein \(på telefonen\)$/)
  assert.match(manglerLinje(s, [], koe), /^1\.200 kcal og 116 g protein mangler\.$/)
})

test('3818/4001 afrunding: 176 af 176,4 g er "nået" som i statuslinjen, og 3 x 10,4 g giver ikke "1 g mangler"', () => {
  // 4001: statuslinjen viser "176 af 176 g"; så må kortet ikke sige "1 g mangler" lige under.
  assert.match(manglerLinje(snap(2000, 176)), /nået/)
  assert.match(manglerLinje(snap(2000, 175.4)), /^1 g protein mangler\.$/)
  assert.match(manglerLinje(snap(2000, 176.4)), /nået/)
  assert.match(manglerLinje(snap(1990, 3 * 10.4, { targets: { kcal: 2000, protein: 31.2 } })), /^10 kcal mangler\.$/)
})

test('3818 ret mængde: teksten og makroerne bruger samme gram (60,6 g står som 60,6 g)', () => {
  const food = { name: 'Ris', kcal100: 100, protein100: 10, carb100: 0, fat100: 0 }
  const r = nyMaengde({ foods: [food] }, { name: 'Ris', grams: 50, row: { kcal: 50, protein: 5, carb: 0, fat: 0 } }, '60,6')
  assert.equal(r.meal, 'Ris · 60,6 g')
  assert.equal(r.kcal, 61)
  assert.equal(nyMaengde({ foods: [food] }, { name: 'Ris', grams: 50, row: { kcal: 50, protein: 5, carb: 0, fat: 0 } }, '61').meal, 'Ris · 61 g')
})

test('3818 skaleret måltid: varerne giver præcis den valgte mængde', () => {
  const foods = ['a', 'b', 'c'].map(id => ({ id, name: id, grams: 10, kcal100: 100, protein100: 10, carb100: 10, fat100: 1 }))
  const r = scaledMeal(foods, '100')
  assert.equal(Math.round(r.foods.reduce((n, f) => n + f.grams, 0) * 10) / 10, 100)
  assert.equal(r.grams, 100)
})
