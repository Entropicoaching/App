// Ordre 4108 (Rapport K fund 16): atletens egne mål og stævnedato fra athlete_goals_v1 i én kort linje på
// coachens atletside, over kortet Næste stævne. Uden tabel, uden række eller uden mål og stævne vises intet.
import { createElement as h, useEffect, useState } from 'react'
import { readRemoteGoals } from '../profile/profileGoalsStore.mjs'
import { goalDisplay } from '../profile/profileGoalsModel.mjs'

const appClient = async () => (await import('../../supabase.js')).supabase

export function atletMaalTekst(fields) {
  if (!fields) return null
  const shown = goalDisplay(fields)
  const parts = [shown.goal, shown.competition_date && `stævne ${shown.competition_date}`].filter(Boolean)
  return parts.length ? `Atletens mål: ${parts.join(' · ')}` : null
}

export default function AtletMaalLinje({ athleteId, client, style }) {
  const [text, setText] = useState(null)
  useEffect(() => {
    let live = true
    setText(null)
    if (athleteId) Promise.resolve(client ?? appClient()).then(c => readRemoteGoals(c, athleteId))
      .then(result => { if (live) setText(atletMaalTekst(result.fields)) }, () => {})
    return () => { live = false }
  }, [athleteId, client])
  return text ? h('p', { 'data-coach-atlet-maal': athleteId, style: { margin: '1rem 0 0', fontSize: '0.85rem', color: '#b9b4a8', ...style } }, text) : null
}
