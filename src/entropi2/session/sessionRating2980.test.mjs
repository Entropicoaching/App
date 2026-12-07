import test from 'node:test'
import assert from 'node:assert/strict'
import { sessionSummary } from './sessionSummary.mjs'
import { mountSession } from './sessionView.mjs'
import { writeSessionRating } from '../home/homeSessionRating.mjs'
import { dom, button } from './a11y-dom.mjs'

// Ordre 2980: passet slutter med vurdering, og et sprunget sæt tælles ikke som klaret.
const now = Date.parse('2026-11-03T12:00:00Z')
const clock = { Date: { now: () => now }, setInterval() {}, clearInterval() {} }
const row = (exercise_id, set_number, extra = {}) => ({ exercise_id, set_number, athlete_id: 'synthetic',
  weight: 60, reps_completed: 5, rpe_actual: null, logged_at: '2026-11-03T10:00:00Z', ...extra })
function fixture(rateSession) {
  const session = { id: 'sess-1', title: 'Dagens pas', exercises: [
    { id: 'a', name: 'Løft A', sets: 2, reps: 5, recommended_weight: 60 },
    { id: 'b', name: 'Løft B', sets: 2, reps: 3, recommended_weight: 40 }] }
  const week = { id: 'week', sessions: [session] }
  const p = { enabled: true, athleteId: 'synthetic', currentWeek: week, allWeeks: [week], rateSession,
    exerciseLogs: [row('a', 1), row('a', 2), row('b', 1), row('b', 2, { skipped: true, weight: null, reps_completed: null })],
    logInputs: {}, setLogInputs() {}, parsePlannedRpe: () => null }
  return { p, session }
}
// Passet startes med ét sæt tilbage; det sidste sæt lander i loggen, mens passet er åbent.
const open = (p, last = p.exerciseLogs.length ? p.exerciseLogs[p.exerciseLogs.length - 1] : null) => {
  if (last) p.exerciseLogs = p.exerciseLogs.filter(r => r !== last)
  const root = dom(), view = mountSession(root, () => p, { clock })
  button(root, 'Start dagens pas').click()
  if (last) { p.exerciseLogs.push(last); view.update() }
  return { root, view }
}
const tick = () => new Promise(r => setTimeout(r, 0))

test('opsummering: sprunget sæt tælles for sig og øvelsen er ikke "alle sæt klaret"', () => {
  const { p, session } = fixture()
  const s = sessionSummary(session, p.exerciseLogs, p, now)
  assert.deepEqual([s.done, s.skipped, s.total], [3, 1, 4])
  assert.deepEqual(s.exercises.map(e => [e.done, e.skipped, e.missing]), [[2, 0, 0], [1, 1, 0]])
  const { root, view } = open(p)
  try {
    const text = root.querySelector('[data-session-summary]').textContent
    assert.match(text, /3 klaret · 1 sprunget over/)
    assert.doesNotMatch(text, /4 af 4/)
    const complete = text.split('Øvelser med alle sæt klaret')[1].split('Øvelser med sprungne sæt')[0]
    assert.match(complete, /Løft A/); assert.doesNotMatch(complete, /Løft B/)
    assert.match(text, /Løft B: 1 sæt sprunget over/)
    assert.equal(root.querySelector('[data-announce]').textContent, '3 klaret · 1 sprunget over')
  } finally { view.dispose() }
})

test('opsummering uden sprungne sæt tæller som før', () => {
  const { p } = fixture(); p.exerciseLogs[3] = row('b', 2)
  const { root, view } = open(p)
  try { assert.match(root.querySelector('[data-session-summary]').textContent, /4 af 4 sæt klaret/) } finally { view.dispose() }
})

test('vurdering vises efter sidste sæt, og ét tryk gemmer tallet og noten', async () => {
  const calls = []
  const { p } = fixture(async (...args) => { calls.push(args); return true })
  const { root, view } = open(p)
  try {
    const box = root.querySelector('[data-session-rating]')
    assert.ok(box); assert.match(box.textContent, /Hvordan gik passet\?/)
    assert.deepEqual(root.querySelectorAll('[data-rating]').map(n => n.textContent), ['1', '2', '3', '4', '5'])
    const note = root.querySelector('[data-field="rating-note"]')
    note.value = 'Tungt, men godt'; note.dispatch('input')
    root.querySelector('[data-rating="4"]').click()
    await tick()
    assert.deepEqual(calls, [['sess-1', 4, 'Tungt, men godt']])
    assert.match(root.querySelector('[data-session-rating]').textContent, /Gemt: 4 af 5/)
    assert.equal(root.querySelector('[data-rating="4"]').getAttribute('aria-pressed'), 'true')
  } finally { view.dispose() }
})

test('ordre 3181: en note skrevet efter tallet gemmes, når feltet forlades, med samme tal', async () => {
  const calls = []
  const { p } = fixture(async (...args) => { calls.push(args); return true })
  const { root, view } = open(p)
  try {
    root.querySelector('[data-rating="4"]').click()
    await tick()
    assert.deepEqual(calls, [['sess-1', 4, '']])
    const note = root.querySelector('[data-field="rating-note"]')
    note.value = 'Skrevet bagefter'; note.dispatch('input')
    assert.equal(calls.length, 1, 'tastning alene skriver ikke')
    note.dispatch('change')
    await tick()
    assert.deepEqual(calls, [['sess-1', 4, ''], ['sess-1', 4, 'Skrevet bagefter']])
    assert.match(root.querySelector('[data-session-rating]').textContent, /Gemt: 4 af 5/)
    assert.doesNotMatch(root.querySelector('[data-session-rating]').textContent, /Noten gemmes/)
    // Uændret note ved næste blur skriver ikke igen.
    root.querySelector('[data-field="rating-note"]').dispatch('change')
    await tick()
    assert.equal(calls.length, 2)
  } finally { view.dispose() }
})

