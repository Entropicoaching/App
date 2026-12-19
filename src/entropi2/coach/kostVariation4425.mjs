import { useEffect, useState } from 'react'
import { civil } from './kostKlienter.mjs'

// Ordre 4425: coachen ser pr. atlet én linje for de sidste 7 dage ("3 dage tilpasset, 1 spist ude") og detaljerne bag ét tryk.
// Læses af kost_dag_afvigelser_v1; findes tabellen ikke, eller fejler læsningen, er der ingen linje. Modellen hentes med lazy import.
const plusDag = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)

export function kostVariationLinjer({ ugeLinje, ugeDetaljer }, rows, athleteIds) {
  const ud = {}
  for (const id of athleteIds) {
    const egne = (rows ?? []).filter(r => r.athlete_id === id)
    const linje = ugeLinje(egne)
    if (linje) ud[id] = { linje, detaljer: ugeDetaljer(egne) }
  }
  return ud
}

export async function laesKostVariation(client, athleteIds, day) {
  const model = await import('../kostplan/atlet/variation4425.mjs')
  const svar = await client.from('kost_dag_afvigelser_v1').select('athlete_id,dato,handlinger').in('athlete_id', athleteIds)
    .gte('dato', plusDag(day, -6)).lte('dato', day).limit(500)
  if (svar?.error) return {}
  return kostVariationLinjer(model, svar?.data ?? [], athleteIds)
}

export function useKostVariation({ client, athleteIds, day }) {
  const [result, setResult] = useState(null)
  const ids = Array.isArray(athleteIds) ? [...athleteIds].sort() : []
  const key = client && civil(day) && ids.length ? JSON.stringify([day, ids]) : null
  useEffect(() => {
    setResult(null)
    if (!key) return undefined
    let active = true
    const [keyDay, keyIds] = JSON.parse(key)
    laesKostVariation(client, keyIds, keyDay).then(set => { if (active) setResult({ key, set }) }, () => {})
    return () => { active = false }
  }, [key, client])
  return result?.key === key ? result.set : null
}
