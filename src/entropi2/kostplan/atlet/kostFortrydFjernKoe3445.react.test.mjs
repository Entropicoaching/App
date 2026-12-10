import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import { readMealQueue, resetMealQueueForTests } from '../../nutrition/maaltidKoe.mjs'

// 3445: Fortryd efter Fjern uden net lagde måltidet i køen, men sagde "blev ikke sat tilbage.
// Log det igen". Loggede atleten det igen, kom måltidet to gange, når nettet var tilbage.
const KOE = /gemt på telefonen og sendes, når der er net/
const snack = { athlete_id: athleteId, date, meal: 'Syntetisk snack', kcal: 300, protein: 12, carb: 50, fat: 15, created_at: date + 'T10:00:00Z', id: 'i-dag-1' }

async function mount(t, net) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') })
  const f = fixture({ keepIds: true, beforeLog: call => { if (call.action === 'insert' && !net.up) throw new TypeError('Failed to fetch') } })
  f.approve()
  f.rows.push({ ...snack })
  const dom = hostFixture(), root = createRoot(dom.host)
  const listeners = {}
  const win = globalThis.window
  win.addEventListener = (type, fn) => { (listeners[type] ??= new Set()).add(fn) }
  win.removeEventListener = (type, fn) => { listeners[type]?.delete(fn) }
  dom.globals({ localStorage: f.storage })
  const warnings = [], original = console.error
  console.error = (...args) => warnings.push(args.map(String).join(' '))
  t.after(async () => {
    try { await act(async () => { root.unmount(); await tick() }); assert.deepEqual(warnings, []) } finally { console.error = original; dom.restore() }
  })
  const props = () => ({ enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput: () => {}, async logWeight() {}, currentDay: () => date })
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props()))); for (let i = 0; i < 10; i++) await tick() })
  const card = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  const labelled = label => all(card(), 'button').find(n => n.getAttribute('aria-label') === label)
  const press = async node => { assert.ok(node); await act(async () => { await propsOf(node).onClick(); for (let i = 0; i < 14; i++) await tick() }) }
  const online = () => act(async () => { for (const fn of listeners.online ?? []) fn(); for (let i = 0; i < 14; i++) await tick() })
  const snacks = () => f.rows.filter(row => row.date === date && row.meal === 'Syntetisk snack')
  return { f, card, labelled, press, online, snacks }
}

test('3445: Fortryd efter Fjern uden net siger, at måltidet er gemt på telefonen, og sender det én gang', async t => {
  resetMealQueueForTests()
  const net = { up: true }, r = await mount(t, net)
  await r.press(r.labelled('Fjern måltid: Syntetisk snack'))
  assert.equal(r.snacks().length, 0)
  net.up = false
  await r.press(button(r.card(), 'Fortryd'))
  assert.equal(readMealQueue(athleteId).length, 1, 'måltidet ligger i køen')
  assert.doesNotMatch(r.card().textContent, /blev ikke sat tilbage/)
  assert.match(r.card().textContent, KOE)
  net.up = true
  await r.online()
  assert.equal(r.snacks().length, 1, 'præcis én række, når nettet er tilbage')
  assert.equal(readMealQueue(athleteId).length, 0)
})

test('3445: Fortryd efter Fjern med net sætter måltidet tilbage som før', async t => {
  resetMealQueueForTests()
  const net = { up: true }, r = await mount(t, net)
  await r.press(r.labelled('Fjern måltid: Syntetisk snack'))
  await r.press(button(r.card(), 'Fortryd'))
  assert.match(r.card().textContent, /Syntetisk snack er sat tilbage\./)
  assert.equal(r.snacks().length, 1)
  assert.equal(readMealQueue(athleteId).length, 0)
})
