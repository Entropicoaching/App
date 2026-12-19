// Ordre 4487: på Kost "I dag" flytter atleten et måltid til et frit klokkeslæt (07:00 til 21:00, halve timer) med 2 tryk:
// "Tilpas <måltid>" og tiden. Giver det 3 måltider før kl. 16, står det blødt, men flytningen gemmes. Dagens kcal og
// protein er uændrede, og coachens plan røres ikke. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const skjult = n => n.hidden === true || n.getAttribute?.('hidden') != null || /display:\s*none/.test(n.getAttribute?.('style') ?? '')
const synlig = (node, host) => { for (let n = node; n && n !== host; n = n.parentElement) if (skjult(n)) return false; return true }

async function mount(t) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T10:00:00+01:00') })
  // Frokost kl. 11:00, aftensmad kl. 18:30 og et mellemmåltid efter (20:30): ét måltid før kl. 16.
  const f = fixture({ lunchName: 'Kl. 11:00 · Frokost', tredjeMaaltid: true }); f.approve()
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 10; i++) await tick() })
  const synlige = sel => all(dom.host, sel).filter(n => synlig(n, dom.host))
  const tryk = async node => act(async () => { propsOf(node).onClick(); for (let i = 0; i < 6; i++) await tick() })
  return { f, dom, synlige, tryk }
}

const dagSum = rows => rows.reduce((s, n) => {
  const m = /(\d+) kcal · (\d+) g protein/.exec(n.textContent)
  assert.ok(m, `tal på rækken: ${n.textContent}`)
  return { kcal: s.kcal + Number(m[1]), protein: s.protein + Number(m[2]) }
}, { kcal: 0, protein: 0 })
const knapFor = (r, type) => r.synlige('[data-tilpas-knap]').find(n => n.textContent.toLowerCase().includes(type))
const tider = r => r.synlige('[data-tilpas]').filter(n => /^flyt-\d{2}:\d{2}$/.test(n.getAttribute('data-tilpas')))

test('4487: flyt frit med 2 tryk; 3 måltider før kl. 16 siges blødt, men gemmes; kcal, protein og coachens plan er uændrede', async t => {
  const r = await mount(t)
  const planFoer = structuredClone(r.f.plan.data)
  const sumFoer = dagSum(r.synlige('[data-i-dag-maaltid]'))
  // (a) Tryk 1: Tilpas aftensmad. Tryk 2: 12:00.
  await r.tryk(knapFor(r, 'aftensmad'))
  const valg = tider(r).map(n => n.getAttribute('data-tilpas').slice(5))
  assert.equal(valg.length, 29, 'halve timer fra 07:00 til 21:00')
  assert.equal(valg[0], '07:00'); assert.equal(valg.at(-1), '21:00'); assert.ok(valg.includes('17:30'))
  await r.tryk(tider(r).find(n => n.getAttribute('data-tilpas') === 'flyt-12:00'))
  assert.equal(r.synlige('[data-tilpas-panel]').length, 0, 'panelet lukker efter tiden')
  assert.ok(r.synlige('[data-i-dag-maaltid]').some(n => n.getAttribute('data-tid') === '12:00' && /Flyttet/.test(n.textContent)), 'aftensmad står kl. 12:00')
  assert.equal(r.synlige('[data-foer16-advarsel]').length, 0, '2 før kl. 16 er efter planen')
  // (b) Mellemmåltidet til 14:30: 3 før kl. 16. Det siges, og flytningen er gemt.
  await r.tryk(knapFor(r, 'mellemmåltid'))
  await r.tryk(tider(r).find(n => n.getAttribute('data-tilpas') === 'flyt-14:30'))
  assert.match(r.synlige('[data-foer16-advarsel]')[0]?.textContent ?? '', /^Det bliver 3 måltider før kl\. 16/)
  assert.ok(r.synlige('[data-i-dag-maaltid]').some(n => n.getAttribute('data-tid') === '14:30'), 'mellemmåltidet står kl. 14:30')
  const gemt = JSON.parse(r.f.storage.getItem(`entropi2:kost:afvigelser:4425:${athleteId}:${date}`))
  assert.deepEqual(gemt.map(x => [x.type, x.minut]), [['flyt', 12 * 60], ['flyt', 14 * 60 + 30]])
  // (c) Dagens kcal og protein er de samme; der står ikke, at resten er rettet til.
  assert.deepEqual(dagSum(r.synlige('[data-i-dag-maaltid]')), sumFoer)
  assert.doesNotMatch(r.synlige('[data-variation-besked]')[0]?.textContent ?? '', /rettet til/)
  // (e) Coachens plan er uændret.
  assert.deepEqual(r.f.plan.data, planFoer)
})
