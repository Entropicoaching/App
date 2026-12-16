// Ordre 2974 (Marc 6. dec.): ugens check-in åbner selv, når ugens sidste planlagte pas er klaret eller sprunget over.
// Allerede sendt: intet. Lukket: én rolig linje, til det er sendt eller ugen er slut. Ugeskifte nulstiller.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHost, descendants, memoryStorage, textContent } from '../checkin/syntheticReact.mjs'
import { loadSendStatus } from '../checkin/weeklySend.mjs'
import { checkinForslag, checkinVisning, erLukket, lukketKey, programUge } from './checkinAabnerSelv.mjs'
register('./checkinAabnerSyntheticLoader.mjs', import.meta.url)
const { default: HomeCheckinAabner } = await import('./HomeCheckinAabner.mjs')

const ATLET = 'synthetic-a', MANDAG = '2026-11-30'
const uge = { id: 'w1', athlete_id: ATLET, start_date: MANDAG, week_number: 1, sessions: [
  { id: 's1', title: 'Pas 1', weekday: 0, exercises: [{ id: 'e1', name: 'Squat', sets: 2 }] },
  { id: 's2', title: 'Pas 2', weekday: 3, exercises: [{ id: 'e2', name: 'Bænk', sets: 1 }] },
] }
const naesteUge = { ...uge, id: 'w2', start_date: '2026-12-07', sessions: uge.sessions.map(s => ({ ...s, id: `${s.id}b`,
  exercises: s.exercises.map(e => ({ ...e, id: `${e.id}b` })) })) }
const log = (exercise_id, set_number, day, skipped = false) => ({ athlete_id: ATLET, exercise_id, set_number,
  logged_at: `${day}T10:00:00Z`, skipped })
const foerste = [log('e1', 1, '2026-11-30'), log('e1', 2, '2026-11-30')]
const torsdag = new Date('2026-12-03T15:00:00Z')
const base = { enabled: true, athleteId: ATLET, allWeeks: [uge, naesteUge], now: torsdag }

test('model: sidste pas klaret giver aaben; før det intet', () => {
  const foer = programUge({ ...base, exerciseLogs: foerste })
  assert.equal(foer.allDone, false)
  assert.equal(checkinVisning({ uge: foer, sendt: false, lukket: false }), null)
  const efter = programUge({ ...base, exerciseLogs: [...foerste, log('e2', 1, '2026-12-03')] })
  assert.deepEqual([efter.allDone, efter.confirmed, efter.total], [true, 2, 2])
  assert.equal(checkinVisning({ uge: efter, sendt: false, lukket: false }), 'aaben')
})

test('model: et sprunget pas tæller som afsluttet', () => {
  const u = programUge({ ...base, exerciseLogs: [...foerste, log('e2', 1, '2026-12-03', true)] })
  assert.deepEqual([u.allDone, u.addressed, u.confirmed], [true, 2, 1])
  assert.equal(checkinVisning({ uge: u, sendt: false, lukket: false }), 'aaben')
  assert.deepEqual(checkinForslag({ uge: u, readiness: null, weekStart: MANDAG }).facts, ['Pas: 1 af 2 klaret, 1 sprunget over'])
})

test('model: allerede sendt eller ukendt sendestatus åbner ikke', () => {
  const u = programUge({ ...base, exerciseLogs: [...foerste, log('e2', 1, '2026-12-03')] })
  assert.equal(checkinVisning({ uge: u, sendt: true, lukket: false }), null)
  assert.equal(checkinVisning({ uge: u, sendt: null, lukket: false }), null)
})

test('model: lukket giver linjen; sidste dag med manglende pas giver linjen', () => {
  const u = programUge({ ...base, exerciseLogs: [...foerste, log('e2', 1, '2026-12-03')] })
  assert.equal(checkinVisning({ uge: u, sendt: false, lukket: true }), 'linje')
  const soendag = programUge({ ...base, now: new Date('2026-12-06T12:00:00Z'), exerciseLogs: foerste })
  assert.equal(soendag.allDone, false)
  assert.equal(checkinVisning({ uge: soendag, sendt: false, lukket: false }), 'linje')
  assert.equal(checkinVisning({ uge: soendag, sendt: true, lukket: false }), null)
})

