import { createElement as h, useEffect, useRef, useState } from 'react'
import { readWeekNutrition, weekTargetLine, syncCoachTargets } from './coachData.mjs'

// U7 del 4: under en række i "Kræver dit blik" står ugens kost mod det mål, der gjaldt den
// uge, når nutrition_targets_v1 findes og der er loggede dage. Ellers intet, som i U6.
export function WeekTargetLine({ client, athleteId, day, read = readWeekNutrition }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    setData(null)
    if (!client || !athleteId || !day) return undefined
    let active = true
    Promise.resolve(read({ client, athleteId, day })).then(result => { if (active) setData({ athleteId, day, result }) },
      () => { if (active) setData({ athleteId, day, result: null }) })
    return () => { active = false }
  }, [client, athleteId, day, read])
  if (data?.athleteId !== athleteId || data.day !== day || !data.result) return null
  const line = weekTargetLine({ ...data.result, day })
  return line && h('p', { 'data-u7-week-target': athleteId, style: { margin: '0 0 12px', paddingInline: 4, color: '#b9b4a8' } }, line.text)
}

// Coachens nuværende mål (athletes.kcal_target/protein_target fra coachNutrition) dateres én
// gang pr. ændring. Uden tabellen sker intet. Fejler det, huskes det ikke som sendt: coachen
// får én besked, og næste visning eller tryk på "Prøv igen" prøver én gang til (ingen løkke).
export function useTargetSync({ enabled, client, targets, day }) {
  const done = useRef('')
  const [failed, setFailed] = useState('')
  const [attempt, setAttempt] = useState(0)
  const signature = enabled && client && day && Array.isArray(targets)
    ? `${day}|${targets.map(t => `${t?.athlete_id}:${t?.kcal_target}:${t?.protein_target}`).sort().join(',')}` : ''
  const latest = useRef(targets)
  latest.current = targets
  useEffect(() => {
    if (!signature || done.current === signature) return undefined
    done.current = signature
    let active = true
    const fail = () => { done.current = ''; if (active) setFailed(signature) }
    syncCoachTargets({ client, targets: latest.current, day }).then(
      result => { if (result === 'error') fail(); else if (active) setFailed('') }, fail)
    return () => { active = false }
  }, [signature, client, day, attempt])
  return { failed: Boolean(signature) && failed === signature, retry: () => { setFailed(''); setAttempt(n => n + 1) } }
}

export function TargetSyncNotice({ sync }) {
  if (!sync?.failed) return null
  return h('p', { role: 'alert', 'data-u7-target-sync-failed': '', style: { margin: '0 0 12px', paddingInline: 4, color: '#b9b4a8' } },
    'Atletens kostmål kunne ikke gemmes. ', h('button', { type: 'button', onClick: sync.retry }, 'Prøv igen'))
}
