// Ordre 4272: den automatiske udkastnote sendes ikke med til atleten; alt andet i udkastet er uændret.
import test from 'node:test'
import assert from 'node:assert/strict'
import { fjernForaeldetKgNote, udkastTilAfsendelse } from './naesteUgeUdkast.js'

const pas = (weight, note) => ({ sessions: [{ label: 'Dag 1 Squat', exercises: [{ name: 'Squat', sets: [{ reps: 5, weight }], ...(note ? { note } : {}) }] }] })

test('ændret kg fjerner udkastets kg-note, men beholder coachens egen note', () => {
  const ud = fjernForaeldetKgNote(pas(82.5, 'Hold ryggen | +2.5kg (RPE 6.5 < plan)'), pas(85, 'Hold ryggen | +2.5kg (RPE 6.5 < plan)'))
  assert.equal(ud.sessions[0].exercises[0].note, 'Hold ryggen')
  const kun = fjernForaeldetKgNote(pas(82.5, '-2.5kg (RPE 9.5 > plan)'), pas(80, '-2.5kg (RPE 9.5 > plan)'))
  assert.equal('note' in kun.sessions[0].exercises[0], false)
})

test('uændret kg eller anden note lader udkastet være', () => {
  const samme = pas(82.5, '+2.5kg (RPE 6.5 < plan)')
  assert.equal(fjernForaeldetKgNote(pas(82.5, '+2.5kg (RPE 6.5 < plan)'), samme), samme)
  const gentag = pas(85, 'gentag - mange skippede sæt sidste uge')
  assert.equal(fjernForaeldetKgNote(pas(80, 'gentag - mange skippede sæt sidste uge'), gentag), gentag)
})

const udkast = note => ({
  start_date: '2026-12-21', source_week_id: 'w1', target_week_number: 2, target_week_id: null, progression_state_id: 's1',
  p_payload: { athleteId: 'a1', week: 2, blockName: 'Base', coachNote: note, sessions: [{ label: 'Dag 2 Bænk', exercises: [{ name: 'Bænkpres', sets: [{ reps: 6, weight: 57.5 }] }] }] },
})

test('edge-funktionens og mockens udkastnote fjernes før afsendelse', () => {
  for (const hvem of ['Marc', 'coach']) {
    const ud = udkastTilAfsendelse(udkast(`UDKAST uge 2 - genereret 2026-12-16, SKAL reviewes af ${hvem}`))
    assert.equal('coachNote' in ud.p_payload, false)
    assert.equal(ud.p_payload.sessions[0].exercises[0].sets[0].weight, 57.5)
    assert.equal(ud.progression_state_id, 's1')
  }
})

test('en note coachen selv har skrevet sendes uændret', () => {
  const egen = udkast('Fokus på bænk denne uge')
  assert.equal(udkastTilAfsendelse(egen), egen)
})

test('udkast uden note eller payload går uændret igennem', () => {
  const uden = udkast(undefined)
  assert.equal(udkastTilAfsendelse(uden), uden)
  assert.equal(udkastTilAfsendelse(null), null)
})
