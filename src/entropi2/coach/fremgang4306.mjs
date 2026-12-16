import { HOVEDLOEFT_FAMILIER } from '../../exerciseProgress.js'
import { foldNavn } from '../../exerciseNames.js'
import { topSetLinje, topSetUger } from '../enkel/enkelTopFremgang.mjs'

// Ordre 4306: coachens atletkort viser samme top set fremgang som atleten ser på Hjem (4300), én linje pr. løft,
// fx "Squat: Sidst 150 kg × 3 · +2,5 kg fra sidste uge". Samme beregning (topSetUger og topSetLinje, 4228's regler)
// og samme sætlog (exercise_logs). Intet nyt opslag: rækkerne er forsidens aktivitetslæsning af alle coachens
// atleters sæt (fetchAthleteActivityLogs), som nu også har id, kg, reps, sætnummer og øvelsens navn.
// Kun en komplet læsning bruges; under 2 uger for et løft: ingen linje.
export function fremgangLinjer(logs, athleteId, now = Date.now()) {
  if (!logs?.complete || !Array.isArray(logs.rows)) return []
  const historik = {}
  for (const r of logs.rows) {
    const navn = r?.athlete_id === athleteId && r.skipped !== true && !r._optimistic && r.exercises?.name
    // Samme nøgle som Hjems opslag (readHomeLastSets): det foldede navn.
    if (typeof navn === 'string' && navn.trim()) (historik[foldNavn(navn.trim())] ??= []).push(r)
  }
  const uger = topSetUger({ historik, logs: [], exercises: [], now })
  return HOVEDLOEFT_FAMILIER.filter(f => uger[f.key]).map(f => `${f.label}: ${topSetLinje(uger[f.key])}`)
}
