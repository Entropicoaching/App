import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import { readMealQueue, resetMealQueueForTests } from '../../nutrition/maaltidKoe.mjs'

// 3747: Fortryd efter Fjern, mens nettet er væk, lagde måltidet i telefonens kø, men kortet sagde
// "blev ikke sat tilbage. Log det igen under Nyt måltid." Gjorde atleten det, kom måltidet to gange,
// når køen blev sendt. Nu siger kortet, at det ligger på telefonen, og køen sender det præcis én gang.
const foods = [{ id: 'syntetisk-kylling', name: 'Kyllingebryst', kcal100: 110, protein100: 23, carb100: 0, fat100: 2 }]
const NAVN = 'Kyllingebryst · 1 stk (150 g)'

test('3747: Fortryd af Fjern uden net står på telefonen, beder ikke om ny logning og sendes én gang', async t => {
  resetMealQueueForTests()
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') })
  const net = { up: true }
  const f = fixture({ keepIds: true, beforeLog: call => { if (call.action === 'insert' && !net.up) throw new TypeError('Failed to fetch') } })
  f.approve()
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
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods,
    weightLogs: [], weightInput: '', onWeightInput: () => {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 10; i++) await tick() })
  const card = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  const labelled = label => all(card(), 'button').find(n => n.getAttribute('aria-label') === label)
  const press = async node => { assert.ok(node); await act(async () => { await propsOf(node).onClick(); for (let i = 0; i < 14; i++) await tick() }) }
  const online = () => act(async () => { for (const fn of listeners.online ?? []) fn(); for (let i = 0; i < 14; i++) await tick() })
  const rows = () => f.rows.filter(row => row.date === date && row.meal === NAVN)

  const field = all(card(), 'input').find(n => n.getAttribute('aria-label') === 'Nyt måltid')
  await act(async () => { propsOf(field).onChange({ currentTarget: { value: 'kyll' } }); await tick() })
  await press(labelled('Vælg Kyllingebryst'))
  await press(labelled('Log Kyllingebryst'))
  assert.equal(rows().length, 1)
  await press(labelled('Fjern måltid: ' + NAVN))
  assert.equal(rows().length, 0)
  assert.match(card().textContent, /er fjernet\./)

  net.up = false
  await press(button(card(), 'Fortryd'))
  assert.equal(readMealQueue(athleteId).length, 1, 'måltidet ligger på telefonen')
  assert.doesNotMatch(card().textContent, /blev ikke sat tilbage|Log det igen/)
  assert.match(card().textContent, /gemt på telefonen og sendes, når der er net/)

  net.up = true
  await online()
  assert.equal(rows().length, 1, 'præcis én række efter afsendelse')
  assert.equal(readMealQueue(athleteId).length, 0)
})
