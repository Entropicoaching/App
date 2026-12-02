import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { writes, resetFake } from '../appRev2Fakes.mjs'

// Ordre 2823: Auto-udfyld skriver samme anbefalede vægt som Program og Dagens pas. De rigtige handlermoduler
// importeres; kun tjenestegrænsen er falsk (som i appTekst1.test.js).
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier) || specifier.endsWith('/progressionState.js')) {
    return { url: new URL('../appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true }
  }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavSaetSkrivning } = await import('./saetSkrivning.js')
const { log2Defaults } = await import('./appLog2.mjs')

const noop = () => {}
const sidste = { weight: 110, reps_completed: 5 }
const forslag = () => ({ weight: 102.5, fromRpe: 7, baseWeight: 100 })
async function autoUdfyld(ex, suggestNextWeight) {
  resetFake()
  const h = lavSaetSkrivning({ athlete: { id: 'a' }, exerciseLogs: [], lastLogByExerciseName: { squat: sidste },
    setPendingSessionAction: noop, setExerciseLogs: noop, fetchExerciseLogs: noop, fetchPastLogs: noop, showFlash: noop,
    allWeeks: [], viewingWeekIdx: 0 })
  await h.autoCompleteSession({ id: 's', exercises: [{ id: 'ex1', name: 'Squat', sets: 2, reps: '5', intensity: 'RPE 8', ...ex }] }, suggestNextWeight)
  return writes.filter(w => w.table === 'exercise_logs' && w.kind === 'insert').flatMap(w => w.payload).map(r => r.weight)
}

test('Auto-udfyld: coachens vægt vinder over forslag og sidste log (ordre 419)', async () => {
  assert.deepEqual(await autoUdfyld({ recommended_weight: 100 }, forslag), [100, 100])
})
test('Auto-udfyld: uden coachvægt er det appens forslag, så sidste log, så 0', async () => {
  assert.deepEqual(await autoUdfyld({ recommended_weight: null }, forslag), [102.5, 102.5])
  assert.deepEqual(await autoUdfyld({ recommended_weight: null }, () => null), [110, 110])
  assert.deepEqual(await autoUdfyld({ recommended_weight: null }), [110, 110])
})

test('log2Defaults: coach, så forslag, så sidste gang, med både last og suggestion', () => {
  const last = { weight: 110, reps: 5 }
  const suggestion = { weight: 102.5 }
  assert.equal(log2Defaults({ reps: '5', recommended_weight: 100 }, last, suggestion).weight, '100')
  assert.equal(log2Defaults({ reps: '5', recommended_weight: null }, last, suggestion).weight, '102.5')
  assert.equal(log2Defaults({ reps: '5', recommended_weight: null }, last, null).weight, '110')
  assert.equal(log2Defaults({ reps: '5' }, null, null).weight, '')
})
