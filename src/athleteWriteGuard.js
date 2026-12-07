// ORDRE 41 — fund #1: flere atlet-initierede skrivninger (besked-afsendelse,
// kostlog) er bare `await supabase.from(...).insert(...)` uden at kigge på
// `{ error }`. Ved et netværksdrop fortsætter koden alligevel som om det
// lykkedes — beskedfeltet ryddes, "logget"-tilstanden vises — mens skrivningen
// aldrig nåede databasen. Tavse fejl er dyrere end grimme fejl.
//
// runGuardedWrite kører skrivningen og kalder EKSPLICIT onError hvis den
// fejler, i stedet for at kalderen antager succes. Ren funktion (ingen UI-
// afhængighed), så den kan enhedstestes uden React.
//
// ORDRE 3199 (F14, F34): hang ét kald, blev kalderens pending stående (fx i
// nutrition/controller.mjs), og alle senere skrivninger blev afvist tavst til
// genindlæsning. Nu afgøres vagten altid: et kast fra run() og et kald, der ikke
// svarer inden WRITE_TIMEOUT_MS, går begge gennem onError og giver false, ligesom
// en almindelig { error }. Loftet ligger over supabase.js' 12 s fetch-loft plus
// et token-refresh foran kaldet (endnu 12 s), så netværkslagets egen fejl
// normalt når frem først, og en skrivning der stadig lander ikke meldes fejlet.
export const WRITE_TIMEOUT_MS = 30000

// ORDRE 3206 (F21): appUpdate.js må ikke genindlæse midt i en vagtet skrivning.
// Tælleren følger runGuardedWrite og falder altid igen (finally), også ved kast
// og timeout, så en ventende opdatering aldrig hænger længere end vagten selv.
let pendingWrites = 0

export function hasPendingGuardedWrite() {
  return pendingWrites > 0
}

export async function runGuardedWrite(run, onError, timeoutMs = WRITE_TIMEOUT_MS) {
  let timer, error
  pendingWrites += 1
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Skrivningen svarede ikke inden ${timeoutMs} ms`)), timeoutMs)
    })
    // Et svar uden { error }-form (fx undefined) kaster her og tæller som fejl,
    // så en ubekræftet skrivning aldrig vises som gemt.
    ;({ error } = await Promise.race([Promise.resolve().then(run), timeout]))
  } catch (thrown) {
    error = thrown ?? new Error('Skrivningen fejlede')
  } finally {
    clearTimeout(timer)
    pendingWrites -= 1
  }
  if (error) {
    onError(error)
    return false
  }
  return true
}
