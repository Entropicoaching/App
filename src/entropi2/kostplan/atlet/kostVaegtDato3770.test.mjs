import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import KostIDag, { KostLag } from './KostIDag.mjs'
import { all, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 3770: vægtlinjens dato over årsskifte og for en anden dag end i dag. Kun syntetiske data.
const athleteId = 'syntetisk-atlet-3770'
const sub = () => () => {}
const logFor = date => ({ athleteId, date, loaded: true, phase: 'ready', totals: { kcal: 0, protein: 0 }, targets: { kcal: 2600, protein: 160 }, logs: [] })
const raekke = (logged_at, weight = 79) => ({ athlete_id: athleteId, logged_at, weight, created_at: `${logged_at}T07:00:00Z` })

async function vis(t, date, weightLogs, Comp = KostIDag, extra = {}) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const snap = logFor(date)
  const weight = { weightLogs, weightStatus: { state: 'ready', athleteId }, weightInput: '', onWeightInput() {}, async logWeight() {} }
  await act(async () => {
    root.render(h(Comp, { athleteId, date, tracker: { subscribe: sub, snapshot: () => snap }, controller: null, weight, client: null, ...extra }))
    for (let i = 0; i < 4; i++) await tick()
  })
  return all(dom.host, '[data-kost-i-dag-vaegt]')[0]
}

test('3770: vægt fra 28. dec. set 3. jan. viser datoen med årstal, ikke "i dag"', async t => {
  const blok = await vis(t, '2027-01-03', [raekke('2026-12-28')])
  assert.match(blok.textContent, /Vægt: 79 kg \(28\. dec\. 2026\)/)
  assert.doesNotMatch(blok.textContent, /i dag/)
})

test('3770: vægt fra sidste år (langt tilbage) viser årstal', async t => {
  const blok = await vis(t, '2026-12-10', [raekke('2025-12-28')])
  assert.match(blok.textContent, /\(28\. dec\. 2025\)/)
})

test('3770: vægt samme år har stadig ingen årstal', async t => {
  const blok = await vis(t, '2026-11-20', [raekke('2026-11-08')])
  assert.match(blok.textContent, /Vægt: 79 kg \(8\. nov\.\)/)
})

test('3770: dagen efter (i går er vejedagen) siger ikke "i dag"', async t => {
  const blok = await vis(t, '2026-11-20', [raekke('2026-11-19')])
  assert.match(blok.textContent, /\(19\. nov\.\)/)
  assert.doesNotMatch(blok.textContent, /i dag/)
})

test('3770: ved årsskiftet viser nyårsdags vægt "i dag"', async t => {
  const blok = await vis(t, '2027-01-01', [raekke('2027-01-01', 80), raekke('2026-12-31')])
  assert.match(blok.textContent, /Vægt: 80 kg \(i dag\)/)
})

test('3770: visning af en anden dag end i dag (preview) viser ingen vægtlinje', async t => {
  const blok = await vis(t, '2026-11-21', [raekke('2026-11-20')], KostLag, { quick: false, preview: true, checkin: null, children: null })
  assert.equal(blok, undefined)
})
