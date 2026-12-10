// Ordre 3783: en ny atlet uden program så aldrig programmet, som coachen tildelte, mens appen var åben;
// programmet blev kun læst ved login. Som kostpakken (kostPakkeLive.mjs, ordre 3051) læses et tomt program igen,
// når atleten skifter til Hjem, og når appen kommer i forgrunden, højst én læsning pr. 60 s pr. atlet.
// Første gang en atlet ses uden program, tæller login-læsningen med, så der ikke læses to gange i træk.
export const PROGRAM_LIVE_MS = 60000

const sidst = new Map()

export function nulstilProgramLive() { sidst.clear() }

// Giver true, når en ny læsning må sættes i gang nu.
export function maaLaeseProgram(athleteId, at = Date.now()) {
  if (typeof athleteId !== 'string' || !athleteId) return false
  const forrige = sidst.get(athleteId)
  if (forrige != null && at - forrige < PROGRAM_LIVE_MS) return false
  sidst.set(athleteId, at)
  return forrige != null
}
