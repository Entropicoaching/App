// Ordre 3791: dagens eneste pas ligger i går efter midnat; Hjem siger "Dagen er skiftet" også uden næste pas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, elements, click } from '../onboarding/firstVisitDom.mjs'

let h, act, createRoot, Home, missing = false
try {
  ;({ createElement: h, act } = await import('react'))
  ;({ createRoot } = await import('react-dom/client'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || !/Cannot find package '(react|react-dom)'/.test(error.message)) throw error
  missing = true
}
if (!missing) ({ default: Home } = await import('./AthleteHome.mjs'))
const gate = { skip: missing ? 'Pinned copy lacks React/react-dom; genuine React required at Dhurva merge.' : false }
const athlete = { id: 'synthetic-athlete', name: 'Testfornavn' }
const session = (id, weekday) => ({ id, weekday, exercises: [{ id: `${id}-e`, name: 'Syntetisk A', sets: 3, reps: 5 }] })
const foerMidnat = new Date('2026-12-09T23:59:50+01:00')
const efterMidnat = new Date('2026-12-10T00:00:10+01:00')

async function trykStart(sessions) {
  const week = { id: 'synthetic-week', athlete_id: athlete.id, week_number: 1, start_date: '2026-12-07', sessions }
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const priorAct = Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT')
  const doc = createDocument(), createElement = doc.createElement, started = []
  doc.createElement = tag => {
    const el = createElement(tag)
    if (tag === 'select') Object.defineProperty(el, 'options', { get: () => el.children.filter(n => n.tagName === 'OPTION') })
    return el
  }
  const host = doc.createElement('div')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: doc.defaultView })
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true })
  const root = createRoot(host)
  let nu = foerMidnat
  try {
    await act(async () => root.render(h(Home, { enabled: true, athlete, allWeeks: [week], currentWeek: week,
      exerciseLogs: [], storage: null, getNow: () => nu, setTab() {}, onStartSession: (...a) => { started.push(a) } })))
    nu = efterMidnat
    await act(async () => { click(host, 'Start dagens pas') })
    const text = elements(host).map(n => n.textContent).join('|')
    const linjer = elements(host).filter(n => n.getAttribute?.('data-dag-skiftet') !== null && n.getAttribute?.('data-dag-skiftet') !== undefined)
    return { started, linjer, text }
  } finally {
    await act(async () => root.unmount())
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else delete globalThis.window
    if (priorAct) Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', priorAct); else delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
}

test('3791: et pas i går og intet næste: Hjem siger, at dagen er skiftet', gate, async () => {
  const r = await trykStart([session('ons', 2)])
  assert.deepEqual(r.started, [])
  assert.equal(r.linjer.length, 1)
  assert.match(r.linjer[0].textContent, /Dagen er skiftet, og Hjem er opdateret/)
  assert.doesNotMatch(r.text, /Start dagens pas|Start næste pas/)
})

test('3791: pas både i dag og næste dag: uændret, Start står og linjen står kun én gang', gate, async () => {
  const r = await trykStart([session('ons', 2), session('tor', 3)])
  assert.deepEqual(r.started, [])
  assert.equal(r.linjer.length, 1)
  assert.match(r.text, /Start dagens pas/)
})
