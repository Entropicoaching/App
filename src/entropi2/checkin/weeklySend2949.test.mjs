// Ordre 2949: Send skriver ugens check-in til weekly_checkin_v1 (én række pr. atlet og mandag),
// gensend samme uge retter rækken, manglende tabel giver ren kladde, og coachen læser seneste uge som tal.
import test from 'node:test'
import assert from 'node:assert/strict'
import { WEEKLY, isoWeek, loadSendStatus, readLatestWeekly, rowFromDraft, saveSendStatus, sendKey, sendWeekly, weeklyLine } from './weeklySend.mjs'

const ATLET = 'synthetic-athlete-2949', MANDAG = '2026-11-30'
const draft = extra => ({ sleep: '7.5', energy: '4', stress: '2', pain: '1', comment: 'Syntetisk uge.', ...extra })

// Lille PostgREST-lignende klient i hukommelsen med samme unikke nøgle og trigger som migrationen.
function fakeClient({ error, insertRace = false } = {}) {
  const rows = []
  let clock = 0, raced = !insertRace
  const now = () => new Date(Date.UTC(2026, 11, 5, 17, 0, clock++)).toISOString()
  const calls = []
  const from = table => {
    calls.push(table)
    assert.equal(table, WEEKLY)
    const filters = []
    const match = row => filters.every(([k, v]) => row[k] === v)
    const q = {
      _op: 'select', _limit: Infinity, _order: null,
      select() { return q },
      eq(k, v) { filters.push([k, v]); return q },
      order(k, { ascending }) { q._order = [k, ascending]; return q },
      limit(n) { q._limit = n; return q },
      update(fields) { q._op = 'update'; q._fields = fields; return q },
      insert(row) { q._op = 'insert'; q._row = row; return q },
      then(resolve, reject) {
        try {
          if (error) return resolve({ data: null, error })
          if (q._op === 'update') {
            const hit = rows.filter(match)
            for (const r of hit) Object.assign(r, q._fields, { sent_at: now() })
            return resolve({ data: hit.map(r => ({ sent_at: r.sent_at })), error: null })
          }
          if (q._op === 'insert') {
            if (!raced) { raced = true; rows.push({ ...q._row, comment: 'anden enhed', sent_at: now() }); return resolve({ data: null, error: { code: '23505' } }) }
            if (rows.some(r => r.athlete_id === q._row.athlete_id && r.week_start === q._row.week_start)) return resolve({ data: null, error: { code: '23505' } })
            const row = { ...q._row, sent_at: now() }
            rows.push(row)
            return resolve({ data: [{ sent_at: row.sent_at }], error: null })
          }
          let out = rows.filter(match)
          if (q._order) out = out.sort((a, b) => (a[q._order[0]] < b[q._order[0]] ? -1 : 1) * (q._order[1] ? 1 : -1))
          return resolve({ data: out.slice(0, q._limit).map(r => ({ ...r })), error: null })
        } catch (e) { reject(e) }
      },
    }
    return q
  }
  return { from, rows, calls }
}

test('Send opretter én række med tal; tomme felter bliver null', async () => {
  const client = fakeClient()
  const result = await sendWeekly({ client, athleteId: ATLET, weekStart: MANDAG, draft: draft({ stress: '', comment: '' }) })
  assert.equal(result.state, 'sent')
  assert.match(result.sentAt, /^2026-12-05T/)
  assert.deepEqual(client.rows.map(({ sent_at, ...r }) => r), [{ athlete_id: ATLET, week_start: MANDAG, sleep_hours: 7.5, energy: 4, stress: null, pain: 1, comment: null }])
})

test('gensend samme uge retter rækken i stedet for at lave en ny', async () => {
  const client = fakeClient()
  const first = await sendWeekly({ client, athleteId: ATLET, weekStart: MANDAG, draft: draft() })
  const again = await sendWeekly({ client, athleteId: ATLET, weekStart: MANDAG, draft: draft({ energy: '2', comment: 'Rettet.' }) })
  assert.equal(again.state, 'sent')
  assert.equal(client.rows.length, 1)
  assert.equal(client.rows[0].energy, 2)
  assert.equal(client.rows[0].comment, 'Rettet.')
  assert.ok(again.sentAt > first.sentAt, 'serveren sætter et nyt sent_at ved gensend')
  await sendWeekly({ client, athleteId: ATLET, weekStart: '2026-12-07', draft: draft() })
  assert.equal(client.rows.length, 2, 'en ny uge er en ny række')
})

test('kommer en anden enhed først (23505), rettes dens række', async () => {
  const client = fakeClient({ insertRace: true })
  const result = await sendWeekly({ client, athleteId: ATLET, weekStart: MANDAG, draft: draft() })
  assert.equal(result.state, 'sent')
  assert.equal(client.rows.length, 1)
  assert.equal(client.rows[0].comment, 'Syntetisk uge.')
})

