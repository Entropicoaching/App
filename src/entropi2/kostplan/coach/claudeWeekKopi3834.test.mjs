// Ordre 3834: coachen starter næste kostuge som kopi af sidste uges godkendte dage. Kun syntetiske rækker. Ingen database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { copyLastWeek, copyModel, plusDage, readClaudeWeek } from './claudeWeekModel.mjs'
import { claudeWeekView, visKopi } from './ClaudeWeek.mjs'

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const athlete = { id: uuid(1), kcal_target: 2800, protein_target: 180 }
const today = '2026-12-10'
const meals = n => [{ name: `Måltid ${n}`, portions: [{ foodId: 'havregryn', grams: 90 + n }] }]
const basis = { weight_trend: null, training_volume: null, training_intensity: null, food_log: null, readiness: null, competition_date: null }
const uge = (start, { rationale = 'Syntetisk uge', sent = false, offset = 0, created = '2026-12-01T08:00:00Z' } = {}) => {
  const plans = Array.from({ length: 7 }, (_, i) => ({ id: uuid(100 + offset + i), athlete_id: athlete.id,
    valid_from: plusDage(start, i), status: sent ? 'godkendt' : 'forslag' }))
  const versions = plans.map((p, i) => ({ id: uuid(200 + offset + i), plan_id: p.id, version_no: 1, effective_from: p.valid_from,
    basis_as_of: start, rationale, goal: 'vedligehold', intensity: 0.5, meals: meals(i), calculation_basis: basis,
    portion_guidance: null, created_at: created }))
  const approvals = sent ? versions.map(v => ({ version_id: v.id, plan_id: v.plan_id, athlete_id: athlete.id,
    approved_at: `${plusDage(start, -1)}T09:00:00Z`, approval_kind: 'coach' })) : []
  return { plans, versions, approvals }
}
const samlet = (...uger) => ({ plans: uger.flatMap(u => u.plans), versions: uger.flatMap(u => u.versions),
  approvals: uger.flatMap(u => u.approvals) })

// Klient med tilstand: læser med filtre, indsætter og arkiverer som databasen, og logger alle skrivninger.
function klient(data) {
  const db = { kostplan_v1_plans: data.plans.map(r => ({ ...r })), kostplan_v1_versions: data.versions.map(r => ({ ...r })),
    kostplan_v1_approvals: data.approvals.map(r => ({ ...r })), kostplan_v1_seen: [] }
  const writes = []
  let tick = 0
  const from = table => {
    const filters = []
    let op = null, payload = null
    const run = () => {
      if (op === 'insert') {
        const row = { ...payload }
        if (table === 'kostplan_v1_plans') row.status = 'forslag'
        if (table === 'kostplan_v1_versions') row.created_at = new Date(Date.parse('2026-12-10T10:00:00Z') + ++tick * 1000).toISOString()
        db[table].push(row); writes.push({ table, op, row })
        return { data: [row], error: null }
      }
      const hits = db[table].filter(r => filters.every(f => f(r)))
      if (op === 'update') { for (const r of hits) Object.assign(r, payload); writes.push({ table, op, payload, ids: hits.map(r => r.id) }); return { data: hits, error: null } }
      return { data: hits.map(r => ({ ...r })), error: null }
    }
    const q = { select: () => q, order: () => q,
      eq: (k, v) => { filters.push(r => r[k] === v); return q }, in: (k, v) => { filters.push(r => v.includes(r[k])); return q },
      gte: (k, v) => { filters.push(r => r[k] >= v); return q }, limit: () => run(),
      insert: row => { op = 'insert'; payload = row; return { select: () => run() } },
      update: row => { op = 'update'; payload = row; return q },
      then: (ok, bad) => Promise.resolve(run()).then(ok, bad) }
    return q
  }
  return { from, db, writes }
}

test('kopien er sidste uges godkendte dage, én uge frem, som de rækker Claudes uge bruger', async () => {
  const c = klient(samlet(uge('2026-12-07', { sent: true })))
  const shown = await readClaudeWeek({ client: c, athlete, today })
  assert.equal(shown.status, 'sendt')
  assert.deepEqual([shown.copy.source.start, shown.copy.start, shown.copy.end, shown.copy.drafts], ['2026-12-07', '2026-12-14', '2026-12-20', 0])
  const { week } = await copyLastWeek({ client: c, athlete, today, shown: shown.copy })
  // Ingen godkendelse og ingen ændring af noget eksisterende: atleten får intet.
  assert.deepEqual([...new Set(c.writes.map(w => `${w.table}:${w.op}`))], ['kostplan_v1_plans:insert', 'kostplan_v1_versions:insert'])
  const nyePlaner = c.writes.filter(w => w.table === 'kostplan_v1_plans').map(w => w.row)
  assert.deepEqual(nyePlaner.map(p => p.valid_from), Array.from({ length: 7 }, (_, i) => plusDage('2026-12-14', i)))
  assert.deepEqual(Object.keys(nyePlaner[0]).sort(), ['athlete_id', 'id', 'status', 'valid_from'])
  const nyeVersioner = c.writes.filter(w => w.table === 'kostplan_v1_versions').map(w => w.row)
  nyeVersioner.forEach((v, i) => {
    assert.equal(v.effective_from, plusDage('2026-12-14', i))
    assert.equal(v.version_no, 1)
    assert.deepEqual(v.meals, meals(i))
    assert.ok(v.basis_as_of <= v.effective_from)
  })
  assert.equal(week.start, '2026-12-14')
  assert.equal(week.status, 'udkast')
  assert.deepEqual(week.days.map(d => d.versionId), nyeVersioner.map(v => v.id))
  assert.ok(week.days.every(d => d.state !== 'sendt'))
  assert.equal(c.db.kostplan_v1_approvals.length, 7)
  // Den viste uge er nu kopien: knappen vises ikke igen.
  assert.equal(visKopi(week), false)
  assert.doesNotMatch(renderToStaticMarkup(claudeWeekView(week, { onKopi: () => {} })), /Start fra sidste uge/)
})

