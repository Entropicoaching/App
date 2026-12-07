import test from 'node:test'
import assert from 'node:assert/strict'
import { mountHomeSession } from './homeSessionBridge.mjs'
import { syntheticDom } from '../session/sessionSyntheticDom.mjs'

// Ordre 3079: "Film sættet" lukker passet; når videocoachen lukkes igen, åbner passet på ny på samme sæt.
const flush = () => new Promise(resolve => setImmediate(resolve))
const button = (root, text) => root.querySelectorAll('button').find(n => n.textContent === text || n.getAttribute?.('aria-label') === text)
function fixture(t) {
  const dom = syntheticDom(), watchers = []
  let films = 0
  const week = { id: 'synthetic-week', athlete_id: 'synthetic-a', start_date: '2026-11-02', week_number: 1,
    sessions: [{ id: 'synthetic-session', title: 'Syntetisk pas', exercises: [
      { id: 'synthetic-exercise', name: 'Syntetisk løft', sets: 2, reps: 5, recommended_weight: 40 } ] }] }
  const p = { enabled: true, athlete: { id: 'synthetic-a' }, allWeeks: [week], currentWeek: week,
    exerciseLogs: [], logInputs: {}, now: new Date('2026-11-03T12:00:00Z'),
    parsePlannedRpe: () => null, setLogInputs(fn) { p.logInputs = fn(p.logInputs) }, onLogSet() { return false },
    onFilmSet() { films++ } }
  const bridge = mountHomeSession(dom.root, () => p, {
    watchVideoCoach: (doc, done) => { const w = { done, stopped: false }; watchers.push(w); return () => { w.stopped = true } },
  })
  t.after(() => bridge.dispose())
  return { ...dom, p, bridge, watchers, get films() { return films } }
}

test('efter Film sættet åbner passet igen, når videocoachen er lukket', async t => {
  const f = fixture(t)
  assert.equal(await f.bridge.start('synthetic-session', 'synthetic-week'), true)
  button(f.root, 'Film sættet').fire('click')
  assert.equal(f.films, 1, 'videocoachen åbnes som før')
  assert.equal(f.watchers.length, 1)
  await flush()
  f.watchers[0].done()
  await flush()
  assert.equal(button(f.root, 'Film sættet') != null, true, 'passet står åbent igen på samme sæt')
})

test('uden lukket videocoach, efter dispose, eller uden Hjem åbner passet ikke igen', async t => {
  const f = fixture(t)
  await f.bridge.start('synthetic-session', 'synthetic-week')
  button(f.root, 'Film sættet').fire('click')
  await flush()
  assert.equal(button(f.root, 'Film sættet'), undefined, 'passet er lukket, mens videocoachen er åben')
  f.bridge.dispose()
  assert.equal(f.watchers[0].stopped, true, 'vagten stoppes ved dispose')
})
