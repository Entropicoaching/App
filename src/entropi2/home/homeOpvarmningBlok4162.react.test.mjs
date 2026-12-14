import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import HomeSession from './HomeSession.mjs'
import { sessionRecordFixture } from '../session/sessionRecordFixture.mjs'
import { sessionReactDocument } from '../session/sessionQuickSetReactDom.mjs'

// Ordre 4162: den rigtige HomeSession giver passet coachens opvarmning som én blok og åbner på første arbejdssæt.
async function render(t, warmupNames) {
  const f = sessionRecordFixture(t), doc = sessionReactDocument(), host = doc.createElement('div')
  const session = f.p.currentWeek.sessions[0]
  session.exercises.unshift(...warmupNames.map((name, i) => ({ id: `warm-${i}`, name, sets: 1, reps: '10' })))
  doc.body.append(host)
  const replacements = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true,
    setTimeout: f.clock.setTimeout, clearTimeout: f.clock.clearTimeout, setInterval() { return 1 }, clearInterval() {} }
  const originals = Object.fromEntries(Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const root = createRoot(host)
  function App() {
    const [, update] = useState(0)
    f.onChange(() => update(n => n + 1))
    return h(HomeSession, { ...f.p, readHomeRecordHistory: async () => ({ status: 'ready', complete: true, athleteId: f.p.athlete.id, rows: [] }),
      readHomeRpeLastTime: async () => false, readCoachWarmupTemplates: async () => [] })
  }
  t.after(async () => {
    await act(async () => root.unmount())
    for (const [key, value] of Object.entries(originals)) {
      if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key]
    }
  })
  await act(async () => { root.render(h(App)); await new Promise(resolve => setImmediate(resolve)) })
  const start = host.querySelectorAll('button').find(b => b.textContent === 'Start dagens pas')
  await act(async () => {
    host.dispatch('click', { type: 'click', target: start, button: 0, bubbles: true, stopPropagation() {} })
    await import('../session/sessionView.mjs')
    await new Promise(resolve => setImmediate(resolve))
  })
  return { f, host }
}

test('ordre 4162: markeret opvarmning står som blok, og passet åbner på Squat', async t => {
  const { host } = await render(t, ['Opvarmning: Cat-cow', 'Opvarmning: Glute bridge'])
  const dialog = host.querySelector('dialog')
  assert.equal(dialog.querySelector('[data-heading]').textContent, 'Squat')
  const block = dialog.querySelector('[data-opvarmning-blok]')
  assert.equal(block.querySelector('summary').textContent, 'Opvarmning (2 øvelser, ca. 2 min)')
})

test('ordre 4162: et program uden markering åbner som i dag på første øvelse', async t => {
  const { host } = await render(t, ['Cat-cow'])
  const dialog = host.querySelector('dialog')
  assert.equal(dialog.querySelector('[data-heading]').textContent, 'Cat-cow')
  assert.equal(dialog.querySelector('[data-opvarmning-blok]'), null)
})
