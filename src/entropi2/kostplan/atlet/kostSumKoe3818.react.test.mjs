import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import { readMealQueue, resetMealQueueForTests } from '../../nutrition/maaltidKoe.mjs'

// 3202 (3172 målte det): et måltid logget uden net gik tabt, og atleten skulle logge igen selv.
// Nu står det på telefonen med en besked og sendes præcis én gang, når nettet er tilbage.
const foods = [{ id: 'syntetisk-kylling', name: 'Kyllingebryst', kcal100: 110, protein100: 23, carb100: 0, fat100: 2 }]
const KOE = /gemt på telefonen og sendes, når der er net/

async function mount(t, net, f = null) {
  if (!t.mockedDate) { t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') }); t.mockedDate = true }
  if (!f) {
    // Nettet er væk: indsættelsen når aldrig frem (fetch kaster), som i e2e med setOffline.
    f = fixture({ keepIds: true, beforeLog: call => { if (call.action === 'insert' && !net.up) throw new TypeError('Failed to fetch') } })
    f.approve()
  }
  const dom = hostFixture(), root = createRoot(dom.host)
  const listeners = {}
  const win = globalThis.window
  win.addEventListener = (type, fn) => { (listeners[type] ??= new Set()).add(fn) }
  win.removeEventListener = (type, fn) => { listeners[type]?.delete(fn) }
  dom.globals({ localStorage: f.storage })
  const warnings = [], original = console.error
  console.error = (...args) => warnings.push(args.map(String).join(' '))
  let alive = true
  // Genåbning i samme prøve: den første visning lukkes helt, før den næste monteres.
  const unmount = async () => {
    if (!alive) return
    alive = false
    try { await act(async () => { root.unmount(); await tick() }); assert.deepEqual(warnings, []) } finally { console.error = original; dom.restore() }
  }
  t.after(unmount)
  const props = () => ({ enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods,
    weightLogs: [], weightInput: '', onWeightInput: () => {}, async logWeight() {}, currentDay: () => date })
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props()))); for (let i = 0; i < 10; i++) await tick() })
  const card = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  const labelled = label => all(card(), 'button').find(n => n.getAttribute('aria-label') === label)
  const press = async node => { assert.ok(node); await act(async () => { await propsOf(node).onClick(); for (let i = 0; i < 14; i++) await tick() }) }
  const online = () => act(async () => { for (const fn of listeners.online ?? []) fn(); for (let i = 0; i < 14; i++) await tick() })
  const todayRows = name => f.rows.filter(row => row.date === date && row.meal === name)
  return { f, card, labelled, press, online, todayRows, unmount, listeners }
}


// 3818 (3747 fund 6): et planmåltid i kø står som spist og tæller i dagens sum, også efter genåbning uden net.
// Efter genåbning uden godkendt plan er målet profilens; summen (200 kcal) er den samme.
// 4418: dagstallet har sit eget afsnit (uden "I dag" foran, overskriften siger det).
const sumTekst = r => (r.card().textContent.match(/(?:^|\s)[\d.]+ af [\d.]+ kcal/) ?? [''])[0].trim()

test('3818 køet planmåltid tæller i dagens sum, før og efter genåbning uden net', async t => {
  resetMealQueueForTests()
  const net = { up: false }, r = await mount(t, net)
  const foer = sumTekst(r)
  await r.press(r.labelled('Frokost <syntetisk>: spist som planlagt'))
  assert.equal(readMealQueue(athleteId).length, 1)
  const efter = sumTekst(r)
  assert.match(efter, /^200 /); assert.notEqual(efter, foer, 'summen skal flytte sig: ' + foer + ' / ' + efter)
  await r.unmount()
  const again = await mount(t, net, r.f)
  assert.equal(readMealQueue(athleteId).length, 1)
  assert.match(sumTekst(again), /^200 /, 'genåbnet uden net: ' + again.card().textContent)
})
