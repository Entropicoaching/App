import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 3621: insert landede, men svaret gik tabt (ingen netfejl, så ingen kø). Prøv igen må ikke give to rækker.
const meal = (navn, kcal, i) => ({ athlete_id: athleteId, date: '2026-11-04', meal: navn, kcal, protein: 30, carb: 50, fat: 15,
  id: `y${i}`, created_at: `2026-11-04T1${i}:00:00Z` })

test('3621: Prøv igen efter tabt svar på Alt fra i går logger hvert måltid én gang', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') })
  const options = { keepIds: true, lostInsert: true }
  const f = fixture(options); f.approve()
  f.rows.push(meal('Havregrød med skyr', 520, 1), meal('Rugbrød med æg', 610, 2))
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  const original = console.error
  console.error = () => {}
  t.after(async () => { try { await act(async () => { root.unmount(); await tick() }) } finally { console.error = original; dom.restore() } })
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client,
    foods: [], weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 8; i++) await tick() })
  const card = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  const knap = tekst => all(card(), 'button').find(n => n.textContent.startsWith(tekst))
  const press = async node => { assert.ok(node); await act(async () => { await propsOf(node).onClick(); for (let i = 0; i < 40; i++) await tick() }) }
  const iDag = () => f.rows.filter(row => row.date === date)

  await press(knap('Spis som i går'))
  assert.equal(iDag().length, 1, 'første insert landede, svaret gik tabt')
  assert.ok(knap('Prøv igen'), 'atleten får Prøv igen')
  options.lostInsert = false
  await press(knap('Prøv igen'))
  assert.equal(iDag().length, 2, 'to måltider fra i går, ikke tre rækker')
  assert.deepEqual(iDag().map(row => row.kcal).sort(), [520, 610])
})
