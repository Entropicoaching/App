// Ordre 3957: coachen ser kostloggen pr. maaltid mod planen. Kun opdigtede raekker, ingen database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { kostlogModel, kostlogView } from './KostlogModPlan.mjs'

const D = '2026-12-14'
const days = [
  { date: '2026-12-13', label: 'søn. 13. dec.', meals: [
    { name: 'Morgenmad', kcal: 500, recipeName: 'Havregrød med skyr' },
    { name: 'Frokost', kcal: 700, recipeName: null },
    { name: 'Aftensmad', kcal: 800, recipeName: null }] },
  { date: D, label: 'man. 14. dec.', meals: [{ name: 'Morgenmad', kcal: 500, recipeName: null }] },
  { date: '2026-12-15', label: 'tirs. 15. dec.', meals: [{ name: 'Morgenmad', kcal: 500, recipeName: null }] }]
const logs = [
  { id: 'a', date: '2026-12-13', meal: 'Havregrød med skyr', kcal: 505 },
  { id: 'b', date: '2026-12-13', meal: 'frokost', kcal: 400 },
  { id: 'c', date: '2026-12-13', meal: 'Kage', kcal: 300 },
  { id: 'd', date: '2026-12-13', meal: '[appData2-day-v1]kvittering', kcal: 0 },
  { id: 'e', date: D, meal: 'Morgenmad', kcal: 510 }]

test('status pr. maaltid: opskrift, andet, ikke logget, planlagt', () => {
  const model = kostlogModel({ days, mealLogs: logs, today: D })
  const [dag1, dag2] = model.days
  assert.deepEqual(dag1.meals.map(m => m.status), ['opskrift', 'andet', 'ikke-logget'])
  assert.deepEqual(dag1.andre, [{ navn: 'Kage', kcal: 300 }])
  assert.equal(dag2.meals[0].status, 'planlagt')
  assert.equal(model.days.length, 2, 'fremtidige dage vises ikke')
})

test('visningen siger hvad der er logget', () => {
  const html = renderToStaticMarkup(kostlogView(kostlogModel({ days, mealLogs: logs, today: D })))
  assert.match(html, /Kostlog mod planen/)
  assert.match(html, /Morgenmad \(plan 500 kcal\): Spist som opskriften/)
  assert.match(html, /Frokost \(plan 700 kcal\): Andet, loggede 400 kcal/)
  assert.match(html, /Aftensmad \(plan 800 kcal\): Ikke logget/)
  assert.match(html, /Andet logget: Kage 300 kcal/)
  assert.doesNotMatch(html, /kvittering/)
})

test('uden loglaesning eller dage vises intet', () => {
  assert.equal(kostlogModel({ days, mealLogs: undefined, today: D }), null)
  assert.equal(kostlogView(null), null)
  assert.equal(kostlogModel({ days, mealLogs: [], today: '2026-12-30' }), null)
})

test('en lograekke daekker kun ét maaltid', () => {
  const dobbelt = [{ name: 'Snack', kcal: 200 }, { name: 'Snack', kcal: 200 }]
  const model = kostlogModel({ days: [{ date: D, label: 'x', meals: dobbelt }], mealLogs: [{ id: 'z', date: D, meal: 'Snack', kcal: 200 }], today: D })
  assert.deepEqual(model.days[0].meals.map(m => m.status), ['planlagt', 'ikke-logget'])
})
