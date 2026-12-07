import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import WaterDayLog from './WaterDayLog.mjs'
import { serverWaterGoal } from './waterGoalModel.mjs'
import { calendarDay } from '../../../calendarDate.js'
import { fakeBackend, memoryStorage } from '../../u7/fakeBackend.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 3219 (F3185 fund 11): et vandmål fra serveren under 500 ml, over 10.000 ml eller ikke et tal
// giver det samme som uden servermål. Kun syntetiske data.
const A = 'atlet-syntetisk-3219'

test('servermålet godtages kun som tal fra 500 til 10.000 ml', () => {
  for (const ok of [500, 3000, 10000, '2500']) assert.equal(serverWaterGoal(ok), Number(ok), String(ok))
  for (const bad of [null, undefined, 0, 100, 499, 10001, 12000, NaN, Infinity, 'tekst', '', '2,5', {}, true])
    assert.equal(serverWaterGoal(bad), null, String(bad))
})

async function vis(t, waterMl, { compact = false, lokal = null } = {}) {
  const today = calendarDay()
  const f = fakeBackend({ tables: { tracking_daily_v1: [],
    nutrition_targets_v1: [{ athlete_id: A, effective_from: today, water_ml: waterMl, created_at: '2026-12-01T00:00:00Z' }] } })
  const dom = hostFixture(), root = createRoot(dom.host), storage = memoryStorage()
  if (lokal) storage.setItem(`entropi2:water-goal:v1:${encodeURIComponent(A)}`, JSON.stringify({ schema: 'entropi2-water-goal/v1', athleteId: A, ml: lokal }))
  dom.globals({ localStorage: storage })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(WaterDayLog, { enabled: true, athleteId: A, date: today, client: f.client, u7DayData: true, storage, compact })); for (let i = 0; i < 8; i++) await tick() })
  const glas = () => all(dom.host, 'button').find(n => n.getAttribute('data-water-glass-tap') === '')
  const tryk = async () => act(async () => { propsOf(glas()).onClick(); for (let i = 0; i < 4; i++) await tick() })
  const drik = async () => act(async () => { propsOf(all(dom.host, 'button').find(n => n.getAttribute('aria-label') === 'Drukket 250 ml vand')).onClick(); for (let i = 0; i < 4; i++) await tick() })
  const fill = () => all(dom.host, 'svg')[0]?.getAttribute('data-water-fill')
  return { dom, tryk, drik, fill }
}

for (const skaev of [100, 12000, 'tekst']) {
  test(`servermål ${skaev}: ét glas giver ikke "Mål nået" og intet NaN; glasset fyldes som uden mål`, async t => {
    const r = await vis(t, skaev)
    await r.tryk()
    assert.doesNotMatch(r.dom.host.textContent, /Mål nået/)
    assert.doesNotMatch(r.dom.host.textContent, /NaN/)
    assert.match(r.dom.host.textContent, /Du har drukket 250 ml/)
    assert.equal(r.fill(), '13', '250 af standardglassets 2.000 ml')
  })

  test(`servermål ${skaev} i Kost i dag: linjen viser ikke målet`, async t => {
    const r = await vis(t, skaev, { compact: true })
    await r.drik()
    const linje = all(r.dom.host, '[data-water-compact]')[0].textContent
    assert.match(linje, /250 ml/)
    assert.doesNotMatch(linje, / af /)
    assert.doesNotMatch(linje, /NaN/)
  })
}

test('skævt servermål: telefonens eget mål gælder, som uden servermål', async t => {
  const r = await vis(t, 100, { lokal: 2000 })
  await r.tryk()
  assert.match(r.dom.host.textContent, /250 af 2\.000 ml/)
  assert.doesNotMatch(r.dom.host.textContent, /Mål nået/)
})

test('gyldigt servermål bruges stadig', async t => {
  const r = await vis(t, 3000)
  await r.tryk()
  assert.match(r.dom.host.textContent, /250 af 3\.000 ml/)
})

test('gyldigt servermål bruges stadig i Kost i dag', async t => {
  const c = await vis(t, 3000, { compact: true })
  assert.match(all(c.dom.host, '[data-water-compact]')[0].textContent, /af 3\.000 ml/)
})
