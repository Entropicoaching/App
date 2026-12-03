// Ordre 2841: coachen ser samme loggede reps, RPE og kg som atleten (Dagens pas "Sidste gang" og coachens Program).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lastHeaviestSet } from '../../nextSet.js'
import { lavProfilTal } from '../../dashboard/profilTal.js'
import { komma } from '../../danskTal.mjs'

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8')
const ex = { name: 'Syntetisk Squat' }
const at = (dato, set_number, weight, reps_completed, rpe_actual) => ({
  exercises: ex, logged_at: `${dato}T10:00:00+01:00`, set_number, weight, reps_completed, rpe_actual,
})
// Rå logs, nyeste pas først og tungeste sæt først (som coachens liste hentes).
const raa = [
  at('2026-11-10', 2, 62.5, 5, 8), at('2026-11-10', 3, 62.5, 4, 9), at('2026-11-10', 1, 60, 5, 7),
  at('2026-11-03', 1, 62.5, 5, null), at('2026-11-03', 2, 60, 5, 7),
]
// Atletens historik har samme form som fetchExerciseHistory (nyeste dato først).
const historik = {
  'syntetisk squat': [
    { date: '2026-11-10', sets: raa.slice(0, 3).map(l => ({ weight: l.weight, reps: l.reps_completed, rpe: l.rpe_actual, set: l.set_number })) },
    { date: '2026-11-03', sets: raa.slice(3).map(l => ({ weight: l.weight, reps: l.reps_completed, rpe: l.rpe_actual, set: l.set_number })) },
  ],
}
const atletTekst = s => `${komma(s.weight)} kg × ${s.reps}${s.rpe ? ` @${komma(s.rpe)}` : ''}`
const coachTekst = l => `${komma(l.weight)} kg × ${l.reps_completed}${l.rpe_actual ? ` @${komma(l.rpe_actual)}` : ''}`

test('2841: samme reps, RPE og kg hos atlet og coach for samme sæt', () => {
  const atlet = lastHeaviestSet(historik, 'Syntetisk Squat', '2026-11-17')
  const coach = lavProfilTal({ athleteLogs: raa, athleteWeightLogs: [] }).bestLog('Syntetisk Squat', 5)
  assert.equal(coach.weight, atlet.weight)
  assert.equal(coach.reps_completed, atlet.reps)
  assert.equal(coach.rpe_actual, atlet.rpe)
  assert.equal(coachTekst(coach), atletTekst(atlet))
  assert.equal(coachTekst(coach), '62,5 kg × 5 @8')
})

test('2841: sæt uden RPE vises uden RPE hos begge, og kommavægt ens', () => {
  const atlet = lastHeaviestSet(historik, 'Syntetisk Squat', '2026-11-10')
  const coach = lavProfilTal({ athleteLogs: raa.slice(3), athleteWeightLogs: [] }).bestLog('Syntetisk Squat', 5)
  assert.equal(atletTekst(atlet), '62,5 kg × 5')
  assert.equal(coachTekst(coach), atletTekst(atlet))
})

test('2841: coachens Program viser RPE fra loggen', () => {
  assert.match(src('../../dashboard/ProgramTab.jsx'), /last\.reps_completed\} reps\{last\.rpe_actual \?/)
})
