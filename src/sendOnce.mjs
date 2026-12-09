// U2: én afsendelse ad gangen pr. nøgle. Et dobbelttryk eller to Enter i samme
// øjeblik giver ikke to rækker, heller ikke når React-state endnu ikke er
// opdateret mellem trykkene. Nøglen frigives, når skrivningen er afgjort.
//
// ORDRE 3374 (F26): hang write() for evigt, blev nøglen stående, og knappen
// forblev låst. Nu frigives nøglen senest efter SEND_TIMEOUT_MS, og kalderen får
// en fejl at vise, som et kast fra write(). Loftet ligger lidt over
// runGuardedWrite's 30 s (3199), så vagtens egen onError-visning kommer først;
// her er det bagstopperen for kald uden vagt (fx en hængende læsning).
// Et svar, der kommer efter loftet, kasseres og udløser intet; en ny afsendelse
// på samme nøgle kan have overtaget, og den røres ikke.
import { WRITE_TIMEOUT_MS } from './athleteWriteGuard.js'

export const SEND_TIMEOUT_MS = WRITE_TIMEOUT_MS + 5000

const active = new Map()

export async function sendOnce(key, write, timeoutMs = SEND_TIMEOUT_MS) {
  if (active.has(key)) return false
  const token = {}
  active.set(key, token)
  let timer
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Afsendelsen svarede ikke inden ${timeoutMs} ms`)), timeoutMs)
    })
    const pending = Promise.resolve().then(write)
    pending.catch(() => {}) // et sent kast efter loftet er kasseret, ikke ubehandlet
    return await Promise.race([pending, timeout])
  } finally {
    clearTimeout(timer)
    if (active.get(key) === token) active.delete(key)
  }
}

// Ordre 3380a (F7): klientens eget id ved genforsøg bor i genforsoegsId.mjs; eksporteres også herfra, fordi
// beskedernes prøveharnesser kun lader sendOnce.mjs passere.
export { indsaetMedEgetId } from './genforsoegsId.mjs'
