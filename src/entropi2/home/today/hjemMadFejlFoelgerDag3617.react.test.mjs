import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument } from '../../onboarding/firstVisitDom.mjs'

// Ordre 3617 (3590 TJEK): madpostens fejlbesked hører til den atlet og dag, den kom fra. Syntetiske data, ingen netværk.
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
const A = '30000000-0000-4000-8000-000000003617'
const B = '30000000-0000-4000-8000-000000003618'
const tick = () => act(async () => new Promise(r => setTimeout(r, 0)))

for (const [navn, fejl] of [['fejlsvar', async () => ({ status: 'error' })], ['afvist læsning', async () => { throw new Error('syntetisk') }]]) {
  for (const [skift, next] of [['dagsskift', { id: A, day: '2026-11-26' }], ['atletskift', { id: B, day: '2026-11-25' }]]) {
    test(`3617: fejl ved ${navn} står ikke efter ${skift}`, gate, async () => {
      const doc = createDocument(), host = doc.createElement('div')
      const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
      Object.defineProperty(globalThis, 'window', { configurable: true, value: doc.defaultView })
      globalThis.IS_REACT_ACT_ENVIRONMENT = true
      const root = createRoot(host)
      let kald = 0
      const readMeals = () => (++kald === 1 ? fejl() : new Promise(() => {}))
      const render = (id, today) => act(async () => root.render(h(TodayCard, { athlete: { id }, today, setTab() {}, u5ReadMeals: readMeals })))
      try {
        await render(A, '2026-11-25'); await tick()
        assert.match(host.textContent, /Mad kunne ikke hentes/)
        await render(next.id, next.day); await tick()
        assert.equal(kald, 2)
        assert.doesNotMatch(host.textContent, /kunne ikke hentes/)
      } finally {
        await act(async () => root.unmount())
        if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else delete globalThis.window
      }
    })
  }
}
