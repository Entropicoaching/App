// Ordre 4242: coachdelen af u8-push svarede "GET messages: 400" i prod. PostgREST giver tidsstempler med "+00:00",
// og et ukodet "+" i en URL læses som mellemrum, så created_at=gte.<tid> blev ugyldigt. Prøven bruger en streng
// syntetisk PostgREST, der læser forespørgslen som den rigtige (URLSearchParams) og svarer 400 på et ugyldigt tidsstempel.
import test from 'node:test'
import assert from 'node:assert/strict'
import { runCoachSend, runAll } from '../../../supabase/functions-udkast/u8-push/handler.mjs'

const COACH = '42420000-0000-4000-8000-000000000c01'
const AT = new Date('2026-12-15T20:30:00Z') // kl. 21.30 dansk tid, uden for stille timer
const TID = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

function world() {
  const db = {
    coach_push_v1: [{ coach_id: COACH, aktiv: true, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00:00', stille_til: '07:00:00' }],
    // Sådan svarer PostgREST for timestamptz: mikrosekunder og "+00:00".
    coach_push_enheder_v1: [{ coach_id: COACH, endpoint: 'https://push.example.test/coach-1', p256dh: 'p', auth: 'a', created_at: '2026-12-15T19:12:34.123456+00:00' }],
    coach_push_log_v1: [],
    athletes: [{ id: 'a1', coach_id: COACH, hidden: false }],
    messages: [{ id: 'm1', athlete_id: 'a1', sender_role: 'athlete', read_by_coach: false, created_at: '2026-12-15T20:00:00.000000+00:00' }],
    video_analyses: [],
    weekly_checkin_v1: [],
    coach_signal_actions: [],
  }
  const urls = [], pushed = []
  const fetch = async (url, init = {}) => {
    const u = new URL(url)
    if (u.origin === 'https://push.example.test') { pushed.push(url); return new Response(null, { status: 201 }) }
    const table = u.pathname.replace('/rest/v1/', '')
    urls.push(`${init.method ?? 'GET'} ${table}?${u.search.slice(1)}`)
    if (init.method === 'POST') {
      const rows = JSON.parse(init.body)
      db[table].push(...rows)
      return new Response(JSON.stringify(rows), { status: 201 })
    }
    if (init.method === 'DELETE') return new Response(null, { status: 204 })
    let rows = db[table]
    for (const [col, op] of u.searchParams) {
      if (['select', 'order', 'limit', 'on_conflict'].includes(col)) continue
      const [kind, ...rest] = op.split('.'), value = rest.join('.')
      if (kind === 'gte' && (col === 'created_at' || col === 'sent_at')) {
        if (!TID.test(value)) return new Response(JSON.stringify({ code: '22007', message: `invalid input syntax for type timestamp with time zone: "${value}"` }), { status: 400 })
        rows = rows.filter(r => Date.parse(r[col]) >= Date.parse(value))
      } else if (kind === 'eq') rows = rows.filter(r => String(r[col]) === value)
      else if (kind === 'gte') rows = rows.filter(r => Number(r[col]) >= Number(value))
      else if (kind === 'in') rows = rows.filter(r => value.slice(1, -1).split(',').map(v => v.replace(/^"|"$/g, '')).includes(String(r[col])))
    }
    return new Response(JSON.stringify(rows), { status: 200 })
  }
  const env = name => ({ SUPABASE_URL: 'https://db.example.test', SUPABASE_SERVICE_ROLE_KEY: 'syntetisk' })[name]
  const db_ = async (path, { method = 'GET', body, prefer } = {}) => {
    const response = await fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: prefer ? { Prefer: prefer } : {} })
    if (!response.ok) throw Error(`${method} ${path.split('?')[0]}: ${response.status}`)
    return response.status === 204 ? [] : response.json()
  }
  const send = async subscription => { await fetch(subscription.endpoint, { method: 'POST' }); return { status: 201 } }
  return { db, urls, pushed, dbCall: db_, send }
}

test('u8pushCoach4242: tidsstempler i coachens forespørgsler er kodet, så "+00:00" ikke bliver et mellemrum', async () => {
  const w = world()
  await runCoachSend({ db: w.dbCall, now: AT, send: w.send })
  const tider = w.urls.filter(u => /^GET (messages|video_analyses|weekly_checkin_v1)\?/.test(u))
  assert.ok(tider.length >= 1)
  for (const u of tider) {
    const params = new URLSearchParams(u.split('?')[1])
    for (const [col, op] of params) if (op.startsWith('gte.') && /_at$/.test(col)) assert.match(op.slice(4), TID, u)
  }
})

test('u8pushCoach4242: GET messages giver ikke 400, og coachen får ét push for den ulæste besked', async () => {
  const w = world()
  const result = await runAll({ db: w.dbCall, now: AT, send: w.send }).catch(e => ({ kast: String(e.message) }))
  assert.equal(result.coach?.fejl, undefined, JSON.stringify(result))
  assert.equal(result.coach.pushed, 1)
  assert.equal(w.pushed.length, 1)
  assert.deepEqual(w.db.coach_push_log_v1.map(r => [r.kind, r.ref]), [['besked', 'm1']])
})
