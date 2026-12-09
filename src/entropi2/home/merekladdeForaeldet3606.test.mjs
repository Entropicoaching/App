// Ordre 3606: check-in under "Mere i dag" er monteret fra Hjems start (lukket details). Sender atleten imens
// fra kortet, der åbner selv, må Mere-formen ikke vise den gamle, tomme kladde og ved Send overskrive coachens
// række med tomme felter. Ved åbning læses ugens kladde igen, når den er ændret på enheden. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHost, descendants, memoryStorage, textContent } from '../checkin/syntheticReact.mjs'
import { draftKey, saveDraft } from '../checkin/weeklyDraft.mjs'
import { sendOgHusk } from '../checkin/weeklySend.mjs'
register('../checkin/syntheticReactLoader.mjs', import.meta.url)
register('./homeCheckInSyntheticLoader.mjs', import.meta.url)
const { default: HomeCheckIn } = await import('./HomeCheckIn.mjs')

const ATLET = 'synthetic-a', MANDAG = '2026-11-02'
const props = { enabled: true, athleteId: ATLET, now: new Date('2026-11-04T12:00:00Z'), sendEnabled: true }
const find = (host, fn) => descendants(host.tree).find(fn)
const toggle = (host, open) => { host.tree.props.onToggle({ currentTarget: { open } }); host.render() }
const field = (host, name) => find(host, n => n.props?.name === name)?.props.value
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

function client() {
  const rows = []
  const c = { rows, from() {
    const filters = [], q = {
      update(fields) { q.op = 'update'; q.fields = fields; return q },
      insert(row) { q.op = 'insert'; q.row = row; return q },
      eq(k, v) { filters.push([k, v]); return q },
      select() { return q },
      then(resolve) {
        const at = '2026-11-04T12:00:00.000Z'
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

test('3606: Mere-formen viser kladden, der blev sendt fra kortet, og Send overskriver ikke med tomme felter', async () => {
  const storage = memoryStorage(), db = client()
  const host = createHost(HomeCheckIn, { ...props, storage, client: db })
  // Kortet, der åbner selv, gemmer og sender ugens svar, mens Mere-formen står lukket og monteret.
  const draft = { sleep: '7.5', energy: '4', stress: '2', pain: '1', comment: 'Syntetisk uge' }
  assert.ok(saveDraft(draftKey(ATLET, MANDAG), draft, storage))
  assert.equal((await sendOgHusk({ client: async () => db, athleteId: ATLET, weekStart: MANDAG, draft, storage })).state, 'sent')
  toggle(host, true)
  assert.equal(field(host, 'comment'), 'Syntetisk uge', 'formen skal vise den sendte kladde')
  assert.equal(field(host, 'energy'), '4')
  find(host, n => n.type === 'form').props.onSubmit({ preventDefault() {} })
  host.render()
  for (let i = 0; i < 5; i++) { await settle(); host.render() }
  assert.equal(db.rows.length, 1)
  assert.equal(db.rows[0].comment, 'Syntetisk uge', 'coachens række må ikke miste kommentaren')
  assert.equal(db.rows[0].energy, 4)
})

test('3606: utilsigtet genindlæsning sker ikke; ugemte rettelser står, når kladden ikke er ændret andetsteds', () => {
  const storage = memoryStorage()
  const host = createHost(HomeCheckIn, { ...props, storage, client: client() })
  toggle(host, true)
  find(host, n => n.props?.name === 'comment').props.onChange({ target: { value: 'Halvt skrevet' } }); host.render()
  toggle(host, false); toggle(host, true)
  assert.equal(field(host, 'comment'), 'Halvt skrevet')
})
