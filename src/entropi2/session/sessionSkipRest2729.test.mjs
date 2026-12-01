// Ordre 2729: "Spring resten over (N sæt)" i opsummeringen bruger den eksisterende onSkipExercise.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionController } from './sessionModel.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

function setup({ fail = false, hold = false } = {}) {
  const f = quickSetFixture(), calls = []
  let release
  f.p.onSkipExercise = async ex => {
    calls.push(ex.id)
    if (hold && calls.length === 1) await new Promise(resolve => { release = resolve })
    if (fail) return false
    for (let n = 1; n <= ex.sets; n++) if (!f.p.exerciseLogs.some(l => l.exercise_id === ex.id && l.set_number === n))
      f.p.exerciseLogs.push({ athlete_id: f.p.athleteId, exercise_id: ex.id, set_number: n, skipped: true })
  }
  f.p.onUnskipSet = () => {}
  const c = createSessionController(() => f.p); c.start()
  return { ...f, c, calls, release: () => release?.() }
}
async function logOne(f) {
  const s = f.c.state()
  assert.equal(await f.c.approve(s.key, { weight: '80', reps: '5', rpe: '' }, s.selection.stamp), true)
}

test('summary offers rest skip only after one confirmed set and with sets left', async () => {
  const f = setup()
  f.c.finish()
  assert.equal(f.c.state().skip.showRest, false)
  f.c.resume(); await logOne(f); f.c.finish()
  const s = f.c.state()
  assert.equal(s.summary, true)
  assert.equal(s.skip.showRest, true); assert.equal(s.skip.canRest, true); assert.equal(s.skip.restCount, 3)
  assert.equal(await f.c.skipRest(s.selection.stamp), true)
  assert.deepEqual(f.calls, ['quick-a', 'quick-b'])
  const after = f.c.state()
  assert.equal(after.next, null); assert.equal(after.summary, true); assert.equal(after.skip.showRest, false)
  assert.equal(f.p.exerciseLogs.filter(l => l.skipped).length, 3)
  f.c.dispose()
})

test('rest skip is not offered while the pass is open, in preview or without the callback', async () => {
  const f = setup(); await logOne(f)
  assert.equal(f.c.state().skip.showRest, false)
  assert.equal(await f.c.skipRest(f.c.state().selection.stamp), false)
  f.c.finish(); f.p.readOnly = true
  assert.equal(f.c.state().skip.showRest, false)
  f.p.readOnly = false; delete f.p.onSkipExercise
  assert.equal(f.c.state().skip.showRest, false)
  assert.equal(f.calls.length, 0); f.c.dispose()
})

test('rest skip is locked while writing and shows the skip error on failure', async () => {
  const f = setup({ hold: true }); await logOne(f); f.c.finish()
  const stamp = f.c.state().selection.stamp
  const run = f.c.skipRest(stamp)
  assert.equal(f.c.state().skip.canRest, false); assert.equal(f.c.state().skip.busy, true)
  assert.equal(await f.c.skipRest(stamp), false)
  f.release(); assert.equal(await run, true)

  const g = setup({ fail: true }); await logOne(g); g.c.finish()
  assert.equal(await g.c.skipRest(g.c.state().selection.stamp), false)
  assert.deepEqual(g.calls, ['quick-a'])
  assert.equal(g.c.state().error, 'Handlingen kunne ikke bekræftes. Kontrollér sættene og prøv igen.')
  assert.equal(g.c.state().skip.canRest, true)
  f.c.dispose(); g.c.dispose()
})

test('stale stamp and disposed controller cannot skip the rest', async () => {
  const f = setup(); await logOne(f); f.c.finish()
  assert.equal(await f.c.skipRest('old'), false)
  const stamp = f.c.state().selection.stamp; f.c.dispose()
  assert.equal(await f.c.skipRest(stamp), false)
  assert.equal(f.calls.length, 0)
})