test('ordre 3181: uden tal skriver blur på noten intet; noten følger med første tryk', async () => {
  const calls = []
  const { p } = fixture(async (...args) => { calls.push(args); return true })
  const { root, view } = open(p)
  try {
    const note = root.querySelector('[data-field="rating-note"]')
    note.value = 'Først note'; note.dispatch('input'); note.dispatch('change')
    await tick()
    assert.deepEqual(calls, [])
    root.querySelector('[data-rating="3"]').click(); await tick()
    assert.deepEqual(calls, [['sess-1', 3, 'Først note']])
  } finally { view.dispose() }
})

test('skrivefejl viser "Ikke gemt, prøv igen" og et nyt tryk kan lykkes', async () => {
  let ok = false
  const { p } = fixture(async () => ok)
  const { root, view } = open(p)
  try {
    root.querySelector('[data-rating="2"]').click(); await tick()
    assert.match(root.querySelector('[data-session-rating]').textContent, /Ikke gemt, prøv igen/)
    ok = true; root.querySelector('[data-rating="2"]').click(); await tick()
    assert.doesNotMatch(root.querySelector('[data-session-rating]').textContent, /Ikke gemt/)
    assert.match(root.querySelector('[data-session-rating]').textContent, /Gemt: 2 af 5/)
  } finally { view.dispose() }
})

test('en kastet skrivning giver også "Ikke gemt"', async () => {
  const { p } = fixture(async () => { throw new Error('net') })
  const { root, view } = open(p)
  try {
    root.querySelector('[data-rating="5"]').click(); await tick()
    assert.match(root.querySelector('[data-session-rating]').textContent, /Ikke gemt, prøv igen/)
  } finally { view.dispose() }
})

test('spring over skriver intet og fjerner linjen', () => {
  const calls = []
  const { p } = fixture(async (...a) => { calls.push(a); return true })
  const { root, view } = open(p)
  try {
    button(root, 'Spring over').click()
    assert.equal(root.querySelector('[data-session-rating]'), null); assert.deepEqual(calls, [])
  } finally { view.dispose() }
})

test('ingen vurdering uden skriver, med sæt tilbage eller når passet allerede er vurderet', () => {
  const none = fixture(undefined), a = open(none.p)
  try { assert.equal(a.root.querySelector('[data-session-rating]'), null) } finally { a.view.dispose() }
  const left = fixture(async () => true); left.p.exerciseLogs = [row('a', 1)]
  const b = open(left.p, null); b.view.controller.finish()
  try {
    assert.ok(b.root.querySelector('[data-session-summary]'))
    assert.equal(b.root.querySelector('[data-session-rating]'), null)
  } finally { b.view.dispose() }
  const rated = fixture(async () => true); rated.session.athlete_rating = 3
  const c = open(rated.p)
  try { assert.equal(c.root.querySelector('[data-session-rating]'), null) } finally { c.view.dispose() }
})

test('writeSessionRating skriver athlete_rating og athlete_comment på sessionen', async () => {
  const seen = []
  // Ordre 3183 (F17): kæden slutter med select('id'); svaret er de rørte rækker.
  const klient = svar => ({ from: table => ({ update: values => ({ eq: (col, id) => ({ select: async () => { seen.push([table, values, col, id]); return svar } }) }) }) })
  const client = klient({ data: [{ id: 's1' }], error: null })
  assert.equal(await writeSessionRating({ sessionId: 's1', rating: 4, comment: ' fin ', client }), true)
  assert.equal(await writeSessionRating({ sessionId: 's1', rating: 3, comment: '', client }), true)
  assert.deepEqual(seen, [['sessions', { athlete_rating: 4, athlete_comment: 'fin' }, 'id', 's1'],
    ['sessions', { athlete_rating: 3, athlete_comment: null }, 'id', 's1']])
  const failing = klient({ error: { message: 'x' } })
  assert.equal(await writeSessionRating({ sessionId: 's1', rating: 4, client: failing }), false)
  // Ordre 3183 (F17): 0 rørte rækker (RLS eller slettet pas) er "ikke gemt", ikke "gemt".
  assert.equal(await writeSessionRating({ sessionId: 's1', rating: 4, client: klient({ data: [], error: null }) }), false)
  assert.equal(await writeSessionRating({ sessionId: 's1', rating: 4, client: klient({ data: null, error: null }) }), true, 'klient uden rækker i svaret regnes stadig som gemt')
  assert.equal(await writeSessionRating({ sessionId: 's1', rating: 4, client: { from() { throw new Error('x') } } }), false)
  assert.equal(await writeSessionRating({ sessionId: 's1', rating: 6, client }), false)
  assert.equal(await writeSessionRating({ rating: 4, client }), false)
})
