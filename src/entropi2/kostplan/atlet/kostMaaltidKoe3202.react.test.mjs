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

async function logFromSearch(r) {
  const field = all(r.card(), 'input').find(n => n.getAttribute('aria-label') === 'Nyt måltid')
  await act(async () => { propsOf(field).onChange({ currentTarget: { value: 'kyll' } }); await tick() })
  await r.press(r.labelled('Vælg Kyllingebryst'))
  await r.press(r.labelled('Log Kyllingebryst'))
}

test('3202 søg: offline står måltidet på telefonen med besked, og online sender det præcis én gang', async t => {
  resetMealQueueForTests()
  const net = { up: false }, r = await mount(t, net)
  await logFromSearch(r)
  const name = 'Kyllingebryst · 1 stk (150 g)'
  assert.equal(r.todayRows(name).length, 0)
  assert.match(r.card().textContent, KOE)
  assert.doesNotMatch(r.card().textContent, /blev ikke gemt/)
  assert.equal(readMealQueue(athleteId).length, 1)
  // Prøv igen uden net: ingen ny række, ingen ring, stadig én i køen.
  await r.press(button(r.card(), 'Prøv igen'))
  await r.press(button(r.card(), 'Prøv igen'))
  assert.equal(r.todayRows(name).length, 0)
  assert.equal(readMealQueue(athleteId).length, 1)
  net.up = true
  await r.online()
  await r.online()
  assert.equal(r.todayRows(name).length, 1, 'præcis én række')
  assert.equal(readMealQueue(athleteId).length, 0)
  assert.match(r.card().textContent, /Måltidet fra telefonen er sendt\./)
  // Prøv igen bagefter sender intet nyt.
  assert.equal(!!button(r.card(), 'Prøv igen'), false)
})

test('3202 planmåltid: Spist som planlagt offline står som spist på telefonen, og genåbning sender det én gang', async t => {
  resetMealQueueForTests()
  const net = { up: false }, r = await mount(t, net)
  await r.press(r.labelled('Frokost <syntetisk>: spist som planlagt'))
  assert.equal(r.todayRows('Frokost <syntetisk>').length, 0)
  assert.match(r.card().textContent, KOE)
  assert.equal(readMealQueue(athleteId).length, 1)
  // Måltidet er ikke tilbudt igen (intet dobbelttryk).
  assert.equal(!!r.labelled('Frokost <syntetisk>: spist som planlagt'), false)
  // Genåbning med net: køen sendes én gang ved åbning, og kvitteringen bekræftes.
  await r.unmount()
  resetMealQueueForTests()
  net.up = true
  const again = await mount(t, net, r.f)
  assert.equal(again.todayRows('Frokost <syntetisk>').length, 1)
  assert.equal(readMealQueue(athleteId).length, 0)
  assert.equal(!!again.labelled('Frokost <syntetisk>: spist som planlagt'), false)
  assert.doesNotMatch(again.card().textContent, /uafklaret/)
})

test('3202 to faner: samme kø sendt to gange giver aldrig to rækker', async t => {
  resetMealQueueForTests()
  const net = { up: false }, r = await mount(t, net)
  await logFromSearch(r)
  const queued = readMealQueue(athleteId)
  assert.equal(queued.length, 1)
  net.up = true
  // Fane B sender den samme række først (samme id, samme localStorage).
  await r.f.client.from('meal_logs').insert(queued[0])
  await r.online()
  assert.equal(r.todayRows(queued[0].meal).length, 1)
  assert.equal(readMealQueue(athleteId).length, 0)
})
