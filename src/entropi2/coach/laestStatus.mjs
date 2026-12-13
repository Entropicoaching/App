import { useEffect, useState } from 'react'
import { REPLY_PREFIX } from '../checkin/checkinSvar.mjs'
import { weekModel, plusDage } from '../kostplan/coach/claudeWeekModel.mjs'
import { civil } from './kostKlienter.mjs'

// Ordre 3919 (Marc 12. dec.: "vi skal udvikle på coach og feedback siden"): coachen ser på forsiden, om atleten har set
// check-in-svaret og kostugen. Check-in-svaret er en coachbesked i messages (read_at, sat når atleten åbner sporet);
// kostugen er kostplan_v1_seen. Kun læsning af kolonner og tabeller, der findes i produktion. Fejl, manglende tabel
// eller for mange rækker giver intet for den del (ingen rød fejl, ingen gæt).
export const CHECKIN_SVAR_DAGE = 14
const MAX_RAEKKER = 500
const klokken = new Intl.DateTimeFormat('da-DK', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Copenhagen' })
const dato = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'Europe/Copenhagen' })
const harKlient = client => client && typeof client.from === 'function'
const raekker = result => !result || result.error || !Array.isArray(result.data) || result.data.length > MAX_RAEKKER ? null : result.data
const stamp = value => typeof value === 'string' ? Date.parse(value) : NaN

// Ordre 3976: appen bruger kun to formuleringer om læst-status.
export const LAEST = 'Læst'
export const IKKE_LAEST = 'Ikke læst endnu'
export const laestLabel = readAt => Number.isFinite(stamp(readAt)) ? LAEST : IKKE_LAEST

// Ordre 3999: "Læst" siger altid, hvem der har læst. Coachen har læst atletens besked: "Læst af coach" (messages.read_by_coach).
// Atleten har læst coachens svar: "Læst af atleten" (messages.read_at). "Set" bruges kun om kostugen.
export const LAEST_AF_COACH = 'Læst af coach'
export const LAEST_AF_ATLETEN = 'Læst af atleten'
export const laestAfCoachLabel = readByCoach => readByCoach === true ? LAEST_AF_COACH : null

export function checkinSetTekst(laest) {
  if (!laest?.checkin) return null
  const ms = stamp(laest.checkin.readAt)
  return Number.isFinite(ms) ? `Check-in-svar: ${LAEST_AF_ATLETEN} ${dato.format(new Date(ms))} kl. ${klokken.format(new Date(ms))}` : `Check-in-svar: ${IKKE_LAEST}`
}

export function kostSetTekst(laest) {
  const kost = laest?.kost
  if (!kost) return null
  if (kost.seen === 'set') return `Kostuge: ${LAEST} ${dato.format(new Date(`${kost.seenOn}T12:00:00Z`))}`
  if (kost.seen === 'delvist') return `Kostuge: ${IKKE_LAEST} (${kost.seenDays} af 7 dage læst)`
  return kost.seen === 'ikke' ? `Kostuge: ${IKKE_LAEST}` : null
}

// Rækkens korte linje: det, atleten ikke har set, før det, hun har.
export const laestNote = laest => [checkinSetTekst(laest), kostSetTekst(laest)].filter(Boolean)
  .sort((a, b) => b.includes(IKKE_LAEST) - a.includes(IKKE_LAEST))[0] ?? null

async function laesCheckin(client, ids, today) {
  const from = `${plusDage(today, -CHECKIN_SVAR_DAGE)}T00:00:00Z`
  const data = raekker(await client.from('messages').select('athlete_id,created_at,read_at')
    .in('athlete_id', ids).eq('sender_role', 'coach').like('content', `${REPLY_PREFIX}%`).gte('created_at', from)
    .order('created_at', { ascending: false }).limit(MAX_RAEKKER + 1))
  const out = {}
  for (const row of data ?? []) if (!out[row.athlete_id] && Number.isFinite(stamp(row.created_at))) out[row.athlete_id] = { readAt: row.read_at ?? null }
  return out
}

async function laesKost(client, ids, today) {
  const from = plusDage(today, -13)
  const plans = raekker(await client.from('kostplan_v1_plans').select('id,athlete_id,valid_from,status')
    .in('athlete_id', ids).gte('valid_from', from).limit(MAX_RAEKKER + 1))
  if (!plans?.length) return {}
  const planIds = plans.map(p => p.id)
  const versions = raekker(await client.from('kostplan_v1_versions').select('id,plan_id,version_no,effective_from,created_at')
    .in('plan_id', planIds).limit(MAX_RAEKKER + 1))
  const approvals = raekker(await client.from('kostplan_v1_approvals').select('version_id,plan_id,athlete_id,approved_at,approval_kind')
    .in('plan_id', planIds).limit(MAX_RAEKKER + 1))
  const seen = versions?.length ? raekker(await client.from('kostplan_v1_seen').select('version_id,athlete_id,seen_at')
    .in('version_id', versions.map(v => v.id)).limit(MAX_RAEKKER + 1)) : null
  if (!versions || !approvals || !seen) return {}
  const out = {}
  for (const id of ids) {
    try {
      const own = new Set(plans.filter(p => p.athlete_id === id).map(p => p.id))
      const week = weekModel({ plans: plans.filter(p => p.athlete_id === id), versions: versions.filter(v => own.has(v.plan_id)),
        approvals: approvals.filter(a => a.athlete_id === id), seen: seen.filter(s => s.athlete_id === id), athlete: { id }, today, from })
      if (week.state === 'ready' && week.seen) out[id] = { seen: week.seen, seenDays: week.seenDays, seenOn: week.seenOn }
    } catch { /* en atlet, der ikke kan regnes, får intet mærke */ }
  }
  return out
}

// { [athleteId]: { checkin?: { readAt }, kost?: { seen, seenDays, seenOn } } }. Hver del læses for sig.
export async function laesLaestStatus(client, athleteIds, today) {
  const ids = Array.isArray(athleteIds) ? athleteIds.filter(id => typeof id === 'string' && id) : []
  if (!harKlient(client) || !ids.length || !civil(today)) return {}
  const [checkin, kost] = await Promise.all([laesCheckin(client, ids, today).catch(() => ({})), laesKost(client, ids, today).catch(() => ({}))])
  const out = {}
  for (const id of ids) if (checkin[id] || kost[id]) out[id] = { ...(checkin[id] ? { checkin: checkin[id] } : {}), ...(kost[id] ? { kost: kost[id] } : {}) }
  return out
}

export function useLaestStatus({ client, athleteIds, day }) {
  const [result, setResult] = useState(null)
  const ids = Array.isArray(athleteIds) ? [...athleteIds].sort() : []
  const key = client && civil(day) && ids.length ? JSON.stringify([day, ids]) : null
  useEffect(() => {
    setResult(null)
    if (!key) return undefined
    let active = true
    const [keyDay, keyIds] = JSON.parse(key)
    laesLaestStatus(client, keyIds, keyDay).then(set => { if (active) setResult({ key, set }) }, () => {})
    return () => { active = false }
  }, [key, client])
  return result?.key === key ? result.set : null
}
