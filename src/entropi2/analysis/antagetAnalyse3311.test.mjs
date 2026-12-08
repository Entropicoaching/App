// Ordre 3311: et sæt gemt med "Pas lavet" er antaget (planens kg), ikke løftet. Det må ikke give
// rekord, e1RM-top eller stigende styrkelinje i læsemodellerne. Volumen og antal tæller stadig.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { personalRecords } from './personalRecords.mjs'
import { analysisModel } from './analysisModel.mjs'
import { adaptPublicContract } from './publicContract.mjs'
import { weekOverview } from './weekOverview.mjs'
import { meetPrognose } from './prognose/prognoseModel.mjs'
import { paaSigtModel } from './paasigt/paaSigtModel.mjs'
import { blocksModel } from './blokforblok/blocksModel.mjs'
import { blokslutModel } from './blokslut/blokslutModel.mjs'
import { snapshot } from './blokslut/blokslutFixture.mjs'
import { buildStrengthTrend } from '../tracking/strengthTrend.mjs'

const PAS = 'Pas lavet'
const now = new Date('2026-11-03T12:00:00Z')
const row = (day, weight, reps, extra = {}) => ({
  exercise_id: `syn-${day}-${weight}`, logged_at: day, weight, reps_completed: reps,
  exercises: { name: 'Squat', sessions: { weeks: { block_name: 'Styrke' } } }, ...extra,
})
// Uge 1-4 rigtige løft på 100 kg, uge 5 (indeværende) et Pas lavet-pas med planvægt 140 kg.
const rigtige = ['2026-10-06', '2026-10-13', '2026-10-20', '2026-10-27'].map(d => row(d, 100, 3))
const pas = row('2026-11-02', 140, 3, { note: PAS })
const props = fremgangLogs => ({ entropi2: true, now, fremgangLogs })

test('rekorder: Pas lavet-sættet giver ingen rekord', () => {
  const m = personalRecords(props([...rigtige, pas]), now)
  assert.equal(m.lifts[0].heaviest.weight, 100)
  assert.equal(m.lifts[0].bestEstimate.weight, 100)
  assert.equal(personalRecords(props([pas]), now).lifts.length, 0)
})

test('analyse: seneste dagsbedste og ugens e1RM kommer fra rigtige løft', () => {
  const m = analysisModel(props([...rigtige, pas]), now)
  assert.match(m.answers[0].message, /2026-10-27/)
  assert.equal(m.answers[0].value, '110 kg e1RM')
  const c = adaptPublicContract(props([...rigtige, pas]), now)
  const lift = weekOverview(c, now).lifts.find(l => l.lift === 'Squat')
  assert.equal(lift.value, undefined)
  assert.match(lift.message, /Ingen sammenlignelige/)
})

test('ugeoversigt: forrige uges sammenligning tæller ikke et antaget sæt', () => {
  const logs = [row('2026-10-27', 100, 3), row('2026-10-28', 150, 3, { note: PAS }), row('2026-11-02', 105, 3)]
  const c = adaptPublicContract(props(logs), now)
  const lift = weekOverview(c, now).lifts.find(l => l.lift === 'Squat')
  assert.match(lift.message, /Sidste uge: 110 kg e1RM/)
})

test('styrkelinje: uge med kun Pas lavet har ingen e1RM, rigtige uger er uændrede', () => {
  const logs = [...rigtige.slice(0, 3), row('2026-10-26', 140, 3, { note: PAS })]
  const squat = buildStrengthTrend(logs, { today: '2026-11-03' }).lifts.find(l => l.key === 'squat')
  const uge = d => squat.weeks.find(w => w.weekStart === d).e1rm
  assert.equal(uge('2026-10-26'), null)
  assert.ok(Math.abs(uge('2026-10-12') - 110) < 1e-9)
})

test('prognose: antaget sæt hæver ikke ugens top', () => {
  const day = o => new Date(Date.UTC(2026, 8, 2 + o)).toISOString().slice(0, 10)
  const hist = Array.from({ length: 10 }, (_, i) => row(day(7 * i), 100 + i, 3, { exercise_id: `s-${i}` }))
  const base = { now: '2026-11-04T12:00:00Z', meetDate: '2026-11-18' }
  const medPas = [...hist, row(day(63), 200, 3, { exercise_id: 's-pas', note: PAS })]
  assert.equal(meetPrognose({ ...base, fremgangLogs: medPas }).lifts[0].estimate,
    meetPrognose({ ...base, fremgangLogs: hist }).lifts[0].estimate)
})

test('på sigt: antaget sæt ændrer ikke procent eller top', () => {
  const nowP = '2026-11-18T12:00:00Z'
  const set = (w, weight, extra = {}) => ({ exercise_id: `syn-${w}-${weight}`,
    logged_at: `${new Date(Date.UTC(2026, 10, 16 - 7 * w)).toISOString().slice(0, 10)}T10:00:00Z`,
    weight, reps_completed: 3, exercises: { name: 'Squat', sessions: { weeks: { block_name: 'Styrke' } } }, ...extra })
  const hist = [6, 5, 4, 3, 2, 1, 0].map(w => set(w, 156 - w))
  const p = fremgangLogs => ({ entropi2: true, now: nowP, fremgangLogs })
  const med = paaSigtModel(p([...hist, set(0, 200, { note: PAS })]), nowP)
  assert.deepEqual(med, paaSigtModel(p(hist), nowP))
  assert.equal(med.lifts[0].percent, 4)
})

test('blok for blok: antaget sæt giver ikke blokkens bedste e1RM', () => {
  const wk = (n, start, sq) => ({ id: `w${n}`, week_number: n, start_date: start, block_name: 'Styrke 2', athlete_id: 'a',
    sessions: [{ id: `s${n}`, exercises: [{ id: sq, name: 'Squat', sets: 1 }] }] })
  const weeks = [wk(1, '2026-10-12', 'a1'), wk(2, '2026-10-19', 'a2'), wk(3, '2026-10-26', 'a3')]
  const set = (id, d, weight, reps, extra = {}) => ({ exercise_id: id, set_number: 1, logged_at: `${d}T10:00:00Z`, weight, reps_completed: reps, skipped: false, ...extra })
  const logs = [set('a1', '2026-10-13', 100, 5), set('a2', '2026-10-20', 105, 5), set('a3', '2026-10-27', 150, 3, { note: PAS })]
  const m = blocksModel({ weeks, logs, today: '2026-11-04', now: new Date('2026-11-04T12:00:00Z') })
  assert.equal(Math.round(m.blocks[0].lifts.squat), 123)
})

test('blokslut: antaget sæt i seneste uge giver ingen sammenligning, rigtige løft består', () => {
  const p = snapshot()
  const i = p.exerciseLogs.findIndex(r => r.exercise_id === 'ex-2-0')
  p.exerciseLogs[i] = { ...p.exerciseLogs[i], weight: 200, note: PAS }
  const m = blokslutModel(p)
  assert.equal(m.lifts[0].delta, null)
  assert.deepEqual(m.lifts.slice(1).map(l => l.delta), [11, 11, 11])
  assert.equal(m.weeks[2].sets, 4)
  assert.equal(m.weeks[2].tonnage, 1770) // volumen tæller stadig: 200*3 + 120*3 + 130*3 + 140*3
})
