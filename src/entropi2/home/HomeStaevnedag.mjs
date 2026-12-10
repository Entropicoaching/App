import { createElement as h, useEffect, useState } from 'react'
import { homeStyles as s } from './homeStyles.mjs'
import { calendarDay } from '../../calendarDate.js'

// Ordre 2958: på selve stævnedagen åbner atleten stævnedagen fra Hjem, taster forsøg og sender dem til coachen.
// Coachens forsøg læses fra meet_plans; klienten hentes først ved kald, aldrig ved import.
// Ordre 3798 (3781): meet_plans har én række pr. atlet og ingen stævnedato. Flytter coachen
// competition_date efter et stævne uden at rette planen, hører planen til det gamle stævne.
// Er et tidligere stævne afholdt samme dag som eller efter planens sidste gem, vises ingen plan.
export async function readMeetPlan({ athleteId, meetDate, client } = {}) {
  const database = client ?? (await import('../../supabase.js')).supabase
  const { data, error } = await database.from('meet_plans').select('*').eq('athlete_id', athleteId).maybeSingle()
  if (error) throw error
  if (!data || typeof meetDate !== 'string' || calendarDay(meetDate) !== meetDate) return data ?? null
  const planDay = data.updated_at ? calendarDay(data.updated_at) : null
  let query = database.from('meet_results').select('meet_date').eq('athlete_id', athleteId).lt('meet_date', meetDate)
  if (planDay) query = query.gte('meet_date', planDay)
  const { data: earlier, error: earlierError } = await query.limit(1)
  if (earlierError) throw earlierError
  return earlier?.length ? null : data
}

// Stævnedagen og afsenderen hentes først, når atleten åbner kortet, så Hjem ikke bliver tungere (bundleStoerrelse).
export const loadMeetDay = () => Promise.all([
  import('../staevne/atlet/AthleteMeetDay.mjs'), import('../staevne/atlet/athleteMeetSend.mjs'),
]).then(([day, sender]) => ({ AthleteMeetDay: day.default, plansFromMeetPlan: sender.plansFromMeetPlan,
  sendMeetResults: sender.sendMeetResults }))

export const isMeetDay = (athlete, now = new Date()) => typeof athlete?.competition_date === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(athlete.competition_date) && calendarDay(now) === athlete.competition_date

export default function HomeStaevnedag({ athlete, now, client, storage, readPlan = readMeetPlan, load = loadMeetDay, send }) {
  const athleteId = athlete?.id
  const meetDate = isMeetDay(athlete, now ?? new Date()) ? athlete.competition_date : null
  const [open, setOpen] = useState(false)
  const [plan, setPlan] = useState(null)
  useEffect(() => {
    if (!open || !athleteId || !meetDate) return
    let active = true
    setPlan({ athleteId, status: 'loading' })
    Promise.resolve().then(() => load()).then(
      mod => Promise.resolve().then(() => readPlan({ athleteId, meetDate, client })).then(
        row => { if (active) setPlan({ athleteId, status: 'ready', row, mod }) },
        () => { if (active) setPlan({ athleteId, status: 'error', mod }) }),
      () => { if (active) setPlan({ athleteId, status: 'unloaded' }) })
    return () => { active = false }
  }, [open, athleteId, meetDate, readPlan, load, client])
  if (!athleteId || !meetDate) return null
  const shown = plan?.athleteId === athleteId ? plan : null
  const mod = shown?.mod
  return h('section', { style: s.card, 'aria-label': 'Stævnedag', 'data-staevnedag-hjem': '' },
    h('p', { style: s.eyebrow }, 'Stævne i dag'),
    h('button', { type: 'button', style: { ...s.secondary, marginTop: 0, textAlign: 'left', borderColor: '#c8923a' },
      'aria-expanded': open, onClick: () => setOpen(value => !value) },
    open ? 'Luk stævnedagen' : 'Åbn stævnedagen · tast dine forsøg'),
    open && (!shown || shown.status === 'loading'
      ? h('p', { role: 'status', style: s.text }, 'Henter coachens plan …')
      : !mod
        ? h('p', { role: 'alert', style: s.text }, 'Stævnedagen kunne ikke åbnes lige nu. Prøv igen om lidt.')
        : h(mod.AthleteMeetDay, { enabled: true, athleteId, meetId: meetDate, storage,
          error: shown.status === 'error',
          planRevision: String(shown.row?.updated_at ?? shown.row?.id ?? 'plan'),
          plans: shown.status === 'ready' && shown.row ? mod.plansFromMeetPlan(shown.row) : null,
          onSend: ({ plans, results }) => (send ?? mod.sendMeetResults)({ client, athleteId, meetDate, plans, results }) })))
}
