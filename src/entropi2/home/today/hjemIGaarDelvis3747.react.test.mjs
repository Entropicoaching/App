import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, click } from '../../onboarding/firstVisitDom.mjs'

// 3747: efter en delvis kopi af i går på Hjem stod "Jeg spiste som i går (3 måltider)" stadig, og et nyt
// tryk kopierede alle tre igen, så de allerede gemte måltider kom to gange. Nu sender et nyt tryk kun resten.
// Ægte React på syntetiske data; ingen netværk.
let React, act, createRoot, TodayCard, missing = false
try {
  React = await import('react'); ({ act } = React)
  ;({ createRoot } = await import('react-dom/client'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || !/Cannot find package '(react|react-dom)'/.test(error.message)) throw error
  missing = true
}
if (!missing) ({ default: TodayCard } = await import('./TodayCard.mjs'))
const gate = { skip: missing ? 'Kræver ægte React.' : false }
const h = (...a) => React.createElement(...a)
const A = '30000000-0000-4000-8000-000000003747'
const today = '2026-11-25', yesterday = '2026-11-24'
const PLAN = ['Morgenmad', 'Frokost', 'Aftensmad']
const meal = (name, kcal, date = yesterday) => ({ athlete_id: A, date, meal: name, kcal, protein: 20, carb: 40, fat: 10 })
const igaar = () => [meal('Havregrød', 400), meal('Kylling og ris', 650), meal('Laks', 700)]

// Syntetisk klient for meal_logs; indsættelse nummer failAt fejler én gang.
function fakeClient(rows, { failAt = -1 } = {}) {
  let next = 0, inserts = 0
  return { rows, from(name) {
    assert.equal(name, 'meal_logs')
    const q = { filters: [], mode: 'select', select() { return q }, eq(k, v) { q.filters.push(r => r[k] === v); return q },
      gte(k, v) { q.filters.push(r => r[k] >= v); return q }, lte(k, v) { q.filters.push(r => r[k] <= v); return q },
      order() { return q }, limit() { return q },
      insert(value) { q.mode = 'insert'; q.value = value; return q }, delete() { q.mode = 'delete'; return q },
      then(ok, bad) {
        let result
        if (q.mode === 'insert') {
          if (inserts++ === failAt) result = { error: { message: 'syntetisk fejl' }, data: null }
          else { const row = { id: `30000000-0000-4000-8000-3${String(++next).padStart(11, '0')}`, ...q.value }; rows.push(row); result = { error: null, data: [{ id: row.id }] } }
        } else if (q.mode === 'delete') {
          const hit = rows.filter(r => q.filters.every(f => f(r)))
          for (const row of hit) rows.splice(rows.indexOf(row), 1)
          result = { error: null, data: hit.map(row => ({ id: row.id })) }
        } else result = { error: null, data: rows.filter(r => q.filters.every(f => f(r))) }
        return Promise.resolve(result).then(ok, bad)
      } }
    return q
  } }
}
const tick = () => act(async () => new Promise(r => setTimeout(r, 0)))
async function mount(props) {
  const doc = createDocument(), host = doc.createElement('div')
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: doc.defaultView })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = createRoot(host)
  await act(async () => root.render(h(TodayCard, { athlete: { id: A }, today, setTab() {}, ...props })))
  await tick()
  return { host, async press(text) { await act(async () => { click(host, text) }); for (let i = 0; i < 6; i++) await tick() },
    async done() {
      await act(async () => root.unmount())
      if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else delete globalThis.window
    } }
}
const todayRows = client => client.rows.filter(row => row.date === today)
const plan = async () => ({ meals: 3, kcal: 1750, names: PLAN })

test('3747: kostklient: nyt tryk efter delvis kopi gemmer kun resten, og Fortryd fjerner hele gruppen', gate, async () => {
  const client = fakeClient(igaar(), { failAt: 1 })
  const m = await mount({ u5Client: client, u5ReadPlan: plan, u5UndoMs: 60000 })
  try {
    await m.press('Jeg spiste som i går (3 måltider)')
    assert.match(m.host.textContent, /1 af 3 måltider blev gemt\./)
    assert.equal(todayRows(client).length, 1)
    assert.doesNotMatch(m.host.textContent, /Jeg spiste som i går \(3 måltider\)/, 'de gemte tilbydes ikke igen')
    await m.press('Jeg spiste som i går (2 måltider)')
    assert.deepEqual(todayRows(client).map(row => row.meal), PLAN, 'hvert planmåltid én gang')
    assert.match(m.host.textContent, /Alt er logget i dag/)
    assert.match(m.host.textContent, /3 måltider fra i går gemt\./)
    await m.press('Fortryd')
    assert.equal(todayRows(client).length, 0)
  } finally { await m.done() }
})
