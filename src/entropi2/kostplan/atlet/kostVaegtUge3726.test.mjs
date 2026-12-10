import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import KostIDag from './KostIDag.mjs'
import { vaegtMaalLinje, trendFor } from './vaegtMaalModel.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 3726: atletens vægt i Kost over ugen. Kun syntetiske data.
const athleteId = 'syntetisk-atlet-3726', date = '2026-11-20'
const dag = n => new Date(Date.parse(`${date}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10)
const sub = () => () => {}
const log = { athleteId, date, loaded: true, phase: 'ready', totals: { kcal: 0, protein: 0 }, targets: { kcal: 2600, protein: 160 }, logs: [] }
const vaegt = n => ({ athlete_id: athleteId, logged_at: dag(n), weight: 80, created_at: `${dag(n)}T07:00:00Z` })

async function vis(t, weightExtra) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const weight = { weightLogs: [vaegt(0), vaegt(1), vaegt(2)], weightInput: '', onWeightInput() {}, async logWeight() {}, ...weightExtra }
  await act(async () => {
    root.render(h(KostIDag, { athleteId, date, tracker: { subscribe: sub, snapshot: () => log }, controller: null, weight, client: null }))
    for (let i = 0; i < 4; i++) await tick()
  })
  return all(dom.host, '[data-kost-i-dag-vaegt]')[0]
}

test('3726 F1: en fejlet vægtlæsning i Kost siger det og kan hentes igen, ikke "Skriv dagens vægt"', async t => {
  let hentet = 0
  const blok = await vis(t, { weightStatus: { state: 'error', athleteId }, retryWeight: () => { hentet++ } })
  assert.doesNotMatch(blok.textContent, /Skriv dagens vægt/)
  assert.match(blok.textContent, /Vægten kunne ikke hentes/)
  const knap = all(blok, 'button').find(n => n.textContent === 'Hent vægt igen')
  assert.ok(knap, blok.textContent)
  await act(async () => { propsOf(knap).onClick(); await tick() })
  assert.equal(hentet, 1)
})

test('3726 F1: mens vægten hentes, står der Henter vægt', async t => {
  const henter = await vis(t, { weightStatus: { state: 'loading', athleteId } })
  assert.match(henter.textContent, /Henter vægt/)
  assert.doesNotMatch(henter.textContent, /Skriv dagens vægt/)
})

test('3726 F1: klar viser vægt og snit', async t => {
  const klar = await vis(t, { weightStatus: { state: 'ready', athleteId } })
  assert.match(klar.textContent, /Vægt: 80 kg \(i dag\)\s+· Snit 7 dage: 80 kg/)
})

test('3726 F1: uden status (ældre kaldere) er det som før', async t => {
  const uden = await vis(t, {})
  assert.match(uden.textContent, /Skriv dagens vægt/)
})

test('3726 F2: to vejninger samme dag tælles én gang i ugens snit, ligesom i trenden', () => {
  // 14 dage: 81 kg første uge, 80 kg seneste uge; i dag også en ekstra, højere vejning (tøj på).
  const rows = Array.from({ length: 14 }, (_, n) => ({ date: dag(n), kg: n >= 7 ? 81 : 80 }))
  const enkelt = vaegtMaalLinje({ rows, date, version: { goal: 'cut', intensity: 0.1 } })
  const medDublet = vaegtMaalLinje({ rows: [...rows, { date, kg: 88 }], date, version: { goal: 'cut', intensity: 0.1 } })
  assert.equal(trendFor([...rows, { date, kg: 88 }], date).weeklyKg, trendFor(rows, date).weeklyKg)
  // Nævneren er ugens snit af én vejning pr. dag (dagens laveste), altså 80 kg.
  assert.equal(enkelt.observedPct, -1 / 80 * 100)
  assert.equal(medDublet.observedPct, enkelt.observedPct)
})

test('3751: vægt ældre end i dag viser dato', async t => {
  const gammel = await vis(t, { weightLogs: [{ athlete_id: athleteId, logged_at: '2026-11-08', weight: 79, created_at: '2026-11-08T07:00:00Z' }], weightStatus: { state: 'ready', athleteId } })
  assert.match(gammel.textContent, /Vægt: 79 kg \(8\. nov\.\)/)
})

test('3751: vægt fra i dag viser "i dag"', async t => {
  const idag = await vis(t, { weightStatus: { state: 'ready', athleteId } })
  assert.match(idag.textContent, /Vægt: 80 kg \(i dag\)/)
})
