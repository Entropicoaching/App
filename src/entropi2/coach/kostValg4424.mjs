import { useEffect, useState } from 'react'
import { civil } from './kostKlienter.mjs'

// Ordre 4424: coachen ser pr. atlet én linje om næste uges retter: "Valgt" eller "Ikke valgt endnu", og atletens ønsker.
// Kun atleter med retter at vælge imellem eller med ønsker får en linje. Læses som laestStatus; fejl giver ingen linjer.
// Modellen (med valg4423 og fødevaretabellen) hentes med lazy import, så coachens start ikke bliver tungere.
export function kostValgLinjer({ ugeDage, vaelgSkridt, alleValgt, oenskeTekst, VALGT, IKKE_VALGT }, uge, oensker, athleteIds) {
  const ud = {}
  for (const id of athleteIds) {
    const skridt = vaelgSkridt(ugeDage((uge?.dage ?? []).filter(d => d.athleteId === id), uge?.alternativer ?? []), uge?.alternativer ?? [], uge?.valg ?? [])
    const oensk = oenskeTekst((oensker ?? []).filter(o => o.athlete_id === id).slice(0, 6))
    const dele = [skridt.length && `Retter til næste uge: ${alleValgt(skridt) ? VALGT : IKKE_VALGT}`, oensk && `Kost: ${oensk}`].filter(Boolean)
    if (dele.length) ud[id] = dele.join(' · ')
  }
  return ud
}

export async function laesKostValg(client, athleteIds, day) {
  const model = await import('../kostplan/atlet/vaelgModel4424.mjs'), { laesNaesteUge, laesOensker } = model
  const [uge, oensker] = await Promise.all([laesNaesteUge({ client, athleteIds, today: day }), laesOensker(client, athleteIds).catch(() => [])])
  return kostValgLinjer(model, uge, oensker, athleteIds)
}

export function useKostValg({ client, athleteIds, day }) {
  const [result, setResult] = useState(null)
  const ids = Array.isArray(athleteIds) ? [...athleteIds].sort() : []
  const key = client && civil(day) && ids.length ? JSON.stringify([day, ids]) : null
  useEffect(() => {
    setResult(null)
    if (!key) return undefined
    let active = true
    const [keyDay, keyIds] = JSON.parse(key)
    laesKostValg(client, keyIds, keyDay).then(set => { if (active) setResult({ key, set }) }, () => {})
    return () => { active = false }
  }, [key, client])
  return result?.key === key ? result.set : null
}
