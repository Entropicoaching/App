// Ordre 4359 (Marc 15. dec.: "det irritere mig når jeg kan se tallet i appen"): enhed B henter coachens videokø gennem den
// rigtige læser (laesninger.js). En video, coachen har fjernet med × på enhed A (coach_dismissed_at), er ude af køen,
// så indbakken og tallet er 0. Uden kolonnen (migrationen venter) hentes køen som før. Syntetiske data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { install } from './coachMorningLoader.mjs'
import { state } from './coachMorningFake.mjs'
install()
const { lavLaesninger } = await import('./laesninger.js')

const video = (id, extra = {}) => ({ id, athlete_id: 'a', status: 'draft', source_mode: 'athlete_submission', created_at: '2026-12-17T08:00:00Z', ...extra })
function laeser(svar) {
  const kald = []
  state.database = { from: table => {
    const k = { table, select: null, is: [] }; kald.push(k)
    const q = new Proxy({}, { get: (_, key) => key === 'then' ? (resolve, reject) => Promise.resolve(svar(k)).then(resolve, reject)
      : key === 'select' ? felter => { k.select = felter; return q } : key === 'is' ? (a, b) => { k.is.push([a, b]); return q } : () => q })
    return q
  } }
  let captured = {}
  const props = new Proxy({ coachMorning: true, setCoachMorningData: fn => { captured = fn(captured) }, session: { user: { id: 'coach' } } }, { get: (o, key) => key in o ? o[key] : () => {} })
  return { reader: lavLaesninger(props), kald, captured: () => captured }
}

test('enhed B: videoen, coachen fjernede på enhed A, er ude af køen, og tallet er 0', async () => {
  const { reader, kald, captured } = laeser(k => ({ data: [video('v1', { coach_dismissed_at: '2026-12-17T09:00:00Z' }), video('v2')].filter(v => !k.is.length || !v.coach_dismissed_at), error: null }))
  await reader.fetchVideoReviewQueue()
  assert.equal(kald.length, 1)
  assert.match(kald[0].select ?? '', /,coach_dismissed_at$/, 'før: køen kender ikke coach_dismissed_at')
  assert.deepEqual(kald[0].is, [['coach_dismissed_at', null]], 'de fjernede tages fra før limit(50)')
  assert.deepEqual(captured().videos.rows.map(v => v.id), ['v2'])
  assert.equal(captured().videos.state, 'ready')
  const alle = laeser(() => ({ data: [video('v1', { coach_dismissed_at: '2026-12-17T09:00:00Z' })], error: null }))
  await alle.reader.fetchVideoReviewQueue()
  assert.equal(alle.captured().videos.rows.length, 0, 'også en video, der slipper gennem forespørgslen, tælles ikke')
})

// Sidst: kolonnen huskes som manglende resten af sidens levetid.
test('uden kolonnen (migrationen venter) hentes køen som før, og næste hentning spørger ikke igen', async () => {
  const { reader, kald, captured } = laeser(k => k.select.includes('coach_dismissed_at')
    ? { data: null, error: { code: '42703', message: 'column video_analyses.coach_dismissed_at does not exist' } }
    : { data: [video('v1')], error: null })
  await reader.fetchVideoReviewQueue()
  assert.equal(kald.length, 2)
  assert.ok(!kald[1].select.includes('coach_dismissed_at'))
  assert.deepEqual(kald[1].is, [])
  assert.deepEqual(captured().videos.rows.map(v => v.id), ['v1'])
  assert.equal(captured().videos.state, 'ready')
  await reader.fetchVideoReviewQueue()
  assert.equal(kald.length, 3, 'kun én forespørgsel næste gang')
  const fejl = laeser(() => ({ data: null, error: { code: '500', message: 'nede' } }))
  await fejl.reader.fetchVideoReviewQueue()
  assert.equal(fejl.captured().videos.state, 'error', 'andre fejl går videre som før')
})
