// Ordre 3519: et Send, der fejlede sidst i ugen (søndag aften uden net), står som "pending" for den uge.
// Åbner Hjem først mandag, er det en ny kalenderuge; genforsøget skal også gælde forrige uge, ellers når
// ugens check-in aldrig coachen. Og når genforsøget lykkes, må formen ikke sige "ikke sendt endnu".
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHost, descendants, memoryStorage, textContent } from '../checkin/syntheticReact.mjs'
import { draftKey, saveDraft } from '../checkin/weeklyDraft.mjs'
import { loadSendStatus, saveSendStatus } from '../checkin/weeklySend.mjs'
register('../checkin/syntheticReactLoader.mjs', import.meta.url)
register('./checkinUgeskifte3519Loader.mjs', import.meta.url)
const { default: HomeCheckIn } = await import('./HomeCheckIn.mjs')

const ATLET = 'synthetic-a', UGE49 = '2026-11-30', UGE50 = '2026-12-07'
const draft = comment => ({ sleep: '7', energy: '3', stress: '2', pain: '', comment })
const props = { enabled: true, athleteId: ATLET, sendEnabled: true, readHomeReadiness: async () => ({ status: 'error' }) }
const find = (host, fn) => descendants(host.tree).find(fn)
const settle = async host => { for (let i = 0; i < 8; i++) { await new Promise(resolve => setTimeout(resolve, 0)); host.render() } }

function client() {
  const rows = []
  const c = { rows, from(table) {
    assert.equal(table, 'weekly_checkin_v1')
    const filters = [], q = {
      update(fields) { q.op = 'update'; q.fields = fields; return q },
      insert(row) { q.op = 'insert'; q.row = row; return q },
      eq(k, v) { filters.push([k, v]); return q },
      select() { return q },
      then(resolve) {
        const at = '2026-12-07T08:00:00.000Z'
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

test('ventende Send fra søndag sendes, når Hjem åbner mandag i ny uge', async () => {
  const storage = memoryStorage(), db = client()
  saveDraft(draftKey(ATLET, UGE49), draft('Syntetisk uge 49'), storage)
  saveSendStatus(ATLET, UGE49, { state: 'pending' }, storage)
  const host = createHost(HomeCheckIn, { ...props, storage, client: db, now: new Date('2026-12-07T07:30:00Z') })
  await settle(host)
  assert.deepEqual(db.rows.map(r => [r.week_start, r.comment]), [[UGE49, 'Syntetisk uge 49']])
  assert.equal(loadSendStatus(ATLET, UGE49, storage)?.state, 'sent')
})

test('kun forrige uge prøves igen; en sendt uge og en ældre uge røres ikke', async () => {
  const storage = memoryStorage(), db = client()
  saveDraft(draftKey(ATLET, UGE49), draft('sendt'), storage)
  saveSendStatus(ATLET, UGE49, { state: 'sent', at: '2026-12-06T19:00:00.000Z' }, storage)
  saveDraft(draftKey(ATLET, '2026-11-23'), draft('gammel'), storage)
  saveSendStatus(ATLET, '2026-11-23', { state: 'pending' }, storage)
  const host = createHost(HomeCheckIn, { ...props, storage, client: db, now: new Date('2026-12-07T07:30:00Z') })
  await settle(host)
  assert.deepEqual(db.rows, [])
})

test('lykkes genforsøget ved åbning, siger formen ikke "ikke sendt endnu"', async () => {
  const storage = memoryStorage(), db = client()
  saveDraft(draftKey(ATLET, UGE50), draft('Syntetisk uge 50'), storage)
  saveSendStatus(ATLET, UGE50, { state: 'pending' }, storage)
  const host = createHost(HomeCheckIn, { ...props, storage, client: db, now: new Date('2026-12-08T12:00:00Z') })
  await settle(host)
  assert.equal(db.rows.length, 1)
  assert.match(textContent(find(host, n => n.type === 'summary')), /Sendt til din coach 7\. dec\./)
  host.tree.props.onToggle({ currentTarget: { open: true } })
  await settle(host)
  const status = textContent(find(host, n => n.props?.role === 'status'))
  assert.doesNotMatch(status, /ikke sendt til din coach endnu/)
  assert.match(status, /sendt til din coach 7\. dec\./)
})
