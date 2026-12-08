// Ordre 3255: "Pas lavet" gemmer den faste note `Pas lavet`, så coach og check-in kan se, at sættene er antaget.
// Noten må ikke blive atletens stemme (forsidens ugens stemme, ugens feedback, fire uger).
import test from 'node:test'
import assert from 'node:assert/strict'
import { planlagteSaet, PAS_LAVET_NOTE } from './enkelPas.mjs'
import { ugensStemme } from '../../dashboard/afvigelse.js'
import { summarizeWeek } from '../../athlete/ugeFeedback.js'
import { buildFourWeeks } from '../../dashboard/coachFourWeeks.mjs'
import { rpeNote } from '../../rpeEvidence.mjs'

const session = { exercises: [
  { id: 'e1', sets: 3, reps: '5', recommended_weight: 100, intensity: 'RPE 8' },
  { id: 'e2', sets: 2, reps: '8', recommended_weight: 40, intensity: '' },
] }
const rpe = s => { const m = /RPE\s*(\d+(?:[.,]\d+)?)/i.exec(String(s || '')); return m ? Number(m[1].replace(',', '.')) : null }

test('Pas lavet giver noten `Pas lavet` på alle sæt', () => {
  assert.equal(PAS_LAVET_NOTE, 'Pas lavet')
  const saet = planlagteSaet(session, [], rpe)
  assert.equal(saet.length, 5)
  for (const s of saet) assert.equal(s.input.note, 'Pas lavet')
})

test('et manuelt logget sæt røres ikke og har ingen note', () => {
  const manuelt = { exercise_id: 'e1', set_number: 1, weight: 100, reps_completed: 5, note: null }
  const saet = planlagteSaet(session, [manuelt], rpe)
  assert.equal(saet.length, 4)
  assert.ok(!saet.some(s => s.exerciseId === 'e1' && s.setNumber === 1))
  assert.equal(manuelt.note, null)
})

test('noten overlever rpeNote uændret, også med RPE-markør', () => {
  assert.equal(rpeNote(PAS_LAVET_NOTE, {}, false), 'Pas lavet')
  assert.match(rpeNote(PAS_LAVET_NOTE, { rpe_actual: 8 }, true), /^Pas lavet\n\[appData2-rpe-v1:/)
})

test('ugens stemme tæller ikke Pas lavet som atletens tekst', () => {
  assert.equal(ugensStemme([], [{ order: 1, note: 'Pas lavet' }, { order: 1, note: 'Pas lavet\n[appData2-rpe-v1:[8,100,5,"x"]]' }]), null)
  const s = ugensStemme([], [{ order: 1, note: 'Pas lavet' }, { order: 2, note: 'Tung dag' }])
  assert.equal(s.tekst, 'Tung dag')
  assert.equal(s.flereTekster, 0)
})

test('ugens feedback viser ikke Pas lavet under atletens noter', () => {
  const week = { sessions: [{ id: 's1', exercises: [{ id: 'e1', sets: 2, reps: '5' }] }] }
  const out = summarizeWeek(week, [
    { exercise_id: 'e1', set_number: 1, weight: 100, reps_completed: 5, note: 'Pas lavet' },
    { exercise_id: 'e1', set_number: 2, weight: 100, reps_completed: 5, note: 'Knæet fint' },
  ])
  assert.deepEqual(out.noter.map(n => n.tekst), ['Knæet fint'])
})

test('fire uger lægger ikke Pas lavet i atletens noter', () => {
  const ready = rows => ({ status: 'ready', athleteId: 'a', rows })
  const model = buildFourWeeks({ athleteId: 'a', today: new Date('2026-12-08T12:00:00Z'), reads: {
    weeks: ready([]), videos: ready([]),
    logs: ready([{ athlete_id: 'a', logged_at: '2026-12-07T10:00:00Z', note: 'Pas lavet' },
      { athlete_id: 'a', logged_at: '2026-12-07T10:01:00Z', note: 'Pas lavet\n[appData2-rpe-v1:[8,100,5,"x"]]' }]),
  } })
  assert.equal(model.weeks.reduce((n, w) => n + w.notes.length, 0), 0)
  assert.equal(model.weeks[0].logs.length, 2)
})
