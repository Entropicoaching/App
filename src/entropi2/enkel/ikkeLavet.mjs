// Ordre 3350: "Ikke lavet" i enkel visning. Alle passets sæt uden række markeres sprunget over med samme skriver som
// spring over pr. sæt i Program (skipSet: exercise_logs.skipped = true). Samme ventetid og "Fortryd" som "Pas lavet".
const antal = value => { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : 0 }
const harRaekke = (logs, exId, n) => (Array.isArray(logs) ? logs : []).some(l => l && l.exercise_id === exId && l.set_number === n)

// Alle sæt uden række, også AMRAP og frit; sprunget: true skiller dem fra sæt, der gemmes med planens tal.
export function ikkeLavetSaet(session, exerciseLogs, parsePlannedRpe) {
  const saet = []
  for (const ex of Array.isArray(session?.exercises) ? session.exercises : []) {
    if (!ex?.id) continue
    const totalSets = antal(ex.sets)
    const plannedRpe = typeof parsePlannedRpe === 'function' ? parsePlannedRpe(ex.intensity) : null
    for (let n = 1; n <= totalSets; n++) if (!harRaekke(exerciseLogs, ex.id, n)) saet.push({ ex, exerciseId: ex.id, setNumber: n, totalSets, plannedRpe, sprunget: true })
  }
  return saet
}

// Sætskriveren for begge slags: sprunget går til skipSet, resten til den almindelige skriver.
export const gemEllerSpring = (gem, skipSet) => saet => saet?.sprunget === true
  ? (typeof skipSet === 'function' ? skipSet(saet.exerciseId, saet.setNumber, saet.plannedRpe) : false)
  : gem(saet)
