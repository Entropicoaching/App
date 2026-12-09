import { dataEnoughEnabled } from './dataEnough.mjs'
import { rpeOrigin, visibleRpeNote } from './rpeEvidence.mjs'
export function mergeAthleteSetInputs(previous = {}, loggedRows = []) {
  const logged = {}
  for (const row of loggedRows) {
    if (!row?.exercise_id || !Number.isInteger(Number(row.set_number))) continue
    // Ordre 3507: et sprunget sæt gemmes som 0 kg x 0 reps. Det er ikke tal, atleten har tastet;
    // efter "Fortryd" skal sættet starte tomt med planens reps, ikke 0 x 0.
    if (row.skipped === true) {
      logged[`${row.exercise_id}_${row.set_number}`] = { weight: '', note: '', rpe: '', reps: '' }
      continue
    }
    logged[`${row.exercise_id}_${row.set_number}`] = {
      weight: row.weight?.toString() || '',
      note: visibleRpeNote(row.note),
      rpe: row.rpe_actual?.toString() || '',
      ...(dataEnoughEnabled() ? { rpe_source: rpeOrigin(row) || 'unknown' } : {}),
      reps: row.reps_completed?.toString() || '',
    }
  }
  // Bevar det, atleten allerede har tastet, men lad bekræftede logs vinde.
  // Anbefalet vægt er bevidst ikke en del af input-state: første sæt starter tomt.
  return { ...previous, ...logged }
}

export function nextAthleteSetInput(current = {}, next = {}) {
  return {
    ...next,
    weight: next.weight || current.weight || '',
    note: next.note || '',
    rpe: next.rpe || '',
    // Bevar et allerede udfyldt næste sæt. Ellers starter feltet ved
    // ordinationens nederste tal, aldrig med forrige sæts reps.
    reps: next.reps || '',
  }
}
