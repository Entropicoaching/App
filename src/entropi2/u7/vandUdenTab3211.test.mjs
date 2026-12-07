import test from 'node:test'
import assert from 'node:assert/strict'
import { calendarDay } from '../../calendarDate.js'
import { saveDaily } from './dayData.mjs'
import { fakeBackend, memoryStorage } from './fakeBackend.fixture.mjs'

// 3211 (F3181 F11): vandtryk må ikke tabe vand ved hurtige tryk, omvendte svar, to enheder
// eller net, der forsvinder og kommer igen. Kun syntetiske id'er og data.
const A = 'atlet-syntetisk-3211'
const enc = encodeURIComponent(A)
const DAILY = 'tracking_daily_v1'

// Skrivninger (update og insert) holdes tilbage, til prøven slipper dem; så kan svarene komme i
// omvendt rækkefølge. Læsninger går igennem med det samme.
function heldBackend(options) {
  const f = fakeBackend(options), held = []
  const from = f.client.from.bind(f.client)
  const client = {
    from(table) {
      const b = from(table), then = b.then
      let write = false
      const update = b.update, insert = b.insert
      b.update = payload => (write = true, update(payload))
      b.insert = payload => (write = true, insert(payload))
      b.then = (resolve, reject) => write
        ? new Promise(go => held.push(go)).then(() => then(resolve, reject))
        : then(resolve, reject)
      return b
    },
  }
  return { ...f, client, held }
}
const tick = () => new Promise(resolve => setImmediate(resolve))
// Slip de ventende skrivninger, nyeste først, indtil ingen venter.
async function releaseNewestFirst(held) {
  for (let round = 0; round < 50; round++) {
    for (let i = 0; i < 10; i++) await tick()
    if (!held.length) return
    const waiting = held.splice(0)
    for (const go of waiting.reverse()) { go(); for (let i = 0; i < 5; i++) await tick() }
  }
  throw new Error('skrivninger blev ved med at vente')
}

test('3211: to hurtige gemninger af dagens total med omvendt svarrækkefølge ender på den nyeste', async () => {
  const day = '2026-12-07'
  const f = heldBackend({ tables: { [DAILY]: [{ athlete_id: A, logged_date: day, water_ml: 0 }] } })
  const first = saveDaily({ client: f.client, athleteId: A, date: day, patch: { water_ml: 250 } })
  const second = saveDaily({ client: f.client, athleteId: A, date: day, patch: { water_ml: 500 } })
  await releaseNewestFirst(f.held)
  assert.deepEqual(await Promise.all([first, second]), ['saved', 'saved'])
  assert.equal(f.db[DAILY][0].water_ml, 500)
})

test('3211: køen er pr. dag; en anden dag venter ikke på den første', async () => {
  const f = heldBackend({ tables: { [DAILY]: [] } })
  void saveDaily({ client: f.client, athleteId: A, date: '2026-12-06', patch: { water_ml: 250 } })
  const other = saveDaily({ client: f.client, athleteId: A, date: '2026-12-07', patch: { water_ml: 500 } })
  for (let i = 0; i < 10; i++) await tick()
  assert.equal(f.held.length, 2)
  await releaseNewestFirst(f.held)
  assert.equal(await other, 'saved')
})

