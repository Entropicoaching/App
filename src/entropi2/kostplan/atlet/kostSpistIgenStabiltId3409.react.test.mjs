import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 3409 (3377 fund 4): "Prøv igen" efter 30 s uden svar lavede nyt intent og nyt id i meal_logs.
// Landede første insert sent, fik atleten to rækker og dobbelt kcal. Nu bærer samme tryk samme id.
const meal = (day, name, kcal, protein) => ({ athlete_id: athleteId, date: day, meal: name, kcal, protein, carb: 50, fat: 15, created_at: day + 'T10:00:00Z' })

async function mount(t, options) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: new Date(date + 'T12:00:00+01:00') })
  const f = fixture({ keepIds: true, ...options }); f.approve()
  f.rows.push({ ...meal('2026-11-04', 'Havregrød med skyr', 520, 35), id: 'y1' }, { ...meal('2026-11-04', 'Rugbrød med æg', 610, 34), id: 'y2', created_at: '2026-11-04T12:00:00Z' })
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  const warnings = [], original = console.error
  console.error = (...args) => warnings.push(args.map(String).join(' '))
  t.after(async () => {
    try { await act(async () => { root.unmount(); await tick() }); assert.deepEqual(warnings, []) } finally { console.error = original; dom.restore() }
  })
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 8; i++) await tick() })
  const card = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  const labelled = label => all(card(), 'button').find(n => n.getAttribute('aria-label') === label)
  const settle = async (n = 12) => { for (let i = 0; i < n; i++) await tick() }
  const today = () => f.rows.filter(row => row.date === date)
  return { f, card, labelled, settle, today }
}

test('3409: første insert svarer efter 30 s, Prøv igen sendes, den sene række lander: én række og ét kcal-tal', async t => {
  let late = null, first = true
  const r = await mount(t, { beforeLog: call => {
    if (call.action !== 'insert' || !first) return
    first = false
    // Første forsøg hænger på nettet og lander først efter genforsøget.
    return new Promise(resolve => { late = resolve })
  } })
  const knap = r.labelled('Spist igen: Havregrød med skyr')
  assert.ok(knap, r.card().textContent)
  await act(async () => { propsOf(knap).onClick(); await r.settle(6) })
  assert.ok(late, 'første insert er sendt')
  await act(async () => { t.mock.timers.tick(30000); await r.settle() })
  assert.match(all(r.card(), '[role="alert"]')[0]?.textContent ?? '', /Havregrød med skyr blev ikke gemt/)
  assert.equal(r.today().length, 0)

  const retry = button(r.card(), 'Prøv igen')
  assert.ok(retry)
  await act(async () => { propsOf(retry).onClick(); await r.settle(16) })
  assert.equal(r.today().length, 1, 'genforsøget landede')
  await act(async () => { late(); await r.settle(16) })

  assert.equal(r.today().length, 1, 'den sene første insert giver ingen ekstra række')
  const ids = r.f.calls.filter(c => c.action === 'insert').map(c => c.id)
  assert.equal(ids.length, 2); assert.equal(ids[0], ids[1], 'samme id i begge forsøg')
  assert.match(r.card().textContent, /Havregrød med skyr gemt\./)
  // 4176: hovedlinjen er bidder (spans); prøve-DOM'en sætter mellemrum mellem børn, browserens tekst er uændret.
  assert.match(r.card().textContent, /(?:^|\s)520 af .* kcal\s+·\s+35 af .* g protein/)
})

test('3409: første insert lander, men svaret når aldrig frem; Prøv igen godtager rækken og laver ingen ny', async t => {
  let first = true
  const r = await mount(t, { beforeLog: call => {
    if (call.action !== 'insert' || !first) return
    first = false
    // Rækken lander på serveren, men telefonen får kun en fejl tilbage.
    r.f.rows.push({ ...call.value, id: call.id })
    throw Error('Synthetic lost insert response')
  } })
  await act(async () => { propsOf(r.labelled('Spist igen: Rugbrød med æg')).onClick(); await r.settle(16) })
  assert.match(all(r.card(), '[role="alert"]')[0]?.textContent ?? '', /Rugbrød med æg blev ikke gemt/)
  assert.equal(r.today().length, 1)
  await act(async () => { propsOf(button(r.card(), 'Prøv igen')).onClick(); await r.settle(16) })
  assert.equal(r.today().length, 1, 'ingen ekstra række')
  assert.match(r.card().textContent, /Rugbrød med æg gemt\./)
  assert.match(r.card().textContent, /(?:^|\s)610 af .* kcal\s+·\s+34 af .* g protein/)
})

// 3377 fund 6: mens tallet står som ventende, og kostloggen allerede har rækken, må dagens tal ikke tælle den to gange.
test('3409: dagens tal tæller aldrig et gemt måltid to gange, mens det står som ventende', async t => {
  const r = await mount(t, {})
  const seen = []
  const read = () => { const m = /(?:^|\s)([\d.]+) af [\d.]+ kcal/.exec(r.card()?.textContent ?? ''); if (m) seen.push(Number(m[1].replace(/\./g, ''))) }
  // Hver tik i sin egen act, så hver mellemtegning kan aflæses.
  await act(async () => { propsOf(r.labelled('Spist igen: Havregrød med skyr')).onClick() })
  for (let i = 0; i < 30; i++) { read(); await act(async () => { await tick() }) }
  read()
  assert.equal(r.today().length, 1)
  assert.ok(seen.includes(520), String(seen))
  assert.ok(seen.every(n => n === 0 || n === 520), 'aldrig 1040: ' + seen.join(','))
})
