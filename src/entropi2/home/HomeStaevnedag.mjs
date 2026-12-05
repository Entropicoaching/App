import { createElement as h, useEffect, useState } from 'react'
import { homeStyles as s } from './homeStyles.mjs'
import { calendarDay } from '../../calendarDate.js'
import AthleteMeetDay from '../staevne/atlet/AthleteMeetDay.mjs'
import { plansFromMeetPlan, sendMeetResults } from '../staevne/atlet/athleteMeetSend.mjs'

// Ordre 2958: på selve stævnedagen åbner atleten stævnedagen fra Hjem, taster forsøg og sender dem til coachen.
// Coachens forsøg læses fra meet_plans; klienten hentes først ved kald, aldrig ved import.
export async function readMeetPlan({ athleteId, client } = {}) {
  const database = client ?? (await import('../../supabase.js')).supabase
  const { data, error } = await database.from('meet_plans').select('*').eq('athlete_id', athleteId).maybeSingle()
  if (error) throw error
  return data ?? null
}

export const isMeetDay = (athlete, now = new Date()) => typeof athlete?.competition_date === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(athlete.competition_date) && calendarDay(now) === athlete.competition_date

export default function HomeStaevnedag({ athlete, now, client, storage, readPlan = readMeetPlan, send = sendMeetResults }) {
  const athleteId = athlete?.id
  const meetDate = isMeetDay(athlete, now ?? new Date()) ? athlete.competition_date : null
  const [open, setOpen] = useState(false)
  const [plan, setPlan] = useState(null)
  useEffect(() => {
    if (!open || !athleteId || !meetDate) return
    let active = true
    setPlan({ athleteId, status: 'loading' })
    Promise.resolve().then(() => readPlan({ athleteId, client })).then(
      row => { if (active) setPlan({ athleteId, status: 'ready', row }) },
      () => { if (active) setPlan({ athleteId, status: 'error' }) })
    return () => { active = false }
  }, [open, athleteId, meetDate, readPlan, client])
  if (!athleteId || !meetDate) return null
  const shown = plan?.athleteId === athleteId ? plan : null
  return h('section', { style: s.card, 'aria-label': 'Stævnedag', 'data-staevnedag-hjem': '' },
    h('p', { style: s.eyebrow }, 'Stævne i dag'),
    h('button', { type: 'button', style: { ...s.secondary, marginTop: 0, textAlign: 'left', borderColor: '#c8923a' },
      'aria-expanded': open, onClick: () => setOpen(value => !value) },
    open ? 'Luk stævnedagen' : 'Åbn stævnedagen · tast dine forsøg'),
    open && (!shown || shown.status === 'loading'
      ? h('p', { role: 'status', style: s.text }, 'Henter coachens plan …')
      : h(AthleteMeetDay, { enabled: true, athleteId, meetId: meetDate, storage,
        error: shown.status === 'error',
        planRevision: String(shown.row?.updated_at ?? shown.row?.id ?? 'plan'),
        plans: shown.status === 'ready' && shown.row ? plansFromMeetPlan(shown.row) : null,
        onSend: ({ plans, results }) => send({ client, athleteId, meetDate, plans, results }) })))
}
