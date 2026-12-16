// Ordre 4257: coachens tal hentes på alle coachskærme (fokus, synlighed og hvert 60. sekund), ikke kun på forsiden og
// i indbakken. Faktisk useDashboardEffekter; React-effekterne og browserens timere og lyttere er syntetiske.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { install } from './coachFourWeeksLoader.mjs'
install()
const { useDashboardEffekter } = await import('./useDashboardEffekter.js')
const fake = await import('./coachFourWeeksFake.mjs')
// Kaldes som almindelig funktion med syntetiske effekter, ikke som React-hook.
const runEffects = useDashboardEffekter

function browser() {
  const timers = [], listeners = []
  const old = { window: globalThis.window, document: globalThis.document }
  const add = (type, fn) => listeners.push({ type, fn, removed: false })
  const remove = (type, fn) => { const l = listeners.find(x => x.fn === fn && !x.removed); if (l) l.removed = true }
  globalThis.window = { addEventListener: add, removeEventListener: remove,
    setInterval: (fn, ms) => { timers.push({ fn, ms, cleared: false }); return timers.length - 1 },
    clearInterval: id => { if (timers[id]) timers[id].cleared = true } }
  globalThis.document = { visibilityState: 'visible', addEventListener: add, removeEventListener: remove }
  return { timers, listeners, restore() { globalThis.window = old.window; globalThis.document = old.document } }
}
function render(props) {
  fake.effects.length = 0
  const calls = []
  runEffects({ activeTab: 'oversigt', athletes: [{ id: 'syn-a' }], selectedAthlete: null, loading: false, loadError: false,
    fetchCalendarWeeks() {}, fetchCalendarProgress() {}, refreshCoachInbox: valg => calls.push(valg ?? null), ...props })
  return { calls, effect: fake.effects.find(e => e.fn.toString().includes('refreshCoachInbox({ hvisFrisk: true })')) }
}

test('4257: Kalender, profil, bibliotek og tjekliste henter coachens tal ved fokus, synlighed og hvert minut', () => {
  for (const view of ['calendar', 'profile', 'library', 'friday-checklist', 'list', 'inbox']) {
    const b = browser()
    try {
      const r = render({ view, selectedAthlete: view === 'profile' ? { id: 'syn-a' } : null })
      const cleanup = r.effect.fn()
      assert.equal(typeof cleanup, 'function', view)
      assert.deepEqual(r.calls, [{ hvisFrisk: true }], view)
      assert.deepEqual(b.listeners.map(l => l.type).sort(), ['focus', 'visibilitychange'], view)
      assert.deepEqual(b.timers.map(t => t.ms), [60 * 1000], view)
      b.listeners.find(l => l.type === 'focus').fn()
      b.timers[0].fn()
      assert.equal(r.calls.length, 3, view)
      cleanup()
      assert.ok(b.listeners.every(l => l.removed) && b.timers.every(t => t.cleared), view)
    } finally { b.restore() }
  }
})

test('4257: intet hentes, mens atletlisten indlæses eller fejler', () => {
  for (const props of [{ loading: true }, { loadError: true }]) {
    const b = browser()
    try {
      const r = render({ view: 'calendar', ...props })
      assert.equal(r.effect.fn(), undefined)
      assert.deepEqual(r.calls, [])
      assert.equal(b.listeners.length + b.timers.length, 0)
    } finally { b.restore() }
  }
})

test('4257: coachens tal og ikon nulstilles kun ved skift af coach, ikke når readContext er tom under en læsning', () => {
  const source = readFileSync(new URL('../entropi2/coach/CoachScreen.mjs', import.meta.url), 'utf8')
  // 4249: 4287 flyttede nulstillingen ud af oprydningen (sideskift må ikke tømme ikonet); reglen er stadig kun ved skift af coach.
  assert.match(source, /if \(id !== null && talCoachId !== null && talCoachId !== id\) nulstilIndbakkeTal\(\)/)
  assert.match(source, /\}, \[props\.session\?\.user\?\.id \?\? props\.readContext\?\.coachId\]\)/)
  assert.doesNotMatch(source, /useEffect\(\(\) => \(\) => nulstilIndbakkeTal\(\)/)
})
