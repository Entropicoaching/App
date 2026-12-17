// Ordre 4391: Fortryd efter "Alle sæt klaret" for et sæt, der kun ligger i telefonens kø (uden net står det ikke i
// værtens sætliste, så "Fortryd spring over" kan ikke finde det). Køposten erstattes af en sletning på sættets
// række-id, som "Fortryd sidste sæt" gør (ordre 414): sættet sendes aldrig, og nåede det serveren, slettes det.
import { loadOfflineSets, queueUndoTombstone } from '../../../offlineSetQueue.js'

export function koePost(athleteId, key, storage) {
  try {
    const entry = athleteId ? loadOfflineSets(athleteId, storage)[key] : null
    return entry && entry.op !== 'delete' ? entry : null
  } catch { return null }
}

export function fortrydIKoe(athleteId, key, { exerciseId, setNumber }, storage) {
  const entry = koePost(athleteId, key, storage)
  if (!entry?.clientId) return false
  return !!queueUndoTombstone(athleteId, key, { exerciseId, setNumber, rowId: entry.clientId }, storage)
}
