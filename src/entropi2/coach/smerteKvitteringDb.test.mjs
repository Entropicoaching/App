// Ordre 2926 (2916 fund 3): Kvittér står synligt på forsidens smerterække (ét tryk), og kvitteringen gemmes hos
// coachen i coach_signal_actions under en egen detector, så den følger med til en anden enhed. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { CoachView } from './CoachScreen.mjs'
import { erKvitteret, medKvittering, fletKvitteringer, kvitteringerFraRaekker, kvitteringRaekke,
  hentKvitteringerDb, gemKvitteringDb, SMERTE_DETECTOR } from './smerteKvittering.mjs'

const NOTE = 'Syntetisk: det gjorde ondt i knæet på sidste sæt'
function fixture(notes = []) {
  const p = productionFixture()
  p.coachNutrition.rows = p.coachNutrition.rows.map(r => ({ ...r, protein: 120 }))
  p.calendarWeeks[athleteId] = ['2026-11-02', '2026-11-09', '2026-11-16'].map((start_date, i) => ({ start_date, week_number: 45 + i, session_count: 1, exercise_count: 1 }))
  p.u3Data = true
  p.u3Attention = { day, ids: [athleteId], complete: true, readiness: [], notes }
  return p
}
const note = date => ({ athlete_id: athleteId, logged_at: `${date}T17:00:00Z`, note: NOTE })

test('Kvittér står synligt i forsidens række, uden for ⋯, og folden har ingen anden Kvittér-knap', () => {
  const kald = []
  const html = render(h(CoachView, { ...fixture([note('2026-10-29')]), onKvitterSmerte: (...a) => kald.push(a) }))
  const top = html.slice(html.indexOf('data-coach-idag'), html.indexOf('aria-label="Dine atleter"'))
  assert.match(top, /data-coach-kvitter-synlig="true"/)
  const knap = top.indexOf('data-coach-kvitter-synlig'), fold = top.indexOf(`data-u11-detaljer="${athleteId}"`)
  assert.ok(knap > 0 && fold > knap, 'knappen står før folden og ikke i den')
  assert.equal((top.match(/Kvittér smerte for/g) ?? []).length, 1)
  assert.match(top, /data-coach-kvitter-forklaring/)
  assert.doesNotMatch(render(h(CoachView, { ...fixture(), onKvitterSmerte: () => {} })), /data-coach-kvitter-synlig/)
})

test('fletKvitteringer: senere dato vinder, samme dato giver højeste niveau, ødelagte poster ignoreres', () => {
  const a = { x: { notes: { date: '2026-11-01', level: null }, pain: { date: '2026-11-02', level: 4 } } }
  const b = { x: { notes: { date: '2026-10-01', level: null }, pain: { date: '2026-11-02', level: 6 } }, y: 'skrald', z: { pain: 7 } }
  assert.deepEqual(fletKvitteringer(a, b), { x: { notes: { date: '2026-11-01', level: null }, pain: { date: '2026-11-02', level: 6 } }, z: {} })
  assert.deepEqual(fletKvitteringer(null, undefined), {})
})

test('række til og fra coach_signal_actions: egen detector og gyldig JSON i signal_fingerprint', () => {
  const k = medKvittering({}, athleteId, { kind: 'pain', date: '2026-11-03', level: 5 })
  const row = kvitteringRaekke('coach-1', athleteId, k, new Date('2026-11-04T08:00:00Z'))
  assert.equal(row.detector, SMERTE_DETECTOR)
  assert.equal(row.coach_id, 'coach-1')
  assert.equal(row.snoozed_until, null)
  assert.equal(row.acknowledged_at, '2026-11-04T08:00:00.000Z')
  assert.deepEqual(JSON.parse(row.signal_fingerprint), { pain: { date: '2026-11-03', level: 5 } })
  const tilbage = kvitteringerFraRaekker([row, { athlete_id: 'b', detector: 'pain', signal_fingerprint: '{"pain":{}}' },
    { athlete_id: 'c', detector: SMERTE_DETECTOR, signal_fingerprint: 'ikke json' }])
  assert.deepEqual(tilbage, k)
  assert.equal(erKvitteret(tilbage, athleteId, { kind: 'pain', date: '2026-11-03', level: 5 }), true)
  assert.equal(erKvitteret(tilbage, athleteId, { kind: 'pain', date: '2026-11-05', level: 5 }), false)
})

function fakeClient({ rows = [], fejl = null } = {}) {
  const kald = []
  const query = { eq(col, val) { kald.push(['eq', col, val]); return query }, then: (ok, nej) => Promise.resolve(fejl ? { data: null, error: fejl } : { data: rows, error: null }).then(ok, nej) }
  return { kald, from(table) {
    kald.push(['from', table])
    return { select(cols) { kald.push(['select', cols]); return query },
      upsert(row, opts) { kald.push(['upsert', row, opts]); return Promise.resolve({ error: fejl }) } }
  } }
}

test('hent og gem bruger coach_signal_actions med coachens id og egen detector; fejl giver null/false', async () => {
  const k = medKvittering({}, athleteId, { kind: 'notes', date: '2026-10-29', level: null })
  const c = fakeClient({ rows: [kvitteringRaekke('coach-1', athleteId, k)] })
  assert.deepEqual(await hentKvitteringerDb(c, 'coach-1'), k)
  assert.deepEqual(c.kald.slice(0, 4), [['from', 'coach_signal_actions'], ['select', 'athlete_id,detector,signal_fingerprint'],
    ['eq', 'coach_id', 'coach-1'], ['eq', 'detector', SMERTE_DETECTOR]])
  assert.equal(await gemKvitteringDb(c, 'coach-1', athleteId, k), true)
  const [, row, opts] = c.kald.at(-1)
  assert.equal(row.detector, SMERTE_DETECTOR)
  assert.deepEqual(opts, { onConflict: 'coach_id,athlete_id,detector' })
  const fejl = fakeClient({ fejl: { message: 'relation does not exist' } })
  assert.equal(await hentKvitteringerDb(fejl, 'coach-1'), null)
  assert.equal(await gemKvitteringDb(fejl, 'coach-1', athleteId, k), false)
  assert.equal(await hentKvitteringerDb(null, 'coach-1'), null)
  assert.equal(await gemKvitteringDb(c, '', athleteId, k), false)
})
