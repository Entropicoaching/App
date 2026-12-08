// Ordre 3312: et sæt gemt med "Pas lavet" bærer planens RPE, ikke atletens. Coachens RPE-snit,
// radar, afvigelse og AI-rapport skal holde antagne sæt ude. Rigtig RPE er uændret.
// Kun syntetiske data.
import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { weeklyReportModel } from './weeklyReportModel.mjs'
import { coachRadarModel } from './radar/model.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { fixture as radarFixture, day as radarDay } from './radar/fixtures.mjs'
import { addWeekRpe } from '../../dashboard/coachWeekOverview.mjs'
import { rpeSignalDescription, rpeTrendEvidence } from '../../dataEvidence.mjs'
import { detectSignalsV2 } from '../../coachBriefingRules.js'
import { loadRadarSnapshot } from './radar/read.mjs'
import { mockClient } from './radar/fixtures.mjs'
import { readHomeRpeLastTime } from '../home/homeRpeRead.mjs'

const PAS = 'Pas lavet'
const today = '2026-11-03'

function weekFixture(rows) {
  return { session: { user: { id: 'synthetic-owner' } },
    readContext: { coachId: 'synthetic-owner', day: today, athleteIds: ['a'] },
    athletes: [{ id: 'a', name: 'Syntetisk atlet' }], loading: false, loadError: false,
    calendarWeeks: { a: [{ start_date: '2026-11-02', session_count: 2, exercise_count: 2 }] },
    coachActionsStatus: { calendar: 'ready', activity: { state: 'ready', day: today, ids: ['a'], rows } } }
}
const rigtigt = (extra = {}) => ({ athlete_id: 'a', logged_at: '2026-11-03T10:00:00Z', rpe_actual: 9, rpe_planned: 7, note: null, exercises: { sessions: { id: 's1' } }, ...extra })
const antaget = (extra = {}) => ({ athlete_id: 'a', logged_at: '2026-11-03T10:01:00Z', rpe_actual: 7, rpe_planned: 7, note: PAS, exercises: { sessions: { id: 's1' } }, ...extra })

test('ugerapport: antaget sæt blander ikke planens RPE ind, rigtig RPE uændret', () => {
  const blandet = weeklyReportModel(weekFixture([rigtigt(), antaget()]), today).rows[0].training
  assert.equal(blandet.rpe, 9); assert.equal(blandet.rpeCount, 1)
  const kunPas = weeklyReportModel(weekFixture([antaget(), antaget({ logged_at: '2026-11-03T10:02:00Z' })]), today).rows[0].training
  assert.equal(kunPas.rpe, null); assert.equal(kunPas.rpeCount, 0)
  assert.equal(kunPas.completed, 1)
})

function radarRpe(rows) {
  const f = radarFixture(), id = f.ids[0]
  f.snapshot.logs.rows = rows.map((r, i) => ({ id: `l${i}`, athlete_id: id, skipped: false, sessionId: `s${i}`, ...r }))
  return coachRadarModel({ enabled: true, source: f.source, snapshot: f.snapshot, context: coachHomeModel(f.source, radarDay) })
}
const dagForan = n => new Date(Date.parse(radarDay + 'T10:00:00Z') - n * 86400000).toISOString()
test('radar: stigende RPE vises for rigtige sæt, men ikke når de seneste dage er Pas lavet', () => {
  const rows = note => [10, 9, 8, 3, 2, 1].map((n, i) => ({ logged_at: dagForan(n), rpe_actual: i < 3 ? 6 : 8, note: i < 3 ? null : note }))
  const nøgler = r => r.rows.flatMap(x => (x.signals || []).map(sg => sg.key))
  assert.ok(nøgler(radarRpe(rows(null))).includes('rpe'))
  assert.ok(!nøgler(radarRpe(rows(PAS))).includes('rpe'))
})

test('coachens ugeoverblik: laesninger springer Pas lavet-sæt over, før de når RPE-snittet', () => {
  const laes = readFileSync(new URL('../../dashboard/laesninger.js', import.meta.url), 'utf8')
  assert.ok(laes.includes('if (!erAntagetSaet(log)) addWeekRpe(c, log)'))
  assert.ok(laes.includes("erAntagetSaet } from '../dataEvidence.mjs'"))
  const c = {}
  addWeekRpe(c, { rpe_actual: 9, rpe_planned: 7 })
  assert.equal(c.rpeCount, 1); assert.equal(c.rpeDeltaSum, 2)
})

