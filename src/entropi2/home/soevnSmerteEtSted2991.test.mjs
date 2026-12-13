// Ordre 2991 (Marc 6. dec.: "vi effektivisere hvordan atleten bruger appen"): søvnkvalitet og smerte tastes ét sted,
// i dagsformens kort "I dag", ikke under Mere i dag. Samme kolonner i tracking_daily_v1; ugens check-in får smerten som forslag.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, elements } from '../onboarding/firstVisitDom.mjs'
import { fakeBackend, memoryStorage } from '../u7/fakeBackend.fixture.mjs'
import { checkinForslag } from './checkinAabnerSelv.mjs'

let h, act, createRoot, Home, missing = false
try {
  ;({ createElement: h, act } = await import('react'))
  ;({ createRoot } = await import('react-dom/client'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || !/Cannot find package '(react|react-dom)'/.test(error.message)) throw error
  missing = true
}
if (!missing) ({ default: Home } = await import('./AthleteHome.mjs'))
const gate = { skip: missing ? 'Kræver ægte React.' : false }
const A = 'synthetic-2991'
const TODAY = '2026-11-04'
const week = { id: 'synthetic-week-2991', athlete_id: A, start_date: '2026-11-02', week_number: 1,
  sessions: [{ id: 'synthetic-session-2991', title: 'Pas', weekday: 2, exercises: [{ id: 'synthetic-ex-2991', name: 'Squat', sets: 1 }] }] }
const props = extra => ({ enabled: true, athlete: { id: A, name: 'Syntetisk' }, now: new Date(`${TODAY}T12:00:00Z`),
  allWeeks: [week], currentWeek: week, exerciseLogs: [], storage: memoryStorage(), onStartSession() {}, setLogInputs() {},
  weightInput: '', setWeightInput() {}, logWeight() {}, readinessInput: {}, setReadinessInput() {}, saveReadiness() {},
  u5ReadMeals: async () => ({ status: 'ready', today: 0, yesterday: [], todayNames: [] }), u5ReadLastWeights: async () => ({}),
  checkinSend: false, u8Push: false, ...extra })

const tick = () => new Promise(r => setTimeout(r, 0))
async function mount(node) {
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const priorAct = Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT')
  const doc = createDocument(), createElement = doc.createElement
  doc.createElement = tag => {
    const el = createElement(tag)
    if (tag === 'select') Object.defineProperty(el, 'options', { get: () => el.children.filter(n => n.tagName === 'OPTION') })
    return el
  }
  const host = doc.createElement('div')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: doc.defaultView })
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true })
  const root = createRoot(host)
  await act(async () => { root.render(node); for (let i = 0; i < 30; i++) await tick() })
  return { host, nodes: () => elements(host), async done() {
    await act(async () => root.unmount())
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else delete globalThis.window
    if (priorAct) Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', priorAct); else delete globalThis.IS_REACT_ACT_ENVIRONMENT
  } }
}
const byAttr = (m, name) => m.nodes().filter(n => n.getAttribute(name) !== null)
const inside = (outer, node) => !!outer && elements(outer).includes(node)
async function tapLabel(m, label) {
  const target = m.nodes().find(n => n.tagName === 'BUTTON' && n.getAttribute('aria-label') === label)
  if (!target || target.disabled) throw Error(`Mangler knap: ${label}`)
  const event = { type: 'click', target, button: 0, bubbles: true, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true }, stopPropagation() {} }
  await act(async () => { m.host.events.get('click:capture')?.(event); m.host.events.get('click:bubble')(event); for (let i = 0; i < 10; i++) await tick() })
}

test('2991: søvn og smerte står ét sted, under dagsformens log, ikke under Mere i dag', gate, async () => {
  const f = fakeBackend({ tables: { tracking_daily_v1: [{ athlete_id: A, logged_date: TODAY, sleep_quality: 3, pain: 5, pain_location: null }], nutrition_targets_v1: [] } })
  const m = await mount(h(Home, props({ u5Client: f.client })))
  try {
    const feeling = byAttr(m, 'data-u7-day-feeling')
    assert.equal(feeling.length, 1, 'søvn og smerte skal stå præcis ét sted')
    // Ordre 4012: blokken står lige efter dagsformens log (QuickLogs), uden for kortet I dag.
    const all = m.nodes()
    assert.ok(!inside(byAttr(m, 'data-u5-today')[0], feeling[0]), 'søvn og smerte står som egen blok under dagsformen')
    assert.ok(all.indexOf(byAttr(m, 'data-home-quick-logs')[0]) < all.indexOf(feeling[0]), 'søvn og smerte kommer efter dagsformens log')
    assert.ok(!inside(byAttr(m, 'data-home-mere')[0], feeling[0]), 'søvn og smerte står ikke under Mere i dag')
    // Værdien fra i dag vises, og ét tryk gemmer i de samme kolonner som før.
    const pressed = label => m.nodes().find(n => n.getAttribute('aria-label') === label)?.getAttribute('aria-pressed')
    assert.equal(pressed('Søvnkvalitet 3'), 'true')
    assert.equal(pressed('Smerte 5'), 'true')
    await tapLabel(m, 'Smerte 7')
    await tapLabel(m, 'Søvnkvalitet 4')
    assert.deepEqual(f.db.tracking_daily_v1, [{ athlete_id: A, logged_date: TODAY, sleep_quality: 4, pain: 7, pain_location: null }])
  } finally { await m.done() }
})

test('2991: uden kortet I dag (u5 slået fra) står søvn og smerte stadig ét sted, under Mere i dag', gate, async () => {
  const f = fakeBackend({ tables: { tracking_daily_v1: [], nutrition_targets_v1: [] } })
  const m = await mount(h(Home, props({ u5Client: f.client, u5Today: false })))
  try {
    const feeling = byAttr(m, 'data-u7-day-feeling')
    assert.equal(feeling.length, 1)
    assert.ok(inside(byAttr(m, 'data-home-mere')[0], feeling[0]))
  } finally { await m.done() }
})

test('2991: u7 slået fra viser ingen søvn og smerte', gate, async () => {
  const f = fakeBackend({ tables: { tracking_daily_v1: [], nutrition_targets_v1: [] } })
  const m = await mount(h(Home, props({ u5Client: f.client, u7DayData: false })))
  try { assert.equal(byAttr(m, 'data-u7-day-feeling').length, 0) } finally { await m.done() }
})

test('2991: ugens check-in foreslår ugens højeste smerte fra dagsformen', () => {
  const daily = [
    { athlete_id: A, logged_date: '2026-11-01', pain: 9 },
    { athlete_id: A, logged_date: '2026-11-02', pain: 2 },
    { athlete_id: A, logged_date: '2026-11-03', pain: 6 },
    { athlete_id: A, logged_date: '2026-11-04', sleep_quality: 4 },
  ]
  const forslag = checkinForslag({ uge: null, readiness: null, weekStart: '2026-11-02', daily })
  assert.equal(forslag.draft.pain, '6')
  assert.deepEqual(forslag.facts, ['Smerte: højest 6/10 (2 dage i dagsformen)'])
  assert.equal(checkinForslag({ uge: null, readiness: null, weekStart: '2026-11-02', daily: [] }).draft.pain, undefined)
  assert.equal(checkinForslag({ uge: null, readiness: null, weekStart: '2026-11-02' }).draft.pain, undefined)
})
