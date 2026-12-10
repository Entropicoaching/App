import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { calendarDay } from '../../calendarDate.js'
import { fakeBackend, memoryStorage } from './fakeBackend.fixture.mjs'
import { hostFixture, propsOf } from '../nutrition/diaryTemplate.fixture.mjs'
import WaterDayLog from '../kostplan/atlet/WaterDayLog.mjs'

// 3545: kan telefonens vandpost for i dag ikke læses (ødelagt post), må et tryk ikke overskrive
// dagens vand i databasen (fra en anden enhed) med telefonens lille total. Kun syntetiske data.
const A = 'atlet-syntetisk-3545'
const enc = encodeURIComponent(A)
const DAILY = 'tracking_daily_v1'
const tick = () => new Promise(resolve => setImmediate(resolve))
const moved = { [`entropi2:u7-flyttet:v1:${enc}`]: '2026-12-01' }

async function mount({ client, storage, compact }) {
  const today = calendarDay()
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: storage })
  const settle = async (n = 12) => { for (let i = 0; i < n; i++) await tick() }
  await act(async () => { root.render(h(WaterDayLog, { enabled: true, athleteId: A, date: today, client, u7DayData: true, compact })); await settle() })
  const tap = async ml => {
    const knap = [...dom.host.querySelectorAll('button')].find(n => n.getAttribute('aria-label') === `Drukket ${ml} ml vand`)
    assert.ok(knap, `knap til ${ml} ml findes`)
    await act(async () => { propsOf(knap).onClick({ preventDefault() {} }); await settle() })
  }
  const close = async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() }
  return { dom, tap, close }
}

for (const compact of [true, false]) {
  test(`3545: ulæselig post på telefonen; et tryk lægges oven i databasens 1.500 ml (${compact ? 'Kost i dag' : 'Uge'})`, async () => {
    const today = calendarDay()
    const f = fakeBackend({ tables: { [DAILY]: [{ athlete_id: A, logged_date: today, water_ml: 1500 }], nutrition_targets_v1: [] } })
    const storage = memoryStorage({ ...moved, [`entropi2:water-intake:v1:${enc}:${today}`]: '{"schema":"ødelagt' })
    const v = await mount({ client: f.client, storage, compact })
    try {
      await v.tap(250)
      assert.equal(f.db[DAILY][0].water_ml, 1750)
      assert.match(v.dom.host.textContent, /1\.750/)
    } finally { await v.close() }
  })
}
