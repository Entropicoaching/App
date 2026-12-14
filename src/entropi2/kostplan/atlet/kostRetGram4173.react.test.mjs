import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 4173: atletens mandag ved 390 px. Efter "spist som planlagt" stod rækken "Spist: Frokost · 270 g" uden tegn på,
// at et tryk retter gram, og Dagens kostvane sendte atleten til "kostloggen" længere nede.
// Nu står en kort ledetekst over de spiste planmåltider, og kostvanen peger på Kost i dag. Syntetisk atlet.
test('4173: spist planmåltid viser, at gram rettes ved tryk, og kostvanen peger på Kost i dag', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') })
  const f = fixture(); f.approve()
  const client = { from(table) { const q = f.client.from(table); if (!q.gte) q.gte = () => q; if (!q.upsert) q.upsert = async () => ({ data: null, error: null }); return q } }
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  const warnings = [], original = console.error
  console.error = (...args) => warnings.push(args.map(String).join(' '))
  t.after(async () => {
    try { await act(async () => { root.unmount(); await tick() }); assert.deepEqual(warnings, []) } finally { console.error = original; dom.restore() }
  })
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 12; i++) await tick() })
  const card = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  assert.doesNotMatch(card().textContent, /tryk for at rette gram/, 'ledeteksten står kun, når noget er spist')
  const spist = all(card(), 'button').find(n => n.getAttribute('aria-label') === 'Frokost <syntetisk>: spist som planlagt')
  assert.ok(spist)
  await act(async () => { await propsOf(spist).onClick(); for (let i = 0; i < 14; i++) await tick() })
  assert.ok(all(card(), 'button').some(n => n.getAttribute('aria-label') === 'Ret mængde: Frokost <syntetisk>'), 'ret-knappen findes')
  const lede = all(card(), '[data-kost-spist-ret]')
  assert.equal(lede.length, 1)
  assert.equal(lede[0].textContent, 'Spist fra planen · tryk for at rette gram')
  const vane = all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Dagens kostvane')
  assert.ok(vane, 'Dagens kostvane vises')
  assert.doesNotMatch(vane.textContent, /i kostloggen/)
  assert.match(vane.textContent, /Gram rettes ved at trykke på måltidet i Kost i dag\./)
})
