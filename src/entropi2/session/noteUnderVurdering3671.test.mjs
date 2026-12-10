import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom } from './a11y-dom.mjs'

// Ordre 3671: en note, som atleten skriver og forlader, mens vurderingen gemmes, sendes bagefter, og kun én gang.
const now = Date.parse('2026-11-03T12:00:00Z')
const clock = { Date: { now: () => now }, setInterval() {}, clearInterval() {} }
const row = (exercise_id, set_number) => ({ exercise_id, set_number, athlete_id: 'synthetic',
  weight: 60, reps_completed: 5, rpe_actual: null, logged_at: '2026-11-03T10:00:00Z' })
function open(rateSession) {
  const session = { id: 'sess-1', title: 'Dagens pas', exercises: [{ id: 'a', name: 'Løft A', sets: 2, reps: 5, recommended_weight: 60 }] }
  const week = { id: 'week', sessions: [session] }
  const p = { enabled: true, athleteId: 'synthetic', currentWeek: week, allWeeks: [week], rateSession,
    exerciseLogs: [row('a', 1)], logInputs: {}, setLogInputs() {}, parsePlannedRpe: () => null }
  const root = dom(), view = mountSession(root, () => p, { clock })
  root.querySelector('button').click()
  p.exerciseLogs.push(row('a', 2)); view.update()
  return { root, view }
}
const tick = () => new Promise(r => setTimeout(r, 0))
// Skrivningen svarer først, når prøven siger til.
function slowWriter(answers) {
  const calls = [], pending = []
  const rate = (...args) => { calls.push(args); return new Promise(r => pending.push(r)) }
  const answer = async () => { pending.shift()(answers.length ? answers.shift() : true); await tick(); await tick() }
  return { calls, rate, answer, pending }
}
const writeNote = (root, text) => {
  const note = root.querySelector('[data-field="rating-note"]')
  note.value = text; note.dispatch('input'); note.dispatch('change')
}

for (const [svar, tekst] of [[true, /Gemt: 4 af 5/], ['koe', /Gemmes, når du er online/]]) {
  test(`note forladt under gem sendes bagefter med samme tal (svar ${svar})`, async () => {
    const w = slowWriter([svar, svar])
    const { root, view } = open(w.rate)
    try {
      root.querySelector('[data-rating="4"]').click(); await tick()
      assert.deepEqual(w.calls, [['sess-1', 4, '']])
      writeNote(root, 'Skrevet under gem'); await tick()
      assert.equal(w.calls.length, 1, 'intet sendes, mens det første gem kører')
      await w.answer()
      assert.deepEqual(w.calls, [['sess-1', 4, ''], ['sess-1', 4, 'Skrevet under gem']])
      await w.answer()
      assert.equal(w.calls.length, 2, 'noten sendes kun én gang')
      const box = root.querySelector('[data-session-rating]').textContent
      assert.match(box, tekst); assert.doesNotMatch(box, /Noten gemmes/)
      // Et nyt blur med samme note skriver ikke igen.
      root.querySelector('[data-field="rating-note"]').dispatch('change'); await tick()
      assert.equal(w.calls.length, 2)
    } finally { view.dispose() }
  })
}

test('tastning under gem uden at forlade feltet sender intet; blur bagefter sender én gang', async () => {
  const w = slowWriter([true, true])
  const { root, view } = open(w.rate)
  try {
    root.querySelector('[data-rating="4"]').click(); await tick()
    const note = root.querySelector('[data-field="rating-note"]')
    note.value = 'Halv'; note.dispatch('input')
    await w.answer()
    assert.equal(w.calls.length, 1, 'ingen halv note sendes uden blur')
    root.querySelector('[data-field="rating-note"]').dispatch('change'); await tick()
    assert.deepEqual(w.calls, [['sess-1', 4, ''], ['sess-1', 4, 'Halv']])
    await w.answer()
    assert.equal(w.calls.length, 2)
  } finally { view.dispose() }
})

test('fejler det første gem, sendes intet af sig selv; næste tryk tager noten med', async () => {
  const w = slowWriter([false, true])
  const { root, view } = open(w.rate)
  try {
    root.querySelector('[data-rating="4"]').click(); await tick()
    writeNote(root, 'Note under fejl'); await tick()
    await w.answer()
    assert.equal(w.calls.length, 1)
    assert.match(root.querySelector('[data-session-rating]').textContent, /Ikke gemt, prøv igen/)
    root.querySelector('[data-rating="4"]').click(); await tick()
    assert.deepEqual(w.calls[1], ['sess-1', 4, 'Note under fejl'])
    await w.answer()
    assert.equal(w.calls.length, 2)
  } finally { view.dispose() }
})

test('samme note som den sendte giver ingen ekstra skrivning efter gem', async () => {
  const w = slowWriter([true])
  const { root, view } = open(w.rate)
  try {
    const note = root.querySelector('[data-field="rating-note"]')
    note.value = 'Før tryk'; note.dispatch('input')
    root.querySelector('[data-rating="4"]').click(); await tick()
    root.querySelector('[data-field="rating-note"]').dispatch('change'); await tick()
    await w.answer()
    assert.deepEqual(w.calls, [['sess-1', 4, 'Før tryk']])
  } finally { view.dispose() }
})
