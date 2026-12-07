// Ordre 3222 (F19 i plan 3181): en læsning af sæt-loggen, der blev startet før serveren bekræftede
// en skrivning på et sæt, må ikke lægge sin gamle række oven på det bekræftede i visningen.
// Hver bekræftelse får et stempel; en læsning husker uret, da den startede. Sæt med et nyere
// stempel beholder visningens række, til en læsning startet efter bekræftelsen er kommet.
let ur = 0
const bekraeftet = new Map()
const MAKS = 500

const noegle = (athleteId, exerciseId, setNumber) => `${athleteId}|${exerciseId}_${setNumber}`

export function laesningStarter() {
  return ur
}

export function noterBekraeftet(athleteId, exerciseId, setNumber) {
  if (!athleteId || exerciseId == null || setNumber == null) return
  const k = noegle(athleteId, exerciseId, setNumber)
  bekraeftet.delete(k)
  bekraeftet.set(k, ++ur)
  if (bekraeftet.size > MAKS) bekraeftet.delete(bekraeftet.keys().next().value)
}

// Sæt-nøgler (`${exercise_id}_${set_number}`), som blev bekræftet efter `startet`.
export function bekraeftetEfter(athleteId, startet) {
  const forstavelse = `${athleteId}|`
  const nyere = new Set()
  for (const [k, stempel] of bekraeftet) {
    if (stempel > startet && k.startsWith(forstavelse)) nyere.add(k.slice(forstavelse.length))
  }
  return nyere
}