test('manglende tabel giver missing; anden fejl giver error; tom eller ugyldig kladde sendes ikke', async () => {
  for (const error of [{ code: '42P01', message: 'relation "weekly_checkin_v1" does not exist' }, { code: 'PGRST205', message: 'Could not find the table' }])
    assert.equal((await sendWeekly({ client: fakeClient({ error }), athleteId: ATLET, weekStart: MANDAG, draft: draft() })).state, 'missing')
  assert.equal((await sendWeekly({ client: fakeClient({ error: { code: '500' } }), athleteId: ATLET, weekStart: MANDAG, draft: draft() })).state, 'error')
  assert.equal((await sendWeekly({ client: undefined, athleteId: ATLET, weekStart: MANDAG, draft: draft() })).state, 'error')
  const empty = fakeClient()
  assert.equal((await sendWeekly({ client: empty, athleteId: ATLET, weekStart: MANDAG, draft: { sleep: '', energy: '', stress: '', pain: '', comment: '  ' } })).state, 'empty')
  assert.equal((await sendWeekly({ client: empty, athleteId: ATLET, weekStart: MANDAG, draft: draft({ energy: '9' }) })).state, 'empty')
  assert.equal((await sendWeekly({ client: empty, athleteId: ATLET, weekStart: '2026-12-01', draft: draft() })).state, 'empty', 'kun mandage')
  assert.deepEqual(empty.calls, [], 'intet kald for tom, ugyldig kladde eller forkert uge')
})

test('rowFromDraft svarer til migrationens kolonner', () => {
  assert.deepEqual(rowFromDraft(ATLET, MANDAG, draft()), { athlete_id: ATLET, week_start: MANDAG, sleep_hours: 7.5, energy: 4, stress: 2, pain: 1, comment: 'Syntetisk uge.' })
  assert.deepEqual(rowFromDraft(ATLET, MANDAG, { sleep: '', energy: '', stress: '', pain: '0', comment: '' }).pain, 0, 'smerte 0 er et svar')
})

test('sendestatus på telefonen: pending og sent pr. atlet og uge', () => {
  const store = new Map()
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) }
  assert.equal(sendKey(ATLET, MANDAG), `entropi2:checkin:send:v1:${ATLET}:${MANDAG}`)
  assert.equal(loadSendStatus(ATLET, MANDAG, storage), null)
  assert.ok(saveSendStatus(ATLET, MANDAG, { state: 'pending' }, storage))
  assert.deepEqual(loadSendStatus(ATLET, MANDAG, storage), { state: 'pending' })
  assert.ok(saveSendStatus(ATLET, MANDAG, { state: 'sent', at: '2026-12-05T17:00:00Z' }, storage))
  assert.deepEqual(loadSendStatus(ATLET, MANDAG, storage), { state: 'sent', at: '2026-12-05T17:00:00Z' })
  assert.equal(loadSendStatus(ATLET, '2026-12-07', storage), null)
  const broken = { getItem() { throw new Error('nope') }, setItem() { throw new Error('nope') } }
  assert.equal(loadSendStatus(ATLET, MANDAG, broken), null)
  assert.equal(saveSendStatus(ATLET, MANDAG, { state: 'pending' }, broken), false)
})

test('coachen læser seneste uge som tal; manglende tabel og fejl giver ingen række', async () => {
  const client = fakeClient()
  await sendWeekly({ client, athleteId: ATLET, weekStart: '2026-11-23', draft: draft({ energy: '5' }) })
  await sendWeekly({ client, athleteId: ATLET, weekStart: MANDAG, draft: draft() })
  await sendWeekly({ client, athleteId: 'synthetic-other', weekStart: '2026-12-07', draft: draft() })
  const latest = await readLatestWeekly({ client, athleteId: ATLET })
  assert.equal(latest.state, 'ready')
  assert.equal(latest.row.week_start, MANDAG)
  assert.equal(weeklyLine(latest.row), 'Uge 49: søvn 7,5 t, energi 4/5, stress 2/5, smerte 1/10')
  assert.deepEqual(await readLatestWeekly({ client: fakeClient(), athleteId: ATLET }), { state: 'ready', row: null })
  assert.equal((await readLatestWeekly({ client: fakeClient({ error: { code: 'PGRST205' } }), athleteId: ATLET })).state, 'missing')
  assert.equal((await readLatestWeekly({ client: fakeClient({ error: { code: '500' } }), athleteId: ATLET })).state, 'error')
})

test('linjen udelader ubesvarede felter, og ugenummeret er ISO', () => {
  assert.equal(weeklyLine({ week_start: '2026-11-30', sleep_hours: '8.0', energy: null, stress: 3, pain: null }), 'Uge 49: søvn 8 t, stress 3/5')
  assert.equal(weeklyLine({ week_start: '2026-11-30', comment: 'kun tekst' }), 'Uge 49: kun kommentar')
  assert.equal(weeklyLine(null), null)
  assert.deepEqual(['2026-01-05', '2025-12-29', '2027-01-04', '2026-12-28'].map(isoWeek), [2, 1, 1, 53])
})
