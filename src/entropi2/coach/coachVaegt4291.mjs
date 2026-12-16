import { useEffect, useState } from 'react'
import { addCalendarDays } from '../../calendarDate.js'
import { weightTrend } from '../tracking/weightTrend.mjs'

// Ordre 4291: coachens atletkort får ugens vægt fra rigtige vejninger. Samme tabel og kolonner som
// Kost & mål og Uge for uge (weight_logs: athlete_id, weight, logged_at, created_at), men én samlet
// læsning for alle forsidens atleter og kun de seneste 14 dage. Dagsreglen (seneste created_at vinder
// en dag) er weightTrend's; snit, ændring og ord regnes bagefter af ugeVaegt i atletkortet.
const LOFT = 1000
const civil = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

// Rækkerne eller null ved fejl, manglende svar eller ramt loft (så vises intet, aldrig et halvt tal).
export async function laesCoachVaegt(client, athleteIds, day) {
  const ids = Array.isArray(athleteIds) ? [...new Set(athleteIds.filter(id => typeof id === 'string' && id))] : []
  if (!client || typeof client.from !== 'function' || !ids.length || !civil(day)) return null
  try {
    const result = await client.from('weight_logs').select('athlete_id,weight,logged_at,created_at')
      .in('athlete_id', ids).gte('logged_at', addCalendarDays(day, -13)).lte('logged_at', day).limit(LOFT)
    if (!result || result.error || !Array.isArray(result.data) || result.data.length >= LOFT) return null
    return result.data
  } catch {
    return null
  }
}

// Ren omsætning til den coachAnalysis, coachWorkspaceModel allerede læser (byAthlete[id].cardWeight).
// Atleter uden vejninger får points: [] og dermed ingen vægtlinje i kortet.
export function coachVaegtAnalyse({ coachId, day, athleteIds, rows }) {
  if (typeof coachId !== 'string' || !coachId || !civil(day) || !Array.isArray(athleteIds) || !Array.isArray(rows)) return null
  const from = addCalendarDays(day, -13)
  const byAthlete = {}
  for (const id of athleteIds) {
    const points = weightTrend(rows, id, day).daily
      .filter(d => civil(d.date) && d.date >= from && d.date <= day)
      .map(d => ({ day: d.date, kg: d.weight }))
    byAthlete[id] = { athleteId: id, day, state: 'ready', complete: true,
      cardWeight: { athleteId: id, day, state: 'ready', complete: true, from, through: day, points } }
  }
  return { coachId, day, athleteIds: [...athleteIds], state: 'ready', byAthlete }
}

export function useCoachVaegt({ enabled, client, coachId, athleteIds, day }) {
  const [result, setResult] = useState(null)
  const ids = Array.isArray(athleteIds) ? [...athleteIds].sort() : []
  const key = enabled === true && client && coachId && civil(day) && ids.length ? JSON.stringify([coachId, day, ids]) : null
  useEffect(() => {
    if (!key) return undefined
    let active = true
    const [keyCoach, keyDay, keyIds] = JSON.parse(key)
    laesCoachVaegt(client, keyIds, keyDay).then(rows => {
      if (active) setResult({ key, value: rows ? coachVaegtAnalyse({ coachId: keyCoach, day: keyDay, athleteIds: keyIds, rows }) : null })
    }, () => {})
    return () => { active = false }
  }, [key, client])
  return result?.key === key ? result.value : null
}
