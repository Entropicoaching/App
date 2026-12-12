// Ordre 3929: coachens opfølgning (3926 rullede den tilbage, fordi den var usynlig i Entropi 2) på Entropi 2-forsiden.
// Tændt som standard; ?coachFollowUp=0 slukker. Marks gemmes kun i coachens egen browser (ingen tabel, ingen migration).
import { useEffect, useState } from 'react'
import { loadFollowUps, saveFollowUp, validCoachScope } from '../../dashboard/coachFollowUp.mjs'

export const COACH_FOLLOW_UP_E2_ENABLED = true
export function coachFollowUpE2Flag(search = '') {
  return new URLSearchParams(search).get('coachFollowUp') !== '0'
}

const browserStorage = () => { try { return globalThis.localStorage } catch { return undefined } }
const urlSearch = () => typeof window === 'undefined' ? '' : window.location?.search ?? ''

export function useFoelgOp({ coachId, enabled = coachFollowUpE2Flag(urlSearch()) }) {
  const on = enabled === true && validCoachScope(coachId)
  const [state, setState] = useState(() => on ? loadFollowUps(browserStorage(), coachId) : null)
  useEffect(() => { setState(on ? loadFollowUps(browserStorage(), coachId) : null) }, [on, coachId])
  if (!on || !state) return null
  return {
    ...state,
    save(athletes, athleteId, note, remove = false) {
      const result = saveFollowUp({ storage: browserStorage(), coachId, athletes, athleteId, note, remove })
      setState(previous => result.error ? { ...previous, error: result.error } : result)
      return !result.error
    },
    retry() { setState(loadFollowUps(browserStorage(), coachId)) },
  }
}

// Rækkens note: "Følg op" eller "Følg op: <note>"; vigtigere end alle andre noter, fordi coachen selv har sat den.
export const foelgOpNote = (foelgOp, id) => {
  if (!foelgOp || !Object.prototype.hasOwnProperty.call(foelgOp.marks, id)) return null
  return foelgOp.marks[id] ? `Følg op: ${foelgOp.marks[id]}` : 'Følg op'
}
