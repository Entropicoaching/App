// Ordre 2827: linjen om ufærdigt tidligere pas på Hjem (egen fil, fordi fixturen har sin egen React-loader).
import test from 'node:test'
import assert from 'node:assert/strict'
const rows = (id, n) => Array.from({ length: n }, (_, i) => ({ exercise_id: id, set_number: i + 1 }))

test('Hjem viser linjen "Mandag mangler 2 sæt" under Dagens pas, kun når noget mangler', async () => {
  const { dispose, renderScenario, scenario } = await import('./samletProeveFixture.mjs')
  const lav = (logget) => {
    const input = scenario('athlete', 'hjem', 'ready')
    input.props.entropi2 = false
    const w = input.seed.currentWeek
    const maanedag = { id: 'man-pas', week_id: w.id, title: 'Mandagspas', weekday: 0, exercises: [{ id: 'man-ex', session_id: 'man-pas', name: 'Bænk', sets: 4, reps: '5', intensity: 'RPE 7' }] }
    w.sessions = [maanedag, ...w.sessions]
    input.seed.allWeeks = [w]
    input.seed.exerciseLogs = [...rows('man-ex', logget).map(r => ({ ...r, id: `l${r.set_number}`, athlete_id: w.athlete_id })), ...input.seed.exerciseLogs]
    return input
  }
  const html = await renderScenario(lav(2))
  assert.match(html, /data-ufaerdigt-pas="man-pas"/)
  assert.match(html, /Mandag mangler 2 sæt/)
  assert.doesNotMatch(await renderScenario(lav(4)), /data-ufaerdigt-pas/)
  await dispose?.()
})
