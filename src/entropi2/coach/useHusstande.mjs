// Ordre 4191: coachens husstande (egne klienter, der er koblet på hinanden i Kost, Fælles). Ét opslag pr. klientliste
// via funktionen kost_husstand_v1_coach_oversigt; mangler den, er svaret tomt, og forsiden er som før.
import { useEffect, useState } from 'react'
import { laesCoachHusstande, husstandOpslag } from '../kostplan/praeferencer/praefKlient.mjs'

// 4394: version læser igen, når coachen har koblet eller fjernet en kobling.
export function useHusstande({ client, athleteIds, version = 0 }) {
  const [result, setResult] = useState(null)
  const ids = Array.isArray(athleteIds) ? [...athleteIds].sort() : []
  const key = client && ids.length ? JSON.stringify(ids) : null
  useEffect(() => {
    setResult(null)
    if (!key) return undefined
    let active = true
    laesCoachHusstande(client).then(rows => { if (active) setResult({ key, map: husstandOpslag(rows) }) }, () => {})
    return () => { active = false }
  }, [key, client, version])
  return result?.key === key ? result.map : null
}
