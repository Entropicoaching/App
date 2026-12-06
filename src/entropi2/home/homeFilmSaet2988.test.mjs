import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mount } from '../../athlete/trainingFullscreenFake.mjs'
import { syntheticDom } from '../session/sessionSyntheticDom.mjs'
import { saveSessionSet } from '../session/sessionSetSave.mjs'

// Shallow synthetic hook scheduling only. The actual wrapper, Home, bridge and
// default dynamic renderer all execute; this is supplementary to genuine React.
const host = new URL('../../athlete/trainingFullscreenFake.mjs', import.meta.url).href
const wrapper = new URL('./HomeSession.mjs', import.meta.url).href
const scheduled = 'data:text/javascript,' + encodeURIComponent(`
  export * from ${JSON.stringify(host)};
  import { useRef } from ${JSON.stringify(host)};
  const refs = new Set(); let queue = [];
  export function useEffect(run, deps) {
    const ref = useRef(null); refs.add(ref);
    if (!ref.current || !deps || deps.some((d, i) => !Object.is(d, ref.current.deps[i])))
      queue.push(() => { ref.current?.cleanup?.(); ref.current = { deps, cleanup: run() }; });
  }
  export function flushEffects() { const work = queue; queue = []; work.forEach(run => run()); }
  export function cleanupEffects() { refs.forEach(ref => ref.current?.cleanup?.()); refs.clear(); queue = []; }
`)
// AthleteHome now memoizes its record snapshot; the shallow fake host has no useMemo.
const hostPlus = 'data:text/javascript,' + encodeURIComponent(`
  export * from ${JSON.stringify(host)};
  export function useMemo(compute) { return compute(); }
`)
let imports = 0
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react') return { shortCircuit: true, url: context.parentURL === wrapper ? scheduled : context.parentURL?.endsWith('/AthleteHome.mjs') ? hostPlus : host }
    return next(specifier, context)
} })
test.after(() => hooks.deregister())
const { flushEffects, cleanupEffects } = await import(scheduled)
const { default: HomeSession } = await import('./HomeSession.mjs')
const { default: Home } = await import('./AthleteHome.mjs')
const week = { id: 'synthetic-w', athlete_id: 'synthetic-a', week_number: 1, start_date: '2026-11-02',
  sessions: [{ id: 'synthetic-s', exercises: [{ id: 'synthetic-e', name: 'Syntetisk løft', sets: 2, reps: 5, recommended_weight: 40 }] }] }
const props = () => ({ enabled: true, athlete: { id: 'synthetic-a' }, allWeeks: [week], currentWeek: week,
  now: new Date('2026-11-03T12:00:00Z'), exerciseLogs: [], storage: null,
  onLogSet() { assert.fail('opening must not log') }, setLogInputs() {}, parsePlannedRpe() {} })
const child = view => view.nodes(n => n.type === Home)[0]


// Ordre 2988: "Film sættet" i passet lukker passet; når videocoachen lukker, står atleten i samme pas igen.
function fakeBrowser() {
  let dialog = false, watcher = null
  const doc = { body: {}, querySelector: s => (dialog && /VideoCoach/.test(s) ? {} : null) }
  class Observer { constructor(fn) { this.fn = fn; watcher = this } observe() {} disconnect() { if (watcher === this) watcher = null } }
  const set = value => { dialog = value; watcher?.fn() }
  return { doc, Observer, open: () => set(true), close: () => set(false), watching: () => watcher !== null }
}

test('Film sættet lukker passet og åbner samme pas igen, når videocoachen lukker', async t => {
  const dom = syntheticDom(), browser = fakeBrowser()
  const saved = Object.fromEntries(['document', 'MutationObserver'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  Object.defineProperty(globalThis, 'document', { configurable: true, value: browser.doc })
  Object.defineProperty(globalThis, 'MutationObserver', { configurable: true, value: browser.Observer })
  let filmed = 0
  const view = mount(HomeSession, { ...props(), onFilmSet() { filmed++; browser.open() } })
  t.after(() => {
    cleanupEffects(); view.unmount()
    for (const [k, d] of Object.entries(saved)) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k]
  })
  child(view).props.sessionRootRef.current = dom.root; flushEffects()
  assert.equal(await child(view).props.onStartSession('synthetic-s', 'synthetic-w'), true)
  view.render(); flushEffects()
  const film = () => dom.root.querySelectorAll('button').find(b => b.textContent === 'Film sættet')
  assert.ok(dom.root.querySelector('dialog').open, 'passet er åbent')
  film().fire('click')
  assert.equal(filmed, 1)
  assert.ok(!dom.root.querySelector('dialog')?.open, 'passet lukkes, mens videocoachen er åben')
  browser.close()
  assert.ok(dom.root.querySelector('dialog').open, 'samme pas står åbent igen, når videocoachen lukker')
  assert.ok(film(), 'og sættet kan filmes igen')
  assert.equal(browser.watching(), false, 'engangssignalet er brugt')
})

test('uden Film sættet åbner et lukket pas ikke af sig selv', async t => {
  const dom = syntheticDom(), browser = fakeBrowser()
  const saved = Object.fromEntries(['document', 'MutationObserver'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  Object.defineProperty(globalThis, 'document', { configurable: true, value: browser.doc })
  Object.defineProperty(globalThis, 'MutationObserver', { configurable: true, value: browser.Observer })
  const view = mount(HomeSession, { ...props(), onFilmSet() { browser.open() } })
  t.after(() => {
    cleanupEffects(); view.unmount()
    for (const [k, d] of Object.entries(saved)) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k]
  })
  child(view).props.sessionRootRef.current = dom.root; flushEffects()
  assert.equal(await child(view).props.onStartSession('synthetic-s', 'synthetic-w'), true)
  view.render(); flushEffects()
  dom.root.querySelectorAll('button').find(b => b.textContent === 'Luk pas')?.fire('click')
  browser.open(); browser.close()
  assert.ok(!dom.root.querySelector('dialog')?.open)
})
