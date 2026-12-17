// 4336 (Marc 15. dec. 21:10: "alt det første over er stadig lidt forvirrende i sær når den samme ting opstår 2 gnge ... det skal være iniativt").
// Dagens vægt står ét sted: i toppen af det kompakte kort (4318). Med åben log gentager vægtblokken den ikke; feltet og snittet bliver.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import KostIDag from './KostIDag.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const athleteId = 'syntetisk-atlet-4336', date = '2026-11-20'
const dag = n => new Date(Date.parse(`${date}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10)
const sub = () => () => {}
const log = { athleteId, date, loaded: true, phase: 'ready', totals: { kcal: 0, protein: 0 }, targets: { kcal: 2600, protein: 160 }, logs: [] }
const raekke = (n, weight) => ({ athlete_id: athleteId, logged_at: dag(n), weight, created_at: `${dag(n)}T07:00:00Z` })

async function vis(t, weightLogs, extra = {}) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const weight = { weightLogs, weightStatus: { state: 'ready', athleteId }, weightInput: '', onWeightInput() {}, async logWeight() {} }
  await act(async () => {
    root.render(h(KostIDag, { athleteId, date, tracker: { subscribe: sub, snapshot: () => log }, controller: null, weight, client: null, ...extra }))
    for (let i = 0; i < 4; i++) await tick()
  })
  const kort = all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  const knap = all(kort, '[data-kost-log-knap]')[0]
  if (knap) await act(async () => { propsOf(knap).onClick(); await tick() })
  return kort
}
const antal = (tekst, re) => (tekst.match(re) || []).length

test('4336: med åben log står dagens vægt én gang (i toppen), feltet og snittet bliver', async t => {
  const kort = await vis(t, [raekke(0, 82.4), raekke(1, 82.6), raekke(2, 82.8)], { seUgen: true })
  assert.equal(all(kort, '[data-kost-log]')[0]?.getAttribute('data-kost-log'), 'aaben')
  assert.match(all(kort, '[data-kost-vaegt-top]')[0]?.textContent ?? '', /^82,4 kg i dag$/)
  assert.equal(antal(kort.textContent, /82,4/g), 1, kort.textContent)
  const blok = all(kort, '[data-kost-i-dag-vaegt]')[0]
  assert.doesNotMatch(blok.textContent, /Vægt: /)
  assert.match(blok.textContent, /Snit 7 dage: 82,6 kg/)
  assert.ok(all(blok, 'input').some(n => n.getAttribute('aria-label') === 'Vægt i kg'), 'vægtfeltet bliver')
})

test('4336: kun én vejning i dag: blokken har intet vægtlinje-afsnit, kun feltet', async t => {
  const kort = await vis(t, [raekke(0, 82.4)], { seUgen: true })
  assert.equal(antal(kort.textContent, /82,4/g), 1, kort.textContent)
  const blok = all(kort, '[data-kost-i-dag-vaegt]')[0]
  assert.equal(all(blok, 'p').length, 0, blok.textContent)
})

test('4336: efter Gem vægt siger beskeden "Vægt gemt.", når tallet står i toppen', async t => {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const gemt = []
  const weight = (weightInput, weightLogs) => ({ weightLogs, weightStatus: { state: 'ready', athleteId }, weightInput, onWeightInput() {}, async logWeight() { gemt.push(weightInput) } })
  const tegn = w => act(async () => {
    root.render(h(KostIDag, { athleteId, date, tracker: { subscribe: sub, snapshot: () => log }, controller: null, weight: w, client: null, seUgen: true }))
    for (let i = 0; i < 4; i++) await tick()
  })
  await tegn(weight('82,4', [raekke(1, 82.6)]))
  const kort = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  await act(async () => { propsOf(all(kort(), '[data-kost-log-knap]')[0]).onClick(); await tick() })
  const form = all(kort(), 'form').find(n => all(n, 'input').some(i => i.getAttribute('aria-label') === 'Vægt i kg'))
  await act(async () => { await propsOf(form).onSubmit({ preventDefault() {} }); for (let i = 0; i < 4; i++) await tick() })
  // Ejeren rydder feltet og henter loggen med dagens vægt.
  await tegn(weight('', [raekke(0, 82.4), raekke(1, 82.6)]))
  assert.deepEqual(gemt, ['82,4'])
  assert.match(kort().textContent, /Vægt gemt\./)
  assert.equal(antal(kort().textContent, /82,4/g), 1, kort().textContent)
})

test('4336: uden vejning i dag har toppen Vej dig, og blokken viser sidste vægt med dato', async t => {
  const kort = await vis(t, [raekke(3, 82.8)], { seUgen: true })
  assert.equal(all(kort, '[data-kost-vej-dig]').length, 1)
  assert.match(all(kort, '[data-kost-i-dag-vaegt]')[0].textContent, /Vægt: 82,8 kg \(17\. nov\.\)/)
})

test('4336: uden Ugen (intet kompakt kort, ingen top) står "Vægt: ... (i dag)" i blokken som før', async t => {
  const kort = await vis(t, [raekke(0, 82.4)])
  assert.equal(all(kort, '[data-kost-vaegt-top]').length, 0)
  assert.match(all(kort, '[data-kost-i-dag-vaegt]')[0].textContent, /Vægt: 82,4 kg \(i dag\)/)
})
