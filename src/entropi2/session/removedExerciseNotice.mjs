// Ordre 3709: databasens svar, når coachen har slettet øvelsen (fremmednøgle), som i sessionSetSave.mjs.
// Eget lille modul uden imports, så Hjem kan vise linjen uden sessionens skriver.
const REMOVED_EXERCISE = '23503'
const kg = value => String(Number(value) || 0).replace('.', ',')

// Ordre 3709: parkerede sæt for en slettet øvelse står ikke i programmet mere, så passet viser dem aldrig.
// Hjem viser én dansk linje med tallene, så atleten kan give dem til coachen. Intet slettes.
export function removedExerciseNotice(parkedSets) {
  const sets = (Array.isArray(parkedSets) ? parkedSets : []).filter(s => String(s?.reason) === REMOVED_EXERCISE)
  if (!sets.length) return null
  const detail = sets.map(s => `${s.exerciseName || 'Øvelse'} sæt ${s.setNumber}: ${kg(s.payload?.weight)} kg × ${Number(s.payload?.reps_completed) || 0}`)
  return `${sets.length} sæt kunne ikke gemmes, øvelsen er fjernet af coachen. Giv tallene til din coach: ${detail.join(' · ')}`
}
