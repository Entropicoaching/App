// Ordre 3919: coachen ser, om atleten har set check-in-svaret og kostugen. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readReplySeen } from '../checkin/CoachWeeklyCheckin.mjs'
import { laesLaestStatus, checkinSetTekst, kostSetTekst, laestNote } from './laestStatus.mjs'

// Falsk PostgREST: eq, in, like (præfiks), gte, order og limit over rækker pr. tabel.
function client(tables, failing = []) {
  return { from: name => {
    const filters = []
    let order = null
    const q = {
      select: () => q,
      eq: (k, v) => { filters.push(r => r[k] === v); return q },
      in: (k, v) => { filters.push(r => v.includes(r[k])); return q },
      like: (k, v) => { const p = v.replace(/%$/, ''); filters.push(r => r[k].startsWith(p)); return q },
      gte: (k, v) => { filters.push(r => String(r[k]) >= v || Date.parse(r[k]) >= Date.parse(v)); return q },
      order: (k, o) => { order = [k, o?.ascending !== false]; return q },
      limit: async n => {
        if (failing.includes(name)) return { data: null, error: { code: 'PGRST205' } }
        let out = (tables[name] ?? []).filter(r => filters.every(f => f(r)))
        if (order) out = [...out].sort((a, b) => String(a[order[0]]).localeCompare(String(b[order[0]])) * (order[1] ? 1 : -1))
        return { data: out.slice(0, n), error: null }
      },
    }
    return q
  } }
}
const ID = '11111111-1111-4111-8111-111111111111'
const svar = (created_at, read_at) => ({ athlete_id: 'syn-a', sender_role: 'coach', created_at, read_at, content: 'Svar på dit check-in uge 50: syntetisk' })

test('check-in-kortet siger set med tid, ikke set eller intet', async () => {
  const row = { week_start: '2026-12-07' }
  const set = await readReplySeen({ client: client({ messages: [svar('2026-12-10T08:00:00Z', null), svar('2026-12-11T08:00:00Z', '2026-12-12T09:05:00Z')] }), athleteId: 'syn-a', row })
  assert.equal(set.readAt, '2026-12-12T09:05:00Z')
  assert.equal(checkinSetTekst({ checkin: set }), 'Check-in-svar læst af atleten 12. dec. kl. 10.05')
  const ikke = await readReplySeen({ client: client({ messages: [svar('2026-12-10T08:00:00Z', null)] }), athleteId: 'syn-a', row })
  assert.equal(checkinSetTekst({ checkin: ikke }), 'Check-in-svar ikke læst endnu')
  assert.equal(await readReplySeen({ client: client({ messages: [] }), athleteId: 'syn-a', row }), null)
  assert.equal(await readReplySeen({ client: client({ messages: [] }, ['messages']), athleteId: 'syn-a', row }), null)
  assert.equal(checkinSetTekst({}), null)
})

test('forsiden samler set-status for check-in-svar og kostuge pr. atlet', async () => {
  const dage = Array.from({ length: 7 }, (_, i) => `2026-12-${String(7 + i).padStart(2, '0')}`)
  const plans = dage.map((d, i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, athlete_id: 'syn-a', valid_from: d, status: 'godkendt' }))
  const versions = plans.map((p, i) => ({ id: `10000000-0000-4000-8000-00000000000${i}`, plan_id: p.id, version_no: 1, effective_from: p.valid_from,
    created_at: '2026-12-06T10:00:00Z', meals: [] }))
  const approvals = versions.map(v => ({ version_id: v.id, plan_id: v.plan_id, athlete_id: 'syn-a', approved_at: '2026-12-06T12:00:00Z', approval_kind: 'coach' }))
  const seen = versions.map(v => ({ version_id: v.id, athlete_id: 'syn-a', seen_at: '2026-12-08T07:00:00Z' }))
  const tables = { messages: [svar('2026-12-11T08:00:00Z', '2026-12-12T09:05:00Z')], kostplan_v1_plans: plans, kostplan_v1_versions: versions,
    kostplan_v1_approvals: approvals, kostplan_v1_seen: seen }
  const ud = await laesLaestStatus(client(tables), ['syn-a', 'syn-b'], '2026-12-12')
  assert.equal(ud['syn-b'], undefined)
  assert.equal(ud['syn-a'].checkin.readAt, '2026-12-12T09:05:00Z')
  assert.equal(kostSetTekst(ud['syn-a']), 'Kostuge læst af atleten 8. dec.')
  // Mangler set-tabellen, vises intet for kosten, men check-in-delen står.
  const uden = await laesLaestStatus(client(tables, ['kostplan_v1_seen']), ['syn-a'], '2026-12-12')
  assert.equal(uden['syn-a'].kost, undefined)
  assert.ok(uden['syn-a'].checkin)
  // Intet data eller ingen klient: tomt svar.
  assert.deepEqual(await laesLaestStatus(client({}), ['syn-a'], '2026-12-12'), {})
  assert.deepEqual(await laesLaestStatus(null, ['syn-a'], '2026-12-12'), {})
  assert.equal(laestNote({ checkin: { readAt: '2026-12-12T09:05:00Z' }, kost: { seen: 'ikke' } }), 'Kostuge ikke læst endnu')
})
