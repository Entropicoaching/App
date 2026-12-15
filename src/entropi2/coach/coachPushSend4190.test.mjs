// Ordre 4190: edge-funktionen u8-push sender coachens samlede push, kun med kontakten til, kun til coachens enheder,
// aldrig to gange, aldrig i stille timer. Syntetisk PostgREST og push-tjeneste, ingen nøgler i repoet, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { runCoachSend, runAll } from '../../../supabase/functions-udkast/u8-push/handler.mjs'

const COACH = '41900000-0000-4000-8000-000000000c01', ANDEN = '41900000-0000-4000-8000-000000000c02'
const AT = new Date('2026-12-13T11:02:00Z') // kl. 12.02 dansk tid
const list_ = value => value.slice(1, -1).split(',').map(v => v.replace(/^"|"$/g, ''))
const filterRow = (row, [col, op]) => {
  const [kind, ...rest] = op.split('.'), value = decodeURIComponent(rest.join('.'))
  if (kind === 'eq') return String(row[col]) === value
  if (kind === 'gte') return typeof row[col] === 'number' ? row[col] >= Number(value) : String(row[col]) >= value
  if (kind === 'lte') return String(row[col]) <= value
  if (kind === 'is') return value === 'null' ? row[col] == null : String(row[col]) === value
  if (kind === 'in') return list_(value).includes(String(row[col]))
  throw Error(`ukendt filter ${op}`)
}
function world({ valg = {}, enheder = 2, missing = [] } = {}) {
  const db = {
    coach_push_v1: [{ coach_id: COACH, aktiv: true, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00:00', stille_til: '07:00:00', ...valg },
      // En anden coach med kontakten fra: får intet, selv med enheder.
      { coach_id: ANDEN, aktiv: false, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00:00', stille_til: '07:00:00' }],
    coach_push_enheder_v1: [...Array.from({ length: enheder }, (_, i) => ({ coach_id: COACH, endpoint: `https://push.example.test/coach-${i + 1}`, p256dh: 'p', auth: 'a', created_at: '2026-12-12T10:00:00.000Z' })),
      { coach_id: ANDEN, endpoint: 'https://push.example.test/anden', p256dh: 'p', auth: 'a', created_at: '2026-12-12T10:00:00.000Z' }],
    coach_push_log_v1: [],
    athletes: [{ id: 'a1', coach_id: COACH, hidden: false }, { id: 'a2', coach_id: COACH, hidden: false }, { id: 'a3', coach_id: COACH, hidden: true }, { id: 'b1', coach_id: ANDEN, hidden: false }],
    messages: [
      { id: 'm1', athlete_id: 'a1', sender_role: 'athlete', read_by_coach: false, created_at: '2026-12-13T10:30:00.000Z' },
      { id: 'm2', athlete_id: 'a1', sender_role: 'athlete', read_by_coach: true, created_at: '2026-12-13T10:31:00.000Z' },
      { id: 'm3', athlete_id: 'a1', sender_role: 'coach', read_by_coach: false, created_at: '2026-12-13T10:32:00.000Z' },
      { id: 'm4', athlete_id: 'a3', sender_role: 'athlete', read_by_coach: false, created_at: '2026-12-13T10:33:00.000Z' },
      { id: 'm5', athlete_id: 'b1', sender_role: 'athlete', read_by_coach: false, created_at: '2026-12-13T10:34:00.000Z' },
      { id: 'm6', athlete_id: 'a2', sender_role: 'athlete', read_by_coach: false, created_at: '2026-12-11T10:00:00.000Z' }],
    video_analyses: [
      { id: 'v1', athlete_id: 'a2', status: 'draft', source_mode: 'athlete_submission', created_at: '2026-12-13T10:40:00.000Z' },
      { id: 'v2', athlete_id: 'a2', status: 'shared', source_mode: 'athlete_submission', created_at: '2026-12-13T10:41:00.000Z' },
      { id: 'v3', athlete_id: 'a1', status: 'draft', source_mode: 'coach_upload', created_at: '2026-12-13T10:42:00.000Z' }],
    weekly_checkin_v1: [
      { id: 'c1', athlete_id: 'a1', week_start: '2026-12-07', sent_at: '2026-12-13T10:50:00.000Z', pain: 7 },
      { id: 'c2', athlete_id: 'a2', week_start: '2026-12-07', sent_at: '2026-12-13T10:51:00.000Z', pain: 4 },
      { id: 'c3', athlete_id: 'b1', week_start: '2026-12-07', sent_at: '2026-12-13T10:52:00.000Z', pain: 9 }],
    coach_signal_actions: [],
  }
  const pushed = [], rest = []
  let svar = () => 201
  const fetch = async (url, init = {}) => {
    const u = new URL(url)
    if (u.origin === 'https://push.example.test') { pushed.push({ endpoint: url, body: JSON.parse(init.body) }); return new Response(null, { status: svar(url) }) }
    const table = u.pathname.replace('/rest/v1/', '')
    rest.push(`${init.method ?? 'GET'} ${table}`)
    if (missing.includes(table)) return new Response(JSON.stringify({ code: 'PGRST205' }), { status: 404 })
    const filters = [...u.searchParams].filter(([k]) => !['select', 'order', 'limit', 'on_conflict'].includes(k))
    const rows = db[table]
    if (init.method === 'POST') {
      const inserted = []
      for (const row of JSON.parse(init.body)) {
        if (rows.some(r => r.coach_id === row.coach_id && r.kind === row.kind && r.ref === row.ref)) continue
        rows.push(row); inserted.push(row)
      }
      return new Response(JSON.stringify(inserted), { status: 201 })
    }
    if (init.method === 'DELETE') { db[table] = rows.filter(r => !filters.every(f => filterRow(r, f))); return new Response(null, { status: 204 }) }
    return new Response(JSON.stringify(rows.filter(r => filters.every(f => filterRow(r, f)))), { status: 200 })
  }
  const dbCall = async (path, { method = 'GET', body } = {}) => {
    const response = await fetch(`https://syntetisk.supabase.test/rest/v1/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) })
    if (!response.ok) throw Error(`${method} ${path.split('?')[0]}: ${response.status}`)
    const text = await response.text()
    return text ? JSON.parse(text) : null
  }
  // Afsendelsen uden kryptering: prøven ser på beskedens indhold; krypteringen er prøvet i u8Send.test.mjs.
  const send = (enhed, payload) => fetch(enhed.endpoint, { method: 'POST', body: payload }).then(r => ({ status: r.status, gone: r.status === 404 || r.status === 410 }))
  return { db, pushed, rest, dbCall, send, saetSvar: fn => { svar = fn } }
}
const INTET = { coaches: 0, pushed: 0, sent: 0, removed: 0, failed: 0, quiet: 0 }

test('4190 send: ét samlet push til coachens to enheder med det nye fra egne, synlige atleter; aldrig to gange', async () => {
  const w = world()
  const result = await runCoachSend({ db: w.dbCall, now: AT, send: w.send })
  assert.deepEqual(result, { coaches: 1, pushed: 1, sent: 2, removed: 0, failed: 0, quiet: 0 })
  assert.deepEqual(w.pushed.map(p => p.endpoint).sort(), ['https://push.example.test/coach-1', 'https://push.example.test/coach-2'])
  // m1 (ulæst atletbesked), v1 (udkast fra atlet), c1 (smerte 7). Ikke m2 (læst), m3 (coachens egen), m4 (skjult atlet), m5 (anden coach), m6 (før tilmeldingen),
  // v2 (delt), v3 (coachens upload), c2 (smerte 4), c3 (anden coach).
  assert.deepEqual(w.pushed[0].body, { title: 'Entropi · 3 nye', body: '1 ny besked, 1 video venter på feedback og 1 check-in med smerte 7/10. Tryk for at åbne.', url: '/', tag: 'coach-nyt', badge: 3 })
  assert.deepEqual(w.db.coach_push_log_v1.map(r => [r.kind, r.ref]), [['besked', 'm1'], ['video', 'v1'], ['checkin', 'c1']])
  // Den anden coach (kontakten fra) fik intet, og hendes atlet blev ikke læst.
  assert.ok(w.pushed.every(p => !p.endpoint.endsWith('anden')))
  // Næste kørsel: intet nyt, intet push.
  const igen = await runCoachSend({ db: w.dbCall, now: new Date(AT.getTime() + 300000), send: w.send })
  assert.deepEqual(igen, { coaches: 1, pushed: 0, sent: 0, removed: 0, failed: 0, quiet: 0 })
  assert.equal(w.pushed.length, 2)
  // En ny besked giver et nyt push med kun det nye, men tallet til ikonet er alt det åbne (m1 er stadig ulæst).
  w.db.messages.push({ id: 'm7', athlete_id: 'a2', sender_role: 'athlete', read_by_coach: false, created_at: '2026-12-13T11:05:00.000Z' })
  const tredje = await runCoachSend({ db: w.dbCall, now: new Date(AT.getTime() + 600000), send: w.send })
  assert.equal(tredje.pushed, 1)
  assert.deepEqual(w.pushed.at(-1).body, { title: 'Entropi · 1 ny', body: '1 ny besked. Tryk for at åbne.', url: '/', tag: 'coach-nyt', badge: 4 })
})

test('4190 send: Læst og Set i appen tæller ned; stille timer holder alt tilbage til bagefter', async () => {
  const w = world()
  // Coachen har læst beskeden og sat check-in'en som set, og videoen har fået feedback: intet nyt tilbage.
  w.db.messages[0].read_by_coach = true
  w.db.video_analyses[0].status = 'shared'
  w.db.coach_signal_actions.push({ coach_id: COACH, athlete_id: 'a1', detector: 'entropi2_checkin_set', acknowledged_at: '2026-12-13T10:55:00.000Z' })
  assert.deepEqual(await runCoachSend({ db: w.dbCall, now: AT, send: w.send }), { coaches: 1, pushed: 0, sent: 0, removed: 0, failed: 0, quiet: 0 })
  assert.deepEqual(w.pushed, [])
  // Stille timer 10 til 14: kl. 12.02 sendes intet, og loggen er tom, så det kommer kl. 14.
  const stille = world({ valg: { stille_fra: '10:00:00', stille_til: '14:00:00' } })
  assert.deepEqual(await runCoachSend({ db: stille.dbCall, now: AT, send: stille.send }), { coaches: 1, pushed: 0, sent: 0, removed: 0, failed: 0, quiet: 1 })
  assert.deepEqual([stille.pushed, stille.db.coach_push_log_v1], [[], []])
  assert.ok(!stille.rest.some(r => /messages|video_analyses|weekly_checkin_v1/.test(r)), 'i stille timer læses intet')
  const kl14 = await runCoachSend({ db: stille.dbCall, now: new Date('2026-12-13T13:00:00Z'), send: stille.send })
  assert.equal(kl14.pushed, 1)
  assert.equal(stille.pushed[0].body.title, 'Entropi · 3 nye')
})

test('4190 send: hændelser slået fra, en afmeldt enhed slettes, og fejler alle enheder, prøves igen næste gang', async () => {
  const kunVideo = world({ valg: { besked: false, checkin_smerte: false } })
  await runCoachSend({ db: kunVideo.dbCall, now: AT, send: kunVideo.send })
  assert.equal(kunVideo.pushed[0].body.body, '1 video venter på feedback. Tryk for at åbne.')
  assert.ok(!kunVideo.rest.some(r => /messages|weekly_checkin_v1/.test(r)))
  // Grænse 8: smerte 7 tæller ikke.
  const hoej = world({ valg: { smerte_graense: 8, video: false, besked: false } })
  assert.equal((await runCoachSend({ db: hoej.dbCall, now: AT, send: hoej.send })).pushed, 0)
  // Enhed 2 svarer 410: rækken slettes; enhed 1 fik pushet.
  const gone = world()
  gone.saetSvar(url => url.endsWith('coach-2') ? 410 : 201)
  assert.deepEqual(await runCoachSend({ db: gone.dbCall, now: AT, send: gone.send }), { coaches: 1, pushed: 1, sent: 1, removed: 1, failed: 0, quiet: 0 })
  assert.deepEqual(gone.db.coach_push_enheder_v1.filter(e => e.coach_id === COACH).map(e => e.endpoint), ['https://push.example.test/coach-1'])
  // Alle enheder fejler (500): loggen ryddes igen, så næste kørsel sender.
  const fejl = world()
  fejl.saetSvar(() => 500)
  assert.deepEqual(await runCoachSend({ db: fejl.dbCall, now: AT, send: fejl.send }), { coaches: 1, pushed: 1, sent: 0, removed: 0, failed: 2, quiet: 0 })
  assert.deepEqual(fejl.db.coach_push_log_v1, [])
  fejl.saetSvar(() => 201)
  assert.equal((await runCoachSend({ db: fejl.dbCall, now: new Date(AT.getTime() + 300000), send: fejl.send })).sent, 2)
  // Ingen enheder, eller kontakten fra overalt: intet læses ud over kontakten.
  const uden = world({ enheder: 0 })
  assert.deepEqual(await runCoachSend({ db: uden.dbCall, now: AT, send: uden.send }), INTET)
  const fra = world({ valg: { aktiv: false } })
  assert.deepEqual(await runCoachSend({ db: fra.dbCall, now: AT, send: fra.send }), INTET)
  assert.deepEqual(fra.rest, ['GET coach_push_v1'])
})

test('4190 send: runAll kører coachen, selv om atletens pakke D mangler, og siger hvad der fejlede', async () => {
  const w = world({ missing: ['push_subscriptions_v1'] })
  const result = await runAll({ db: w.dbCall, now: AT, send: w.send })
  assert.equal(result.atletFejl, 'GET push_subscriptions_v1: 404')
  assert.equal(result.coach.pushed, 1)
  const tom = world({ missing: ['push_subscriptions_v1', 'coach_push_v1'] })
  await assert.rejects(runAll({ db: tom.dbCall, now: AT, send: tom.send }), /push_subscriptions_v1.*coach_push_v1/)
})
