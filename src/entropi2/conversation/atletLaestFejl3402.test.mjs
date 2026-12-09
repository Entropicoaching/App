// Ordre 3402: atletens auto-læsning af korte coachbeskeder. Fejler første skrivning, skal de ikke prøvede
// beskeder alligevel skrives, når fejlen er væk. Den fejlede venter på tryk (ordre 1707).
import test from 'node:test'
import assert from 'node:assert/strict'
import { laesFuldTekst } from './atletLaestFuldTekst.mjs'

const item = key => ({ kind: 'message', key, unreadAthlete: true,
  value: { id: key, sender_role: 'coach', content: `Syntetisk kort besked ${key}` } })
const state = (error = '') => ({ role: 'athlete', available: true, loaded: true, loading: false, error,
  thread: ['m1', 'm2', 'm3'].map(item) })

function controller(failing) {
  let listener = null
  const calls = []
  return { calls,
    subscribe(fn) { listener = fn; return () => { listener = null } },
    emit(next) { listener(next) },
    async seen(key) { calls.push(key); return !failing.has(key) },
  }
}
const run = async jobs => { while (jobs.length) await jobs.shift()() }

test('fejl på første auto-læsning: de ikke prøvede skrives, når fejlen er væk; den fejlede venter på tryk', async () => {
  const c = controller(new Set(['m1'])), jobs = []
  laesFuldTekst(c, fn => { jobs.push(fn) })
  c.emit(state()); await run(jobs)
  assert.deepEqual(c.calls, ['m1'])
  c.emit(state('Kunne ikke markere som læst.')); await run(jobs)
  assert.deepEqual(c.calls, ['m1'], 'ingen skrivning, mens fejlen står')
  c.emit(state()); await run(jobs)
  assert.deepEqual(c.calls, ['m1', 'm2', 'm3'])
  c.emit(state()); await run(jobs)
  assert.deepEqual(c.calls, ['m1', 'm2', 'm3'], 'hver besked prøves stadig højst én gang af sig selv')
})

test('uden fejl skrives hver besked én gang', async () => {
  const c = controller(new Set()), jobs = []
  laesFuldTekst(c, fn => { jobs.push(fn) })
  c.emit(state()); await run(jobs); c.emit(state()); await run(jobs)
  assert.deepEqual(c.calls, ['m1', 'm2', 'm3'])
})