test('model: ugeskifte starter forfra med ny uge og ny nøgle', () => {
  const mandag = programUge({ ...base, now: new Date('2026-12-07T12:00:00Z'), exerciseLogs: [...foerste, log('e2', 1, '2026-12-03')] })
  assert.equal(mandag.weekId, 'w2')
  assert.equal(mandag.allDone, false)
  assert.equal(checkinVisning({ uge: mandag, sendt: false, lukket: false }), null)
  assert.notEqual(lukketKey(ATLET, MANDAG), lukketKey(ATLET, '2026-12-07'))
  assert.equal(programUge({ ...base, exerciseLogs: undefined }), null)
})

test('model: forslag fra dagsform i ugen; kun gyldige felter', () => {
  const readiness = { status: 'ready', readinessRows: [
    { logged_date: '2026-11-29', sleep_hours: 4, energy: 1, stress: 5 },
    { logged_date: '2026-12-01', sleep_hours: 7, energy: 4, stress: 2 },
    { logged_date: '2026-12-02', sleep_hours: 8, energy: 5, stress: null } ] }
  const { draft, facts } = checkinForslag({ uge: null, readiness, weekStart: MANDAG, kost: 'Kost i dag: 2.000 af 2.500 kcal' })
  assert.deepEqual(draft, { sleep: '7.5', energy: '5', stress: '2' })
  assert.deepEqual(facts, ['Dagsform: 2 dage logget, søvn 7,5 t i snit, energi 5/5', 'Kost i dag: 2.000 af 2.500 kcal'])
})

// weekly_checkin_v1 i hukommelsen; fail styrer, om næste kald fejler.
function client(rows = []) {
  const c = { rows, fail: null, reads: 0, from(table) {
    assert.equal(table, 'weekly_checkin_v1')
    const filters = [], q = {
      select() { if (!q.op) { q.op = 'select'; c.reads++ } return q },
      update(fields) { q.op = 'update'; q.fields = fields; return q },
      insert(row) { q.op = 'insert'; q.row = row; return q },
      eq(k, v) { filters.push([k, v]); return q },
      limit() { return q },
      then(resolve) {
        if (c.fail) return resolve({ data: null, error: c.fail })
        const hit = rows.filter(r => filters.every(([k, v]) => r[k] === v))
        if (q.op === 'select') return resolve({ data: hit.map(r => ({ week_start: r.week_start })), error: null })
        const at = '2026-12-03T15:01:00.000Z'
        if (q.op === 'update') { hit.forEach(r => Object.assign(r, q.fields, { sent_at: at })); return resolve({ data: hit.map(() => ({ sent_at: at })), error: null }) }
        rows.push({ ...q.row, sent_at: at })
        return resolve({ data: [{ sent_at: at }], error: null })
      },
    }
    return q
  } }
  return c
}
const settle = async host => { for (let i = 0; i < 6; i++) { await new Promise(r => setTimeout(r, 0)); host.render() } }
const find = (host, fn) => descendants(host.tree).find(fn)
const knap = (host, text) => find(host, n => n?.type === 'button' && textContent(n).trim() === text)
const dagsform = async () => ({ status: 'ready', readinessRows: [{ logged_date: '2026-12-01', sleep_hours: 7.5, energy: 4, stress: 2 }] })
const hjem = extra => ({ athlete: { id: ATLET }, allWeeks: [uge, naesteUge], now: torsdag, readHomeReadiness: dagsform, ...extra })

