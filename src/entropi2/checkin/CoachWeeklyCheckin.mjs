import * as React from 'react'
import { readLatestWeekly, sentDate, weeklyLine } from './weeklySend.mjs'

// Ordre 2949: coachen ser atletens seneste ugentlige check-in som tal under Parathed i dag.
// Én linje, kommentaren foldet ind. Ingen række, manglende tabel eller fejl: intet (ingen ny strøm, intet rødt).
const h = React.createElement
// Prøvernes syntetiske React har ingen effekt; så læses intet, og linjen vises ikke.
const useEffect = React.useEffect ?? (() => {})
const appClient = async () => (await import('../../supabase.js')).supabase
const mono = "'IBM Plex Mono', monospace"
const card = { padding: '0.9rem 1.1rem', marginBottom: '1.5rem', border: '1px solid #2a2a25', borderRadius: 4 }
const label = { fontFamily: mono, fontSize: '0.52rem', fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#4a4844', marginBottom: '0.3rem' }

export default function CoachWeeklyCheckin({ athleteId, client, read = readLatestWeekly }) {
  const [state, setState] = React.useState({ athleteId: null, row: null })
  useEffect(() => {
    let active = true
    setState({ athleteId: null, row: null })
    Promise.resolve(client ?? appClient())
      .then(resolved => read({ client: resolved, athleteId }))
      .then(result => { if (active) setState({ athleteId, row: result?.state === 'ready' ? result.row : null }) }, () => {})
    return () => { active = false }
  }, [athleteId, client, read])
  const row = state.athleteId === athleteId ? state.row : null
  const line = weeklyLine(row)
  if (!line) return null
  const sent = sentDate(row.sent_at)
  return h('div', { style: card, 'data-coach-weekly-checkin': '' },
    h('div', { style: label }, sent ? `Ugentligt check-in · sendt ${sent}` : 'Ugentligt check-in'),
    h('div', { style: { fontFamily: mono, fontSize: '0.8rem', color: '#edeae2' } }, line),
    row.comment ? h('details', { style: { marginTop: '0.5rem' } },
      h('summary', { style: { cursor: 'pointer', minHeight: 44, color: '#b8b4a8', fontSize: '0.8rem' } }, 'Læs kommentar'),
      h('p', { style: { color: '#b8b4a8', fontSize: '0.8rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', margin: '0.25rem 0 0' } }, row.comment)) : null)
}
