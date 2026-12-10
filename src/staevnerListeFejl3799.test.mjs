// Ordre 3799: en fejlet læsning af stævneresultater viser ikke en anden atlets sidst hentede liste.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { resetFake } from './appRev2Fakes.mjs'

registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier) || specifier.endsWith('/progressionState.js')) {
    return { url: new URL('./appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true }
  }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavLaesninger } = await import('./athlete/laesninger.js')

async function laes(state, athleteId, reply) {
  resetFake(reply)
  const h = lavLaesninger({ athlete: { id: athleteId }, onReadError: () => () => {},
    setMeetResults: next => { state.rows = typeof next === 'function' ? next(state.rows) : next } })
  await h.fetchMeetResults(athleteId)
}

test('fejl: en anden atlets liste ryddes, samme atlets sidst kendte liste bevares', async () => {
  const fail = { data: null, error: { message: 'netværk' } }
  const state = { rows: [{ athlete_id: 'synthetic-a', meet_date: '2026-03-14' }] }
  await laes(state, 'synthetic-b', fail)
  assert.deepEqual(state.rows, [])
  state.rows = [{ athlete_id: 'synthetic-a', meet_date: '2026-03-14' }]
  await laes(state, 'synthetic-a', fail)
  assert.equal(state.rows.length, 1)
})

test('succes: listen erstattes af svaret', async () => {
  const state = { rows: [{ athlete_id: 'synthetic-a', meet_date: '2026-03-14' }] }
  await laes(state, 'synthetic-b', { data: [{ athlete_id: 'synthetic-b', meet_date: '2026-05-01' }], error: null })
  assert.deepEqual(state.rows.map(r => r.athlete_id), ['synthetic-b'])
})