test('en dag rettet og sendt efter ugen kopieres i den udgave, atleten ser', () => {
  const sendt = uge('2026-12-07', { sent: true })
  const rettet = { plans: [{ id: uuid(900), athlete_id: athlete.id, valid_from: '2026-12-09', status: 'godkendt' }],
    versions: [{ id: uuid(901), plan_id: uuid(900), version_no: 1, effective_from: '2026-12-09', basis_as_of: '2026-12-09',
      rationale: 'Coachen har gennemgået og aktiveret den lokale dagsplan.', goal: 'vedligehold', intensity: 0.5, meals: meals(9), calculation_basis: basis }],
    approvals: [{ version_id: uuid(901), plan_id: uuid(900), athlete_id: athlete.id, approved_at: '2026-12-08T12:00:00Z', approval_kind: 'coach' }] }
  const copy = copyModel({ ...samlet(sendt, rettet), athlete, today })
  assert.equal(copy.days.find(d => d.date === '2026-12-16').from, uuid(901))
  assert.equal(copy.days.find(d => d.date === '2026-12-15').from, uuid(201))
})

test('ingen sendt uge: ingen kopi og ingen knap', () => {
  assert.equal(copyModel({ ...uge('2026-12-07'), athlete, today }), null)
  assert.equal(copyModel({ plans: [], versions: [], approvals: [], athlete, today }), null)
  // En sendt uge, hvis næste uge er forbi, giver heller ingen knap.
  assert.equal(copyModel({ ...uge('2026-11-23', { sent: true }), athlete, today }), null)
  const tom = { state: 'empty', targets: { kcal: 2800, protein: 180 }, missed: null, copy: null }
  assert.doesNotMatch(renderToStaticMarkup(claudeWeekView(tom, { onKopi: () => {} })), /Start fra sidste uge/)
})

test('næste uge er allerede helt sendt: ingen kopi', () => {
  assert.equal(copyModel({ ...samlet(uge('2026-12-07', { sent: true }), uge('2026-12-14', { sent: true, offset: 50 })), athlete, today })?.start, '2026-12-21')
})

test('udkast i målugen overskrives ikke uden ja; med ja arkiveres kun de usendte planer', async () => {
  const udkast = uge('2026-12-14', { rationale: 'Claudes udkast', offset: 50 })
  const c = klient(samlet(uge('2026-12-07', { sent: true }), udkast))
  const shown = await readClaudeWeek({ client: c, athlete, today })
  assert.equal(shown.copy.drafts, 7)
  const html = renderToStaticMarkup(claudeWeekView(shown, { onKopi: () => {} }))
  assert.match(html, /Start fra sidste uge/)
  assert.match(renderToStaticMarkup(claudeWeekView(shown, { onKopi: () => {}, kopiSpoerg: true })), /har allerede et udkast \(7 af 7 dage\)/)
  await assert.rejects(copyLastWeek({ client: c, athlete, today, shown: shown.copy }), /Bekræft/)
  assert.equal(c.writes.length, 0)
  const { week } = await copyLastWeek({ client: c, athlete, today, shown: shown.copy, overwrite: true })
  const arkiveret = c.writes.filter(w => w.op === 'update')
  assert.deepEqual(arkiveret.flatMap(w => w.ids).sort(), udkast.plans.map(p => p.id).sort())
  assert.ok(arkiveret.every(w => w.payload.status === 'arkiveret'))
  assert.ok(c.db.kostplan_v1_plans.filter(p => p.valid_from < '2026-12-14').every(p => p.status === 'godkendt'))
  assert.equal(week.rationale, 'Kopi af ugen man. 7. dec. til søn. 13. dec. Ret dagene og send ugen.')
  assert.equal(week.status, 'udkast')
})

test('fejler arkiveringen, vises kopien stadig som den nyeste uge med samme start', async () => {
  const gammel = uge('2026-12-14', { rationale: 'Claudes udkast', offset: 50, created: '2026-12-01T08:00:00Z' })
  const ny = uge('2026-12-14', { rationale: 'Kopi', offset: 70, created: '2026-12-10T08:00:00Z' })
  for (const order of [[gammel, ny], [ny, gammel]]) {
    const c = klient(samlet(uge('2026-12-07', { sent: true }), ...order))
    assert.equal((await readClaudeWeek({ client: c, athlete, today, start: '2026-12-14' })).rationale, 'Kopi')
    assert.equal((await readClaudeWeek({ client: c, athlete, today })).rationale, 'Kopi')
  }
})

test('ændret visning afvises uden at skrive', async () => {
  const c = klient(samlet(uge('2026-12-07', { sent: true })))
  await assert.rejects(copyLastWeek({ client: c, athlete, today, shown: { start: '2026-12-21', source: { start: '2026-12-14' } } }), /ændret/)
  assert.equal(c.writes.length, 0)
})
