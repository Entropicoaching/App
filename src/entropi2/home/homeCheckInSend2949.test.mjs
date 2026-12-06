// Ordre 2949: Send til coach fra Hjems check-in-kort. Send skriver én række pr. atlet og mandag,
// gensend samme uge retter den, en fejl bevarer kladden roligt og markerer "Ikke sendt endnu", og
// en manglende tabel giver ren kladde som før. Uden sendEnabled er kortet uændret (kun kladde).
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHost, descendants, memoryStorage, textContent } from '../checkin/syntheticReact.mjs'
import { draftKey, loadDraft } from '../checkin/weeklyDraft.mjs'
import { loadSendStatus } from '../checkin/weeklySend.mjs'
register('../checkin/syntheticReactLoader.mjs', import.meta.url)
register('./homeCheckInSyntheticLoader.mjs', import.meta.url)
const { default: HomeCheckIn } = await import('./HomeCheckIn.mjs')

const ATLET = 'synthetic-a', MANDAG = '2026-11-02'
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
        const at = new Date(Date.UTC(2026, 10, 4, 12, rows.length, filters.length)).toISOString()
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

test('Send skriver ugens række, statuslinjen står varigt, og kladden bliver på enheden', async () => {
  const storage = memoryStorage(), db = client()
  const host = createHost(HomeCheckIn, { ...props, storage, client: db })
  toggle(host, true)
  assert.ok(find(host, n => n.type === 'button' && textContent(n) === 'Send til coach'))
  change(host, 'sleep', '7.5'); change(host, 'energy', '4'); change(host, 'comment', 'Syntetisk uge')
  await send(host)
  assert.deepEqual(db.rows.map(({ sent_at, ...r }) => r), [{ athlete_id: ATLET, week_start: MANDAG, sleep_hours: 7.5, energy: 4, stress: null, pain: null, comment: 'Syntetisk uge' }])
  assert.equal(host.tree.props.open, undefined, 'kortet lukker efter Send')
  assert.match(summary(host), /^Ugentligt check-in · Sendt til din coach 4\. nov\.$/)
  assert.equal(loadDraft(draftKey(ATLET, MANDAG), storage).draft.comment, 'Syntetisk uge')
  assert.equal(loadSendStatus(ATLET, MANDAG, storage).state, 'sent')

  // Gensend samme uge retter rækken.
  toggle(host, true)
  assert.match(textContent(host.tree), /Sendt til din coach 4\. nov\. Kladden ligger stadig på denne enhed/)
  change(host, 'energy', '2')
  await send(host)
  assert.equal(db.rows.length, 1)
  assert.equal(db.rows[0].energy, 2)
})

test('fejl ved Send: kladden bevares, teksten er rolig, og status er "Ikke sendt endnu"', async () => {
  const storage = memoryStorage(), db = client()
  db.fail = { code: '500', message: 'server' }
  const host = createHost(HomeCheckIn, { ...props, storage, client: db })
  toggle(host, true)
  change(host, 'pain', '3')
  await send(host)
  assert.equal(db.rows.length, 0)
  assert.match(textContent(host.tree), /Ikke sendt endnu\. Dine svar er gemt på denne enhed/)
  assert.equal(find(host, n => n.props.name === 'pain').props.value, '3', 'svaret står i formen')
  assert.equal(loadDraft(draftKey(ATLET, MANDAG), storage).draft.pain, '3')
  assert.deepEqual(loadSendStatus(ATLET, MANDAG, storage), { state: 'pending' })
  toggle(host, false)
  assert.equal(summary(host), 'Ugentligt check-in · Ikke sendt endnu')
  db.fail = null
  toggle(host, true)
  await send(host)
  assert.equal(db.rows.length, 1)
  assert.equal(loadSendStatus(ATLET, MANDAG, storage).state, 'sent')
})

test('tom formular sendes ikke; manglende tabel giver ren kladde som før', async () => {
  const storage = memoryStorage(), db = client()
  const host = createHost(HomeCheckIn, { ...props, storage, client: db })
  toggle(host, true)
  await send(host)
  assert.match(textContent(host.tree), /Udfyld mindst ét felt, før du sender\./)
  assert.equal(db.rows.length, 0)
  db.fail = { code: 'PGRST205', message: 'Could not find the table' }
  change(host, 'stress', '2')
  await send(host)
  assert.equal(loadSendStatus(ATLET, MANDAG, storage), null)
  assert.equal(summary(host), 'Ugentligt check-in · Lokal kladde gemt')
})

test('uden sendEnabled er kortet ren kladde uden Send', () => {
  const host = createHost(HomeCheckIn, { ...props, sendEnabled: undefined, storage: memoryStorage() })
  toggle(host, true)
  assert.equal(find(host, n => n.type === 'button' && textContent(n) === 'Send til coach'), undefined)
  assert.match(textContent(host.tree), /De deles ikke med din coach/)
})
