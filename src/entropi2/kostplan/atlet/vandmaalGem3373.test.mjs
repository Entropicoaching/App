import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import WaterDayLog from './WaterDayLog.mjs'
import { appendTarget } from '../../u7/dayData.mjs'
import { calendarDay } from '../../../calendarDate.js'
import { fakeBackend, memoryStorage } from '../../u7/fakeBackend.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 3373 (F30): vandmålet afventer serveren, fejl ses og målet rulles tilbage; anden gem samme dag er update, ikke insert.
// Kun syntetiske data.
const A = 'atlet-syntetisk-3373'
const nøgle = `entropi2:water-goal:v1:${encodeURIComponent(A)}`

test('anden gem samme dag giver update på id, ikke en ny række', async () => {
  const today = calendarDay()
  const f = fakeBackend({ tables: { nutrition_targets_v1: [] } })
  assert.equal(await appendTarget({ client: f.client, athleteId: A, day: today, fields: { water_ml: 2000 } }), 'saved')
  assert.equal(await appendTarget({ client: f.client, athleteId: A, day: today, fields: { water_ml: 2500 } }), 'saved')
  assert.equal(f.db.nutrition_targets_v1.length, 1)
  assert.equal(f.db.nutrition_targets_v1[0].water_ml, 2500)
  assert.deepEqual(f.writes().map(c => c.op), ['insert', 'update'])
})

test('coachens kostmål samme dag rettes aldrig af atletens vandmål', async () => {
  const today = calendarDay()
  const f = fakeBackend({ tables: { nutrition_targets_v1: [{ id: 'c1', athlete_id: A, effective_from: today, kcal: 3000, protein_g: 180, water_ml: 3000, created_at: '2026-12-01T00:00:00Z' }] } })
  assert.equal(await appendTarget({ client: f.client, athleteId: A, day: today, fields: { water_ml: 2500 } }), 'saved')
  assert.equal(f.db.nutrition_targets_v1.length, 2)
  assert.equal(f.db.nutrition_targets_v1[0].water_ml, 3000)
})

test('en fejl fra serveren ses, og målet rulles tilbage på telefonen', async t => {
  const today = calendarDay()
  const f = fakeBackend({ tables: { tracking_daily_v1: [], nutrition_targets_v1: [] } })
  const rå = f.client.from
  f.client.from = table => {
    const b = rå(table)
    if (table === 'nutrition_targets_v1') b.insert = () => ({ then: resolve => resolve({ data: null, error: { code: '42501', message: 'denied' } }) })
    return b
  }
  const dom = hostFixture(), root = createRoot(dom.host), storage = memoryStorage()
  dom.globals({ localStorage: storage })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(WaterDayLog, { enabled: true, athleteId: A, date: today, client: f.client, u7DayData: true, storage, compact: true })); for (let i = 0; i < 8; i++) await tick() })
  await act(async () => { propsOf(all(dom.host, 'button').find(n => n.textContent === 'Sæt mål')).onClick(); await tick() })
  const input = all(dom.host, 'input')[0]
  await act(async () => { propsOf(input).onChange({ currentTarget: { value: '2500' } }); await tick() })
  await act(async () => { propsOf(all(dom.host, 'form')[0]).onSubmit({ preventDefault() {} }); for (let i = 0; i < 8; i++) await tick() })
  assert.match(dom.host.textContent, /Målet blev ikke gemt i din profil/)
  assert.equal(storage.getItem(nøgle), null)
  assert.doesNotMatch(dom.host.textContent, /af 2\.500/)
})
