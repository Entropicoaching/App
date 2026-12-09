// Ordre 3470 (3445 TJEK fund 5): et nyt Send af en uge, der allerede er sendt, må ikke sætte telefonens
// status tilbage til "Ikke sendt endnu", når det fejler. Coachen har stadig ugen. Status står som sendt,
// fejlen står i kortet, og rettelsen prøves igen ved næste åbning. Første Send er uændret.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHost, descendants, memoryStorage, textContent } from '../checkin/syntheticReact.mjs'
import { clearPendingSend, loadSendStatus, saveSendStatus, sendOgHusk } from '../checkin/weeklySend.mjs'
register('../checkin/syntheticReactLoader.mjs', import.meta.url)
register('./homeCheckInSyntheticLoader.mjs', import.meta.url)
const { default: HomeCheckIn } = await import('./HomeCheckIn.mjs')

const ATLET = 'synthetic-athlete-3470', MANDAG = '2026-11-02'
const props = { enabled: true, athleteId: ATLET, now: new Date('2026-11-04T12:00:00Z'), sendEnabled: true }
const find = (host, fn) => descendants(host.tree).find(fn)
const summary = host => textContent(find(host, n => n.type === 'summary'))
const toggle = (host, open) => { host.tree.props.onToggle({ currentTarget: { open } }); host.render() }
const change = (host, name, value) => { find(host, n => n.props.name === name).props.onChange({ target: { value } }); host.render() }
const settle = () => new Promise(resolve => setTimeout(resolve, 0))
async function send(host) {
  find(host, n => n.type === 'form').props.onSubmit({ preventDefault() {} })
  host.render()
  for (let i = 0; i < 5; i++) { await settle(); host.render() }
}
const draft = energy => ({ sleep: '', energy, stress: '', pain: '', comment: '' })

// Klient med weekly_checkin_v1 i hukommelsen; fail styrer, om næste kald fejler.
function client() {
  const rows = []
  const c = { rows, fail: null, from(table) {
    assert.equal(table, 'weekly_checkin_v1')
    const filters = [], q = {
      update(fields) { q.op = 'update'; q.fields = fields; return q },
      insert(row) { q.op = 'insert'; q.row = row; return q },
      eq(k, v) { filters.push([k, v]); return q },
      select() { return q },
      then(resolve) {
        if (c.fail) return resolve({ data: null, error: c.fail })
        const at = new Date(Date.UTC(2026, 10, 4 + rows.filter(r => r.sent_at).length, 12)).toISOString()
        if (q.op === 'update') {
          const hit = rows.filter(r => filters.every(([k, v]) => r[k] === v))
          hit.forEach(r => Object.assign(r, q.fields, { sent_at: at }))
          return resolve({ data: hit.map(r => ({ sent_at: r.sent_at })), error: null })
        }
        rows.push({ ...q.row, sent_at: at })
        return resolve({ data: [{ sent_at: at }], error: null })
      },
    }
    return q
  } }
  return c
}

test('fejlet nyt Send af en sendt uge: status forbliver sendt, og fejlen står i kortet', async () => {
  const storage = memoryStorage(), db = client()
  const host = createHost(HomeCheckIn, { ...props, storage, client: db })
  toggle(host, true)
  change(host, 'energy', '4')
  await send(host)
  const first = loadSendStatus(ATLET, MANDAG, storage)
  assert.equal(first.state, 'sent')

  db.fail = { code: '500', message: 'server' }
  toggle(host, true)
  change(host, 'energy', '2')
  await send(host)
  assert.equal(db.rows[0].energy, 4, 'coachen har stadig den første uge')
  const after = loadSendStatus(ATLET, MANDAG, storage)
  assert.equal(after.state, 'sent', 'status nedgraderes ikke til "Ikke sendt endnu"')
  assert.equal(after.at, first.at)
  assert.equal(after.retry, true, 'rettelsen prøves igen ved næste åbning')
  assert.match(textContent(host.tree), /Rettelsen er ikke sendt endnu\. Din coach har stadig det, du sendte 4\. nov\./)
  toggle(host, false)
  assert.equal(summary(host), 'Ugentligt check-in · Sendt til din coach 4. nov. · rettelse ikke sendt endnu')
  assert.doesNotMatch(summary(host), /· Ikke sendt endnu/)
})

test('genforsøget ved åbning sender rettelsen og fjerner mærket', async () => {
  const storage = memoryStorage(), db = client()
  db.rows.push({ athlete_id: ATLET, week_start: MANDAG, energy: 4, sent_at: '2026-11-04T12:00:00.000Z' })
  saveSendStatus(ATLET, MANDAG, { state: 'sent', at: '2026-11-04T12:00:00.000Z', retry: true }, storage)
  const result = await sendOgHusk({ client: async () => db, athleteId: ATLET, weekStart: MANDAG, draft: () => draft('2'), storage, onlyIfPending: true })
  assert.equal(result.state, 'sent')
  assert.equal(db.rows[0].energy, 2)
  const status = loadSendStatus(ATLET, MANDAG, storage)
  assert.equal(status.state, 'sent')
  assert.equal(status.retry, undefined)
})

test('en sendt uge uden ventende rettelse sendes ikke igen ved åbning', async () => {
  const storage = memoryStorage(), db = client()
  saveSendStatus(ATLET, MANDAG, { state: 'sent', at: '2026-11-04T12:00:00.000Z' }, storage)
  const result = await sendOgHusk({ client: async () => db, athleteId: ATLET, weekStart: MANDAG, draft: () => draft('2'), storage, onlyIfPending: true })
  assert.equal(result.state, 'skipped')
  assert.equal(db.rows.length, 0)
})

test('Slet kladde fjerner kun den ventende rettelse; ugen står stadig som sendt', () => {
  const storage = memoryStorage()
  saveSendStatus(ATLET, MANDAG, { state: 'sent', at: '2026-11-04T12:00:00.000Z', retry: true }, storage)
  assert.equal(clearPendingSend(ATLET, MANDAG, storage), true)
  assert.deepEqual(loadSendStatus(ATLET, MANDAG, storage), { state: 'sent', at: '2026-11-04T12:00:00.000Z' })
})

test('første Send, der fejler, er uændret "Ikke sendt endnu"', async () => {
  const storage = memoryStorage(), db = client()
  db.fail = { code: '500', message: 'server' }
  const result = await sendOgHusk({ client: async () => db, athleteId: ATLET, weekStart: MANDAG, draft: draft('3'), storage })
  assert.equal(result.state, 'error')
  assert.deepEqual(loadSendStatus(ATLET, MANDAG, storage), { state: 'pending' })
})
