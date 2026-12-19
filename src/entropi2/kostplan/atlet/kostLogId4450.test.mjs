// Ordre 4450 (Marc 18. dec.: kontrol til coachen og variation på dagen). Loggede tal findes på det rigtige måltid, og skønnede
// carb og fat står som anslået. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loggetRaekkeFor } from '../friPulje.mjs'
import { erAnslaaet, dagHarAnslaaet } from '../../nutrition/anslaaet.mjs'
import { mealNutritionText } from '../../nutrition/view.mjs'
import { logPost } from './variation4425.mjs'

const row = (id, meal, kcal, created_at, extra = {}) => ({ id, meal, kcal, protein: 20, carb: 40, fat: 10, created_at, date: '2026-12-19', ...extra })
const plan = (...navne) => navne.map((name, i) => ({ id: 'm' + i, name }))

test('4450: to rækker med samme navn samme dag: hvert åbent måltid får sin egen række efter tidspunkt', () => {
  const logs = [row('a', 'Mellemmåltid', 100, '2026-12-19T09:00:00Z'), row('b', 'Mellemmåltid', 300, '2026-12-19T15:00:00Z')]
  const meals = plan('Mellemmåltid', 'Mellemmåltid')
  assert.equal(loggetRaekkeFor(logs, meals[0], meals).id, 'a')
  assert.equal(loggetRaekkeFor(logs, meals[1], meals).id, 'b')
})

test('4450: et spist planmåltids egen række tages ikke for et åbent måltid med samme navn', () => {
  const logs = [row('a', 'Frokost', 500, '2026-12-19T08:00:00Z'), row('b', 'Frokost', 700, '2026-12-19T12:00:00Z')]
  const meals = [{ id: 'm0', name: 'Frokost', eaten: true }, { id: 'm1', name: 'Frokost' }]
  assert.equal(loggetRaekkeFor(logs, meals[1], meals).id, 'b')
})

test('4450: ingen række giver null, og dagskvittering og fri mad tælles ikke', () => {
  const meals = plan('Frokost')
  assert.equal(loggetRaekkeFor([row('a', 'Aftensmad', 500, '2026-12-19T08:00:00Z')], meals[0], meals), null)
  assert.equal(loggetRaekkeFor([], meals[0], meals), null)
})

test('4450: spist ude skønnes og kendes som anslået; kendte tal gør ikke', () => {
  const ude = logPost({ status: 'ude', fast: { kcal: 509, protein: 25 } }, 'Frokost')
  assert.equal(erAnslaaet(ude), true)
  const byttet = logPost({ status: 'aaben', afvigelse: 'Byttet', foods: [{ name: 'Laks', grams: 200, kcal100: 200, protein100: 20, carb100: 1, fat100: 13 }] }, 'Aftensmad')
  assert.equal(erAnslaaet(byttet), false)
  assert.equal(erAnslaaet({ kcal: 500, protein: 30, carb: 70, fat: 20 }), false)
  assert.equal(erAnslaaet({ kcal: null, protein: 30, carb: 70, fat: 20 }), false)
})

test('4450: måltidets tekst skriver ca. og anslået ved skønnet, og intet ved kendte tal', () => {
  const ude = { ...logPost({ status: 'ude', fast: { kcal: 509, protein: 25 } }, 'Frokost') }
  const t = mealNutritionText(ude)
  assert.match(t, /ca\. \d+ g kulhydrat/); assert.match(t, /ca\. \d+ g fedt/); assert.match(t, /anslået/)
  const kendt = mealNutritionText({ meal: 'Aftensmad', kcal: 570, protein: 49, carb: 29, fat: 29 })
  assert.doesNotMatch(kendt, /ca\.|anslået/)
})

test('4450: dagen kender, om et af dens måltider er anslået', () => {
  const ude = { ...logPost({ status: 'ude', fast: { kcal: 509, protein: 25 } }, 'Frokost'), date: '2026-12-19' }
  assert.equal(dagHarAnslaaet([ude], '2026-12-19'), true)
  assert.equal(dagHarAnslaaet([ude], '2026-12-18'), false)
})