let React, act, createRoot, hostFixture, propsOf, missingReact = false
try {
  React = await import('react'); ({ act } = React)
  ;({ createRoot } = await import('react-dom/client'))
  ;({ hostFixture, propsOf } = await import('../nutrition/diaryTemplate.fixture.mjs'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
  missingReact = true
}
const gate = { skip: missingReact ? 'Kræver ægte React.' : false }
const moved = { [`entropi2:u7-flyttet:v1:${enc}`]: '2026-12-01' }
const waterDay = (date, ...ml) => JSON.stringify({ schema: 'entropi2-water-day/v1', athleteId: A, date,
  entries: ml.map((m, i) => ({ id: i + 1, ml: m, at: `${date}T0${i + 7}:00:00.000Z` })) })

async function mount({ client, storage, compact = true }) {
  const { default: WaterDayLog } = await import('../kostplan/atlet/WaterDayLog.mjs')
  const today = calendarDay()
  const dom = hostFixture(), root = createRoot(dom.host)
  // Prøvens vindue har ingen hændelser; online-hændelsen kommer fra et EventTarget.
  const events = new EventTarget(), win = Object.create(globalThis.window)
  for (const name of ['addEventListener', 'removeEventListener', 'dispatchEvent']) win[name] = events[name].bind(events)
  dom.globals({ localStorage: storage, window: win })
  const settle = async (n = 12) => { for (let i = 0; i < n; i++) await tick() }
  await act(async () => { root.render(React.createElement(WaterDayLog, { enabled: true, athleteId: A, date: today, client, u7DayData: true, compact })); await settle() })
  const tap = async ml => {
    const knap = [...dom.host.querySelectorAll('button')].find(n => n.getAttribute('aria-label') === `Drukket ${ml} ml vand`)
    assert.ok(knap, `knap til ${ml} ml findes`)
    await act(async () => { propsOf(knap).onClick({ preventDefault() {} }) })
  }
  const close = async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() }
  return { dom, today, tap, settle: () => act(settle), close }
}

test('3211: tre hurtige tryk med omvendt svarrækkefølge giver 750 i databasen', gate, async () => {
  const today = calendarDay()
  const f = heldBackend({ tables: { [DAILY]: [{ athlete_id: A, logged_date: today, water_ml: 0 }], nutrition_targets_v1: [] } })
  const v = await mount({ client: f.client, storage: memoryStorage(moved) })
  try {
    await v.tap(250); await v.tap(250); await v.tap(250)
    await act(() => releaseNewestFirst(f.held))
    assert.equal(f.db[DAILY][0].water_ml, 750)
    assert.match(v.dom.host.textContent, /750/)
  } finally { await v.close() }
})

test('3211: anden enheds vand tabes ikke; er serverens total højere, vinder den ved første synk', gate, async () => {
  const today = calendarDay()
  const f = fakeBackend({ tables: { [DAILY]: [{ athlete_id: A, logged_date: today, water_ml: 1000 }], nutrition_targets_v1: [] } })
  const storage = memoryStorage({ ...moved, [`entropi2:water-intake:v1:${enc}:${today}`]: waterDay(today, 250) })
  const v = await mount({ client: f.client, storage })
  try {
    assert.match(v.dom.host.textContent, /1\.000/)
    await v.tap(250)
    await v.settle()
    assert.equal(f.db[DAILY][0].water_ml, 1250)
  } finally { await v.close() }
})

test('3211: er telefonens total højere end serverens, sendes den ved første synk uden nyt tryk', gate, async () => {
  const today = calendarDay()
  const f = fakeBackend({ tables: { [DAILY]: [{ athlete_id: A, logged_date: today, water_ml: 250 }], nutrition_targets_v1: [] } })
  const storage = memoryStorage({ ...moved, [`entropi2:water-intake:v1:${enc}:${today}`]: waterDay(today, 250, 500) })
  const v = await mount({ client: f.client, storage })
  try {
    await v.settle()
    assert.equal(f.db[DAILY][0].water_ml, 750)
    assert.match(v.dom.host.textContent, /750/)
  } finally { await v.close() }
})

test('3211: tryk uden net sendes, når nettet kommer igen, og ved genåbning', gate, async () => {
  const today = calendarDay()
  const f = fakeBackend({ tables: { [DAILY]: [{ athlete_id: A, logged_date: today, water_ml: 0 }], nutrition_targets_v1: [] } })
  let offline = false
  const from = f.client.from.bind(f.client)
  const client = { from(table) {
    const b = from(table), then = b.then
    b.then = (resolve, reject) => offline ? Promise.reject(new TypeError('Failed to fetch')).then(resolve, reject) : then(resolve, reject)
    return b
  } }
  const storage = memoryStorage(moved)
  let v = await mount({ client, storage })
  try {
    offline = true
    await v.tap(250); await v.tap(500)
    await v.settle()
    assert.equal(f.db[DAILY][0].water_ml, 0)
    offline = false
    await act(async () => { globalThis.window.dispatchEvent(new Event('online')) })
    await v.settle()
    assert.equal(f.db[DAILY][0].water_ml, 750)
  } finally { await v.close() }
  // Genåbning: telefonen har mere end serveren; den lokale forskel lægges til.
  offline = true
  v = await mount({ client, storage })
  try {
    await v.tap(250); await v.settle()
  } finally { await v.close() }
  offline = false
  v = await mount({ client, storage })
  try {
    await v.settle()
    assert.equal(f.db[DAILY][0].water_ml, 1000)
  } finally { await v.close() }
})
