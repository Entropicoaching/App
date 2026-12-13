// Ordre 4012 (Marc 7. dec.: atleterne er forvirrede over appen): dagsformens formular åbner lige under knappen Udfyld dagsform,
// før søvn- og smerteblokken, og ordet Dagsform står kun én gang som overskrift.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, elements } from '../onboarding/firstVisitDom.mjs'
import { fakeBackend, memoryStorage } from '../u7/fakeBackend.fixture.mjs'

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
const A = 'synthetic-4012'
const TODAY = '2026-11-04'
const week = { id: 'synthetic-week-4012', athlete_id: A, start_date: '2026-11-02', week_number: 1,
  sessions: [{ id: 'synthetic-session-4012', title: 'Pas', weekday: 2, exercises: [{ id: 'synthetic-ex-4012', name: 'Squat', sets: 1 }] }] }
const props = extra => ({ enabled: true, athlete: { id: A, name: 'Syntetisk' }, now: new Date(`${TODAY}T12:00:00Z`), getNow: () => new Date(`${TODAY}T12:00:00Z`),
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

// Udfyld dagsform klikker på den første knap i [data-home-quick-logs] (TodayCard.openFull); mock-DOM'en har ikke document.
async function tapUdfyld(m) {
  assert.ok(m.nodes().some(n => n.tagName === 'BUTTON' && n.textContent === 'Udfyld dagsform'), 'knappen Udfyld dagsform står')
  const target = elements(byAttr(m, 'data-home-quick-logs')[0]).find(n => n.tagName === 'BUTTON')
  if (!target || target.disabled) throw Error('Mangler QuickLogs-knap')
  const event = { type: 'click', target, button: 0, bubbles: true, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true }, stopPropagation() {} }
  await act(async () => { m.host.events.get('click:capture')?.(event); m.host.events.get('click:bubble')(event); for (let i = 0; i < 40; i++) await tick() })
}

test('4012: åben dagsform står før søvn og smerte, og Dagsform er kun én overskrift', gate, async () => {
  const f = fakeBackend({ tables: { tracking_daily_v1: [], nutrition_targets_v1: [] } })
  const m = await mount(h(Home, props({ u5Client: f.client })))
  try {
    await tapUdfyld(m)
    const all = m.nodes()
    // Uden gårsdagens svar åbner det fulde panel (h2 Dagsform); med forslag åbner den hurtige form (data-home-readiness-fast).
    const fast = byAttr(m, 'data-home-readiness-fast')[0] ?? all.find(n => n.tagName === 'H2' && n.textContent === 'Dagsform')
    const feeling = byAttr(m, 'data-u7-day-feeling')[0]
    assert.ok(fast, 'formularen er åben')
    assert.ok(feeling, 'søvn og smerte findes')
    assert.ok(all.indexOf(fast) < all.indexOf(feeling), 'formularen kommer før søvn og smerte')
    const eyebrow = all.slice(all.indexOf(feeling)).find(n => n.tagName === 'P')
    assert.doesNotMatch(eyebrow.textContent ?? '', /Dagsform/)
    const overskrifter = all.filter(n => /^(H1|H2|H3|P)$/.test(n.tagName) && (n.textContent ?? '').trim() === 'Dagsform')
    assert.equal(overskrifter.length, 1, 'Dagsform står kun én gang som overskrift')
  } finally { await m.done() }
})
