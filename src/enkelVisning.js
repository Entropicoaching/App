// Ordre 3190 (Marc 7. dec.: "en version i appen ligeosm man kan ændre om man vil have timer eller ej, men hvor man kun
// ser sit program i overview og så antager den bare man har løftet de vægte der stod").
// Atletens eget valg: enkel visning til eller fra. Huskes pr. atlet i localStorage, samme mønster som
// restTimerVisning.js (storage sendes eksplicit, enhver fejl sluger sig selv). Ingen migration. Standard: fra.
// Ordre 3370b: coachens valg pr. atlet ligger i athletes.enkel_visning (migration 3190, kørt 8. dec.).
// true eller false vinder over telefonen; null giver atletens eget valg.
const ENKEL_VISNING_PREFIX = 'entropi_enkel_visning'

function enkelVisningKey(athleteId) {
  return `${ENKEL_VISNING_PREFIX}:${athleteId}`
}

// Steder, der kun kender atlet-ID'et (pausetimeren), læser coachens valg fra hukommelsen,
// som sættes, hver gang isEnkelVisning får hele atletrækken (Hjem, Program, Mig).
const COACH_VALG_GLOBAL = '__entropiEnkelCoach3370'
function coachValgHukommelse() {
  try { return globalThis[COACH_VALG_GLOBAL] || (globalThis[COACH_VALG_GLOBAL] = {}) } catch { return {} }
}

// Coachens valg for atleten: true, false eller null (atletens eget valg).
export function coachensEnkelValg(athlete) {
  const v = athlete && typeof athlete === 'object' ? athlete.enkel_visning : undefined
  return typeof v === 'boolean' ? v : null
}

export function isEnkelVisning(athleteOrId, storage = globalThis.localStorage) {
  try {
    const rk = athleteOrId && typeof athleteOrId === 'object' ? athleteOrId : null
    const athleteId = rk ? rk.id : athleteOrId
    if (!athleteId) return false
    const hukommelse = coachValgHukommelse()
    if (rk) hukommelse[athleteId] = coachensEnkelValg(rk)
    const coach = hukommelse[athleteId]
    if (typeof coach === 'boolean') return coach
    if (!storage) return false
    return storage.getItem(enkelVisningKey(athleteId)) === '1'
  } catch {
    return false
  }
}

// Atletens eget valg på telefonen, uden coachens valg (Mig viser begge).
export function isEgetEnkelValg(athleteId, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId) return false
    return storage.getItem(enkelVisningKey(athleteId)) === '1'
  } catch {
    return false
  }
}

export function setEnkelVisning(athleteId, on, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId) return false
    if (on) storage.setItem(enkelVisningKey(athleteId), '1')
    else storage.removeItem(enkelVisningKey(athleteId))
    // Ordre 3239: Program følger valget med det samme, også når atleten går fra Mig direkte til Program uden om Hjem.
    markerEnkelProgram(athleteId, on === true)
    return true
  } catch {
    return false
  }
}

// "Ret" fra Hjem åbner passet i Program: ét signal i sessionStorage, læst og slettet én gang (som "Se ugen", ordre 2909).
export const ENKEL_RET_SIGNAL = 'entropi-enkel-ret-3190'
const sessionLager = () => { try { return globalThis.sessionStorage ?? null } catch { return null } }

export function sendRetSignal(sessionId, storage = sessionLager()) {
  try { storage?.setItem(ENKEL_RET_SIGNAL, String(sessionId)); return true } catch { return false }
}

export function laesRetSignal(storage = sessionLager()) {
  try {
    const id = storage?.getItem(ENKEL_RET_SIGNAL) ?? null
    if (id !== null) storage.removeItem(ENKEL_RET_SIGNAL)
    return id
  } catch { return null }
}

// Program (ProgramTab.jsx) læser valget fra hukommelsen, ikke fra lageret: slået fra må Program ingen lager-IO have.
// Kun Hjem (HomeSession) sætter det, og Hjem og Program er aldrig monteret samtidig, så Program skifter ikke midt i en visning.
export const ENKEL_PROGRAM_GLOBAL = '__entropiEnkelProgram3190'
export function markerEnkelProgram(athleteId, on) {
  if (!athleteId) return
  try { globalThis[ENKEL_PROGRAM_GLOBAL] = { ...(globalThis[ENKEL_PROGRAM_GLOBAL] || {}), [athleteId]: on === true } } catch { /* intet */ }
}

// Ordre 3245: Program i enkel visning når Hjems check-in uden om AthleteView (hash-låst, ingen ny prop): Hjem lægger sin
// faneskifter i hukommelsen, og Program kalder den. Uden den (Hjem aldrig set) vises ingen check-in-linje på Program.
export const ENKEL_HJEM_GLOBAL = '__entropiEnkelHjem3245'
export function markerEnkelHjem(gaa) {
  try { globalThis[ENKEL_HJEM_GLOBAL] = typeof gaa === 'function' ? gaa : undefined } catch { /* intet */ }
}
export function kanGaaTilHjem() { return typeof globalThis[ENKEL_HJEM_GLOBAL] === 'function' }
export function gaaTilHjem() {
  try { const gaa = globalThis[ENKEL_HJEM_GLOBAL]; if (typeof gaa !== 'function') return false; gaa(); return true } catch { return false }
}
