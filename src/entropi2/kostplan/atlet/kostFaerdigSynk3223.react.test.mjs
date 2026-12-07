import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import KostvaneCheckin from './KostvaneCheckin.mjs'
import { propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import { mealQueueCount, resetMealQueueForTests } from '../../nutrition/maaltidKoe.mjs'

// 3223 (F12 i 3181): "Færdig for i dag" blev sendt til tracking_daily_v1 én gang, svaret blev
// ignoreret, og der kom intet nyt forsøg. Nu lægges en mislykket synk i 3202's kø og sendes
// igen ved online, Prøv igen eller næste åbning; kun hvis den stadig fejler, ses en kort tekst.
const date = '2026-12-07'
const VENTER = /gemt på telefonen og sendes, når der er net/
let n = 0

function fakeServer() {
  const s = { up: false, row: null, writes: 0 }
  s.client = { from(table) {
    assert.equal(table, 'tracking_daily_v1')
    const q = { op: 'select', patch: null }
    const b = {
      select() { return b }, eq() { return b }, gte() { return b }, lte() { return b }, order() { return b }, limit() { return b },
      update(patch) { q.op = 'update'; q.patch = patch; return b },
      insert(row) { q.op = 'insert'; q.patch = row; return b },
      then(resolve, reject) {
        return Promise.resolve().then(() => {
          if (q.op === 'select') return { data: s.row ? [{ ...s.row }] : [], error: null }
          s.writes++
          if (!s.up && !(s.failWrites !== undefined && s.writes > s.failWrites)) return { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } }
          if (q.op === 'update') {
            if (!s.row) return { data: [], error: null }
            s.row = { ...s.row, ...q.patch }; return { data: [{ athlete_id: s.row.athlete_id }], error: null }
          }
          s.row = { ...q.patch }; return { data: null, error: null }
        }).then(resolve, reject)
      },
    }
    return b
  } }
  return s
}

function tracker(athleteId) {
  const state = { loaded: true, athleteId, date, logs: [{ meal: 'Havregrød', kcal: 400, protein: 20, date }], yesterday: [],
    historyRows: [], totals: { kcal: 400, protein: 20 }, targets: {}, undo: null }
  return { subscribe: () => () => {}, snapshot: () => state, log: async () => true }
}

async function mount(t, s, athleteId) {
  const values = new Map()
  const storage = { getItem: key => values.get(key) ?? null, setItem(key, value) { values.set(key, value) },
    removeItem(key) { values.delete(key) }, key: i => [...values.keys()][i] ?? null, get length() { return values.size } }
  const dom = hostFixture(), root = createRoot(dom.host)
  const listeners = {}
  globalThis.window.addEventListener = (type, fn) => { (listeners[type] ??= new Set()).add(fn) }
  globalThis.window.removeEventListener = (type, fn) => { listeners[type]?.delete(fn) }
  dom.globals({ localStorage: storage })
  // Engangsflytningen er allerede sket på denne telefon.
  storage.setItem(`entropi2:u7-flyttet:v1:${encodeURIComponent(athleteId)}`, date)
  const ctx = { root }
  t.after(async () => { try { await act(async () => { ctx.root.unmount(); await tick() }) } finally { dom.restore() } })
  const render = () => act(async () => {
    root.render(h(KostvaneCheckin, { tracker: tracker(athleteId), athleteId, date, storage, client: s.client, u7DayData: true }))
    for (let i = 0; i < 12; i++) await tick()
  })
  await render()
  const online = () => act(async () => { for (const fn of listeners.online ?? []) fn(); for (let i = 0; i < 12; i++) await tick() })
  const queued = () => JSON.parse(storage.getItem('entropi_offline_meals:' + athleteId) ?? '[]')
  return Object.assign(ctx, { dom, storage, online, queued, render })
}
const tryk = node => act(async () => { await propsOf(node).onClick(); for (let i = 0; i < 12; i++) await tick() })

test('3223 færdig uden net: ligger i køen med kort tekst, og online sender den, så coachen ser den', async t => {
  resetMealQueueForTests()
  const athleteId = 'a-3223-' + ++n, s = fakeServer(), r = await mount(t, s, athleteId)
  await tryk(button(r.dom.host, 'Færdig for i dag'))
  assert.equal(s.row, null)
  assert.ok(s.writes >= 2, 'der prøves igen én gang, før teksten vises')
  assert.equal(r.queued().filter(item => item.kind === 'kost_done' && item.date === date).length, 1)
  assert.equal(mealQueueCount(athleteId), 0, 'et færdigmærke tælles ikke som et måltid i køen')
  assert.match(r.dom.host.textContent, VENTER)
  s.up = true
  await r.online()
  assert.ok(s.row?.kost_done_at, 'færdig for i dag ligger nu på serveren')
  assert.equal(r.queued().length, 0)
  assert.doesNotMatch(r.dom.host.textContent, VENTER)
})

test('3223 kort netudfald: andet forsøg lykkes straks, og atleten ser ingen tekst', async t => {
  resetMealQueueForTests()
  const athleteId = 'a-3223-' + ++n, s = fakeServer(), r = await mount(t, s, athleteId)
  // Første skrivning fejler, derefter er nettet tilbage.
  s.failWrites = 1
  await tryk(button(r.dom.host, 'Færdig for i dag'))
  assert.ok(s.row?.kost_done_at)
  assert.equal(r.queued().length, 0)
  assert.doesNotMatch(r.dom.host.textContent, VENTER)
})

test('3223 næste åbning med net: et færdigmærke i køen sendes og fjernes fra køen', async t => {
  resetMealQueueForTests()
  const athleteId = 'a-3223-' + ++n, s = fakeServer(), r = await mount(t, s, athleteId)
  await tryk(button(r.dom.host, 'Færdig for i dag'))
  assert.equal(r.queued().length, 1)
  await act(async () => { r.root.unmount(); await tick() })
  s.up = true
  r.root = createRoot(r.dom.host)
  await act(async () => {
    r.root.render(h(KostvaneCheckin, { tracker: tracker(athleteId), athleteId, date, storage: r.storage, client: s.client, u7DayData: true }))
    for (let i = 0; i < 12; i++) await tick()
  })
  assert.ok(s.row?.kost_done_at)
  assert.equal(r.queued().length, 0)
  assert.doesNotMatch(r.dom.host.textContent, VENTER)
})
