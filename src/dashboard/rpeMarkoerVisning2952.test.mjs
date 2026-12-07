import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ugensStemme, noteUdenRpeMarkoer } from './afvigelse.js'
import { buildFourWeeks } from './coachFourWeeks.mjs'
import { visibleRpeNote } from '../rpeEvidence.mjs'

const markoer = '\n[appData2-rpe-v1:[8,100,5,"2026-12-01T10:00:00.000Z"]]'

test('lokal strip er ens med visibleRpeNote', () => {
  for (const note of ['Tungt' + markoer, markoer.trim(), 'Uden markoer', '', null, undefined, 'Midt [appData2-rpe-v1:[1]] i teksten'])
    assert.equal(noteUdenRpeMarkoer(note), visibleRpeNote(note))
})

test('ugens stemme viser atletens ord uden RPE-markoer', () => {
  assert.equal(ugensStemme([], [{ order: 1, note: 'Tungt i knaeet' + markoer }]).tekst, 'Tungt i knaeet')
})

test('ugens stemme ignorerer en note der kun er markoer', () => {
  assert.equal(ugensStemme([], [{ order: 1, note: markoer.trim() }]), null)
})

test('fire uger viser saetnoten uden RPE-markoer', () => {
  const day = '2026-12-02'
  const uger = buildFourWeeks({ athleteId: 'a1', today: new Date(day + 'T12:00:00Z'), reads: {
    logs: { status: 'ready', athleteId: 'a1', rows: [{ athlete_id: 'a1', logged_at: day + 'T09:00:00Z', note: 'Let' + markoer, exercises: { name: 'Squat' } }] },
  } })
  assert.deepEqual(uger.weeks.flatMap(w => w.notes).map(n => n.text), ['Let'])
})

test('traeningseksporten stripper RPE-markoeren', () => {
  const kilde = readFileSync(new URL('./atletHandlinger.js', import.meta.url), 'utf8')
  assert.match(kilde, /note: visibleRpeNote\(log\.note\)/)
})
