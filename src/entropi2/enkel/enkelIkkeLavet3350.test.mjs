// Ordre 3350: "Ikke lavet" i enkel visning markerer alle passets sæt som sprunget over; fortryd virker; ugen kan blive klaret.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'
import { lavPasLavet, planlagteSaet } from './enkelPas.mjs'
import { ikkeLavetSaet, gemEllerSpring } from './ikkeLavet.mjs'
import { programUge } from '../home/checkinAabnerUge.mjs'
import { PAS_LAVET_NOTE } from '../../exerciseProgress.js'

const squat = { id: 'e1', name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', recommended_weight: 80 }
const amrap = { id: 'e2', name: 'Squat AMRAP', sets: 1, reps: 'AMRAP', intensity: '', recommended_weight: 70 }
const pas1 = { id: 's1', title: 'Pas 1', weekday: 0, exercises: [squat, amrap] }
const pas2 = { id: 's2', title: 'Pas 2', weekday: 3, exercises: [{ id: 'e3', name: 'Bænk', sets: 2, reps: '8', intensity: 'RPE 7' }] }
const rpe = s => { const m = /RPE\s*(\d+)/.exec(s || ''); return m ? Number(m[1]) : null }
// Skærmteksten "Pas ikke lavet" efter trykket dækkes af e2e/enkel-ikke-lavet-3350.spec.mjs.
// Ordre 3689: falsk ur uden rigtig tid; prøven udløser selv ventetiden og venter på status i stedet for et fast tidsrum.
const falskUr = () => { const k = []; return { timers: { setTimeout: fn => { k.push(fn); return k.length }, clearTimeout() {} }, udloes: () => k.splice(0).forEach(fn => fn()) } }
const venterPaa = async (ok) => { for (let i = 0; i < 1000 && !ok(); i++) await new Promise(r => setImmediate(r)) }

test('ikke lavet markerer alle sæt uden række, også AMRAP', () => {
  const saet = ikkeLavetSaet(pas1, [{ exercise_id: 'e1', set_number: 1 }], rpe)
  assert.deepEqual(saet.map(s => `${s.exerciseId}:${s.setNumber}`), ['e1:2', 'e1:3', 'e2:1'])
  assert.ok(saet.every(s => s.sprunget === true))
  assert.equal(saet[0].plannedRpe, 8)
})

test('skriveren sender sprunget til skipSet og resten til gem', async () => {
  const kald = []
  const skriv = gemEllerSpring(s => { kald.push(['gem', s.setNumber]); return true }, (id, n, r) => { kald.push(['spring', id, n, r]) })
  await skriv(ikkeLavetSaet(pas2, [], rpe)[0])
  await skriv(planlagteSaet(pas2, [], rpe)[1])
  assert.deepEqual(kald, [['spring', 'e3', 1, 7], ['gem', 2]])
})

test('ventetiden og fortryd: intet skrives, når der fortrydes', async () => {
  const kald = []
  const ctl = lavPasLavet({ gem: gemEllerSpring(() => true, (id, n) => { kald.push([id, n]) }), ventetid: 10000,
    timers: { setTimeout: () => 7, clearTimeout() {} } })
  assert.equal(ctl.tryk('s2', ikkeLavetSaet(pas2, [], rpe)), true)
  assert.equal(ctl.status('s2'), 'venter')
  assert.equal(ctl.fortryd('s2'), true)
  assert.equal(ctl.status('s2'), null)
  assert.deepEqual(kald, [])
})

test('ikke lavet skriver alle sæt, når ventetiden er gået', async () => {
  const kald = []
  const ur = falskUr()
  const ctl = lavPasLavet({ gem: gemEllerSpring(() => true, (id, n) => { kald.push(`${id}:${n}`) }), timers: ur.timers })
  ctl.tryk('s1', ikkeLavetSaet(pas1, [], rpe))
  assert.equal(ctl.status('s1'), 'venter')
  ur.udloes()
  await venterPaa(() => ctl.status('s1') === 'gemt')
  assert.deepEqual(kald, ['e1:1', 'e1:2', 'e1:3', 'e2:1'])
  assert.equal(ctl.status('s1'), 'gemt')
})

const vis = (props, week = { sessions: [pas1, pas2] }) => renderToStaticMarkup(h(EnkelUge, { week, exerciseLogs: [], parsePlannedRpe: rpe, gem: () => true, onRet: () => {}, ...props }))

test('knappen "Ikke lavet" vises kun med skipSet og et pas, der ikke er gemt', () => {
  assert.equal((vis({ skipSet: () => {} }).match(/data-enkel-ikke-lavet/g) || []).length, 2)
  assert.doesNotMatch(vis({}), /data-enkel-ikke-lavet/)
  assert.doesNotMatch(vis({ skipSet: () => {}, readOnly: true }), /data-enkel-ikke-lavet/)
  const logs = [1, 2, 3].map(n => ({ exercise_id: 'e1', set_number: n, skipped: false, note: PAS_LAVET_NOTE })).concat({ exercise_id: 'e2', set_number: 1 })
  const html = vis({ skipSet: () => {}, exerciseLogs: logs }, { sessions: [pas1] })
  assert.doesNotMatch(html, /data-enkel-ikke-lavet/)
})

test('uge med et pas lavet og et ikke lavet er klaret; AMRAP efter Pas lavet blokerer ikke', () => {
  const ATLET = 'synthetic-3350'
  const uge = { id: 'w1', athlete_id: ATLET, start_date: '2026-11-30', week_number: 1, sessions: [pas1, pas2] }
  const log = (exercise_id, set_number, skipped, note) => ({ athlete_id: ATLET, exercise_id, set_number, skipped, note, logged_at: '2026-12-02T10:00:00Z' })
  const base = { enabled: true, athleteId: ATLET, allWeeks: [uge], now: new Date('2026-12-03T15:00:00Z') }
  // pas 1 lavet med Pas lavet (AMRAP-sættet står uskrevet), pas 2 ikke lavet
  const lavet = [1, 2, 3].map(n => log('e1', n, false, PAS_LAVET_NOTE))
  const ikke = [1, 2].map(n => log('e3', n, true, null))
  assert.equal(programUge({ ...base, exerciseLogs: lavet }).allDone, false)
  const u = programUge({ ...base, exerciseLogs: [...lavet, ...ikke] })
  assert.deepEqual([u.allDone, u.total, u.addressed], [true, 2, 2])
  // begge pas ikke lavet (alle sæt, også AMRAP)
  const alle = [...[1, 2, 3].map(n => log('e1', n, true, null)), log('e2', 1, true, null), ...ikke]
  assert.equal(programUge({ ...base, exerciseLogs: alle }).allDone, true)
})
