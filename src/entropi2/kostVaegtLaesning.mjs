import { useEffect, useState } from 'react'

// ORDRE 2600: flyttet uændret fra kostMaalKobling.mjs. Dashboard kalder hooken ved hver visning, mens selve kostfanen
// (CoachKostMaal) hentes som egen chunk, først når fanen bruges.
// Effektens krop: læser vægtloggen for den valgte atlet (samme select som den eksisterende læser:
// weight_logs, athlete_id, nyeste først, højst 90) og melder status MED rækkerne for netop den
// læsning. Et svar efter annullering afleveres aldrig og rører ingen fælles state, så et sent svar
// fra en tidligere atlet kan ikke blande sig med den nye atlets skærm. Kun et svar uden error og
// med en liste er en komplet læsning; alt andet er en fejl, aldrig "ingen vejninger".
export function startKostVaegt({ enabled, athleteId, client }, onStatus) {
  if (enabled !== true || athleteId == null || typeof client?.from !== 'function') return undefined
  let current = true
  onStatus({ athleteId, state: 'loading' })
  Promise.resolve().then(() => client.from('weight_logs').select('*').eq('athlete_id', athleteId)
    .order('logged_at', { ascending: false }).limit(90)).then(
    result => {
      if (!current) return
      if (!result || result.error || !Array.isArray(result.data)) onStatus({ athleteId, state: 'error' })
      else onStatus({ athleteId, state: 'ready', rows: result.data })
    },
    () => { if (current) onStatus({ athleteId, state: 'error' }) })
  return () => { current = false }
}

export function useEntropi2KostVaegt({ enabled, athleteId, client }) {
  const [status, setStatus] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const live = enabled === true ? athleteId : undefined
  // Genforsøg gentager kun den eksisterende, afgrænsede læsning.
  useEffect(() => startKostVaegt({ enabled, athleteId: live, client }, setStatus), [enabled, live, client, attempt])
  return status && { ...status, retry: () => setAttempt(value => value + 1) }
}
