// 3447: draft-next-week kopierer en planlagt øvelse til næste uges create_program_week-payload.
// Kun rene tal gøres til tal; "6-8", "5/3/1", "80%" og "RPE 7-8" går uændret som tekst,
// så create_program_week.sql bruger fallbacken ex.reps og ex.intensity.

const PURE_REPS = /^\s*(\d+)\s*$/
const PURE_RPE = /^\s*(?:rpe\s*)?(\d+(?:[.,]\d+)?)\s*$/i

// Atleten ser coachNote som ugenote; udkastet sender derfor ingen intern tekst.
export const DRAFT_COACH_NOTE = ''

export function planRpeFromIntensity(intensity) {
  if (intensity === null || intensity === undefined) return null
  const match = String(intensity).match(PURE_RPE)
  return match ? parseFloat(match[1].replace(',', '.')) : null
}

export function repsCountFromText(reps) {
  if (reps === null || reps === undefined) return null
  const match = String(reps).match(PURE_REPS)
  return match ? Number(match[1]) : null
}

export function draftExerciseFromPlan(e, newWeight, adjNote) {
  const repsNum = repsCountFromText(e.reps)
  const planRpe = planRpeFromIntensity(e.intensity)
  const oneSet = {}
  if (repsNum !== null) oneSet.reps = repsNum
  if (newWeight !== null && newWeight !== undefined) oneSet.weight = newWeight
  const ex = {
    name: e.name,
    sets: Array.from({ length: e.sets || 1 }, () => ({ ...oneSet })),
  }
  if (repsNum === null && e.reps) ex.reps = e.reps
  if (planRpe !== null) ex.rpeTarget = planRpe
  else if (e.intensity) ex.intensity = e.intensity
  const note = [e.note, adjNote].filter(Boolean).join(' | ')
  if (note) ex.note = note
  return ex
}
