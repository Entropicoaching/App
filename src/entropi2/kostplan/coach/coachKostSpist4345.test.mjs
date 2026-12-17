// Ordre 4345 (Marc 15. dec. 21:10: hver oplysning ét sted): coachens Kostlog mod planen viser dagens spist af mål
// med samme sum og afrunding som atletens Ugen. Kun opdigtede rækker, ingen database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { kostlogModel, kostlogView } from './KostlogModPlan.mjs'
import { loggetPrDag } from '../atlet/ugeOverblikModel.mjs'
import { DagSum } from '../atlet/UgeDage.mjs'
import * as React from 'react'

const MAAL = { kcal: 990, protein: 72 }
const plan = [{ name: 'Morgenmad', kcal: 478 }, { name: 'Frokost', kcal: 434 }, { name: 'Mellemmåltid', kcal: 78 }]
const days = ['2026-12-14', '2026-12-15', '2026-12-16'].map((date, i) => ({ date, label: `dag ${i}`, meals: plan, maal: MAAL }))
const logs = [
  { id: 'a', date: '2026-12-14', meal: 'Morgenmad', kcal: 478.4, protein: 36.2 },
  { id: 'b', date: '2026-12-14', meal: 'Frokost', kcal: 434.1, protein: 30.6 },
  { id: 'c', date: '2026-12-14', meal: 'Mellemmåltid', kcal: 77.9, protein: 4.4 },
  { id: 'd', date: '2026-12-15', meal: 'Morgenmad', kcal: 478.4, protein: 36.2 },
  // Rettet dag: Morgenmad med halve gram.
  { id: 'e', date: '2026-12-16', meal: 'Morgenmad', kcal: 306.2, protein: 34.4 },
  { id: 'f', date: '2026-12-16', meal: 'Frokost', kcal: 434.1, protein: 30.6 }]
const TODAY = '2026-12-17'

test('coachen har samme spist pr. dag som atletens Ugen (én sum)', () => {
  const model = kostlogModel({ days, mealLogs: logs, today: TODAY })
  const atlet = loggetPrDag(logs, TODAY)
  for (const d of model.days) {
    assert.deepEqual(d.spist, atlet.get(d.date), d.date)
    assert.deepEqual(d.maal, MAAL)
  }
})

test('coachens linje viser samme tal som atletens DagSum', () => {
  const html = renderToStaticMarkup(kostlogView(kostlogModel({ days, mealLogs: logs, today: TODAY })))
  assert.match(html, /Spist 990 af 990 kcal · 71 af 72 g protein/)
  assert.match(html, /Spist 478 af 990 kcal · 36 af 72 g protein/)
  assert.match(html, /Spist 740 af 990 kcal · 65 af 72 g protein/)
  const atlet = loggetPrDag(logs, TODAY)
  const ugen = renderToStaticMarkup(React.createElement(DagSum, { sum: { spist: atlet.get('2026-12-16'), plan: {}, maal: MAAL } }))
  assert.match(ugen, />740<.*\/ 990 kcal.*>65<.*\/ 72 g protein/)
})

test('dag uden log har ingen spist-linje', () => {
  const html = renderToStaticMarkup(kostlogView(kostlogModel({ days, mealLogs: logs.filter(r => r.date !== '2026-12-15'), today: TODAY })))
  assert.equal((html.match(/data-kostlog-spist/g) ?? []).length, 2)
})