const src = p => readFileSync(new URL(p, import.meta.url), 'utf8')
test('AI-rapport og analysefane: RPE-løkkerne holder antagne sæt ude via erAntagetSaet', () => {
  const ai = src('../../dashboard/aiRapport.js'), analyse = src('../../dashboard/AnalyseTab.jsx')
  assert.ok(ai.includes('erAntagetSaet') && ai.includes("from '../exerciseProgress.js'"))
  assert.ok(ai.includes('note: log.note'))
  assert.ok(ai.includes('if (set.rpe_actual != null && !erAntagetSaet(set))'))
  assert.ok(ai.includes('if (set.skipped || set.rpe_actual == null || erAntagetSaet(set)) continue'))
  assert.ok(analyse.includes("erAntagetSaet } from '../dataEvidence.mjs'"))
  assert.ok(analyse.includes('l.rpe_actual != null && !l.skipped && !erAntagetSaet(l)'))
  assert.ok(analyse.includes('!l.skipped && l.rpe_actual != null && !erAntagetSaet(l) && parsePlannedRpe'))
})

test('dataEvidence: RPE-afvigelse og trend tæller ikke antagne sæt', () => {
  const row = (extra, i) => ({ id: `r${i}`, skipped: false, rpe_actual: 9, rpe_planned: 7, reps_completed: 5, logged_at: '2026-11-02T10:00:00Z',
    exercises: { name: 'Squat', session_id: `s${i}` }, rpe_source: 'athlete', ...extra })
  const evidence = rows => ({ rows: rows.map(r => ({ ...r, session_id: r.exercises.session_id })), today: '2026-11-03' })
  const d = rpeSignalDescription(evidence([row({}, 1), row({ rpe_actual: 7, note: PAS }, 2)]))
  assert.match(d, /2,00 fra planen i 1 egne svar/)
  const trend = rpeTrendEvidence([row({ rpe_actual: 7, note: PAS }, 1), row({ rpe_actual: 7, note: PAS }, 2)])
  assert.deepEqual(trend.rows, [])
})

test('briefing: Pas lavet-sæt fortynder ikke RPE-driften og tæller ikke som egne svar', () => {
  const sæt = (i, extra) => ({ athlete_id: 'a', rpe_actual: 8, rpe_planned: 7, skipped: false, weight: 100, reps_completed: 5,
    logged_at: `2026-11-0${(i % 3) + 1}T10:00:00Z`, set_number: i, exercises: { name: 'Squat' }, ...extra })
  const rigtige = Array.from({ length: 20 }, (_, i) => sæt(i))
  const pas = Array.from({ length: 20 }, (_, i) => sæt(100 + i, { rpe_actual: 7, note: PAS }))
  const drift = logs => (detectSignalsV2({ athlete: { id: 'a', name: 'S', status: 'aktiv' }, logs, readiness: [], today: '2026-11-04' }) || [])
    .find(sg => sg.detector === 'rpe_drift')
  assert.equal(drift(rigtige)?.severity, 'alert')
  assert.equal(drift([...rigtige, ...pas])?.severity, 'alert')
  assert.equal(drift(pas), undefined)
})

test('radar-læser: Pas lavet-sæt får ingen RPE og noten forlader ikke læseren', async () => {
  const s = radarFixture().source.readContext, id = s.athleteIds[0]
  const række = (n, note) => ({ id: 'l' + n, athlete_id: id, logged_at: radarDay + 'T10:00:00Z', skipped: false, rpe_actual: 7, note, exercises: { sessions: { id: 's' + n } } })
  const fake = mockClient({ exercise_logs: { data: [række(1, PAS), række(2, null)] }, readiness_logs: { data: [] } })
  const r = await loadRadarSnapshot({ enabled: true, scope: s, client: fake.client })
  assert.deepEqual(r.logs.rows.map(x => x.rpe_actual), [null, 7])
  assert.ok(!JSON.stringify(r).includes(PAS))
})
test('Hjem: seneste dag med kun Pas lavet tæller ikke som RPE sidst', async () => {
  const klient = rows => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: rows, error: null }) }) }) }) }) }) })
  assert.equal(await readHomeRpeLastTime({ athleteId: 'a', client: klient([{ rpe_actual: 7, note: PAS, logged_at: '2026-11-03T10:00:00Z' }]) }), false)
  assert.equal(await readHomeRpeLastTime({ athleteId: 'a', client: klient([{ rpe_actual: 8, note: null, logged_at: '2026-11-03T10:00:00Z' }]) }), true)
})