test('Hjem: sidste pas åbner check-in forudfyldt; Send giver kvittering og rækken hos coachen', async () => {
  const storage = memoryStorage(), db = client()
  const host = createHost(HomeCheckinAabner, hjem({ exerciseLogs: foerste, storage, checkinClient: db }))
  await settle(host)
  assert.equal(host.tree, null)
  assert.equal(db.reads, 0)
  host.render(hjem({ exerciseLogs: [...foerste, log('e2', 1, '2026-12-03')], storage, checkinClient: db }))
  await settle(host)
  assert.ok(find(host, n => n?.props?.['data-checkin-aabner-selv'] === ''))
  assert.equal(find(host, n => n?.props?.name === 'sleep').props.value, '7.5')
  assert.equal(find(host, n => n?.props?.name === 'energy').props.value, '4')
  assert.match(textContent(host.tree), /Pas: 2 af 2 klaret/)
  find(host, n => n?.props?.name === 'pain').props.onChange({ target: { value: '1' } })
  host.render()
  find(host, n => n?.type === 'form').props.onSubmit({ preventDefault() {} })
  await settle(host)
  assert.equal(textContent(find(host, n => n?.props?.role === 'status')), 'Sendt til coach')
  assert.deepEqual([db.rows.length, db.rows[0].sleep_hours, db.rows[0].pain, db.rows[0].week_start], [1, 7.5, 1, MANDAG])
  assert.equal(loadSendStatus(ATLET, MANDAG, storage).state, 'sent')
  knap(host, 'Luk').props.onClick()
  host.render()
  assert.equal(host.tree, null)
})

test('Hjem: allerede sendt på serveren åbner ikke', async () => {
  const storage = memoryStorage(), db = client([{ athlete_id: ATLET, week_start: MANDAG }])
  const host = createHost(HomeCheckinAabner, hjem({ exerciseLogs: [...foerste, log('e2', 1, '2026-12-03')], storage, checkinClient: db }))
  await settle(host)
  assert.equal(db.reads, 1)
  assert.equal(host.tree, null)
})

test('Hjem: fejlet læsning viser intet nyt', async () => {
  const storage = memoryStorage(), db = client()
  db.fail = { code: '500', message: 'nede' }
  const host = createHost(HomeCheckinAabner, hjem({ exerciseLogs: [...foerste, log('e2', 1, '2026-12-03', true)], storage, checkinClient: db }))
  await settle(host)
  assert.equal(host.tree, null)
})

test('Hjem: Luk giver linjen, som står efter genindlæsning og åbner formen igen', async () => {
  const storage = memoryStorage(), db = client()
  const props = hjem({ exerciseLogs: [...foerste, log('e2', 1, '2026-12-03', true)], storage, checkinClient: db })
  const host = createHost(HomeCheckinAabner, props)
  await settle(host)
  knap(host, 'Luk').props.onClick()
  host.render()
  assert.equal(textContent(host.tree), 'Ugens check-in mangler')
  assert.ok(erLukket(ATLET, MANDAG, storage))
  const igen = createHost(HomeCheckinAabner, props)
  await settle(igen)
  assert.equal(textContent(igen.tree), 'Ugens check-in mangler')
  igen.tree.props.onClick()
  await settle(igen)
  assert.ok(find(igen, n => n?.props?.['data-checkin-aabner-selv'] === ''))
  // Ny uge: intet, fordi den nye uges pas ikke er klaret.
  const mandag = createHost(HomeCheckinAabner, { ...props, now: new Date('2026-12-07T12:00:00Z') })
  await settle(mandag)
  assert.equal(mandag.tree, null)
})

test('4274: efter ugens første pas står check-in ikke øverst før ugens sidste planlagte dag', () => {
  // Uge med to pas (mandag og torsdag); begge klaret allerede mandag giver ikke aaben mandag, men torsdag.
  const alt = [...foerste, log('e2', 1, '2026-11-30')]
  const mandag = programUge({ ...base, now: new Date('2026-11-30T15:00:00Z'), exerciseLogs: alt })
  assert.equal(mandag.allDone, true)
  assert.equal(checkinVisning({ uge: mandag, sendt: false, lukket: false }), null)
  const torsdagUge = programUge({ ...base, exerciseLogs: alt })
  assert.equal(checkinVisning({ uge: torsdagUge, sendt: false, lukket: false }), 'aaben')
})
