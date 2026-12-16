import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import KostIDag from './KostIDag.mjs'
import { all, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 4273: ugens snit og ændring mod ugen før står samme sted i Kost i dag. Kun syntetiske data.
const athleteId = 'syntetisk-atlet-4273', date = '2026-12-15'
const dag = n => new Date(Date.parse(`${date}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10)
const sub = () => () => {}
const log = { athleteId, date, loaded: true, phase: 'ready', totals: { kcal: 0, protein: 0 }, targets: { kcal: 2600, protein: 160 }, logs: [] }
const vaegt = (n, weight) => ({ athlete_id: athleteId, logged_at: dag(n), weight, created_at: `${dag(n)}T07:00:00Z` })
// Denne uge seks vejninger (3 dage siden springes over), ugen før syv på 82,4 kg.
const uge = [[0, 81], [1, 81.2], [2, 81.4], [4, 81.6], [5, 81.8], [6, 82]].map(([n, kg]) => vaegt(n, kg))
const foer = [7, 8, 9, 10, 11, 12, 13].map(n => vaegt(n, 82.4))

async function vis(t, weightLogs) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const weight = { weightLogs, weightStatus: { state: 'ready', athleteId }, weightInput: '', onWeightInput() {}, async logWeight() {} }
  await act(async () => {
    root.render(h(KostIDag, { athleteId, date, tracker: { subscribe: sub, snapshot: () => log }, controller: null, weight, client: null }))
    for (let i = 0; i < 4; i++) await tick()
  })
  return all(dom.host, '[data-kost-i-dag-vaegt]')[0]
}

test('4273: snit over vejede dage og ændring mod ugen før i samme linje', async t => {
  const blok = await vis(t, [...uge, ...foer])
  assert.match(blok.textContent, /Snit 7 dage: 81,5 kg, 0,9 kg lavere end ugen før/)
})

test('4273: uden nok vejninger ugen før vises kun snittet', async t => {
  const blok = await vis(t, uge)
  assert.match(blok.textContent, /Snit 7 dage: 81,5 kg/)
  assert.doesNotMatch(blok.textContent, /ugen før/)
})
