import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Ordre 4270: atletens vurdering og note står under passet i coachens Programfane med datoen for passets seneste log.
// Funktionen ligger lokalt i ProgramTab (lukkede prøve-loadere), så prøven læser den fra kilden. Syntetiske data.
const kilde = readFileSync(new URL('./ProgramTab.jsx', import.meta.url), 'utf8')
const del = kilde.split('// pasNoteLinje:start')[1]?.split('// pasNoteLinje:slut')[0]
const pasNoteLinje = del ? new Function(`${del}; return pasNoteLinje`)() : () => { throw new Error('pasNoteLinje mangler i ProgramTab') }
const pas = { id: 's1', athlete_rating: 4, athlete_comment: 'Hoften strammede i tredje sæt' }
const logs = [
  { exercise_id: 'e1', logged_at: '2026-12-15T09:00:00Z', exercises: { session_id: 's1' } },
  { exercise_id: 'e1', logged_at: '2026-12-16T05:50:00Z', exercises: { session_id: 's1' } },
  { exercise_id: 'e9', logged_at: '2026-12-18T09:00:00Z', exercises: { session_id: 'andet' } },
]

test('vurdering, note og dato for passets seneste log', () => {
  assert.equal(pasNoteLinje(pas, logs), 'Atleten 16. dec.: 4 af 5 · Hoften strammede i tredje sæt')
})

test('kun note, kun vurdering, uden logs og intet at vise', () => {
  assert.equal(pasNoteLinje({ id: 's1', athlete_comment: ' tung ' }, logs), 'Atleten 16. dec.: tung')
  assert.equal(pasNoteLinje({ id: 's1', athlete_rating: 3 }, null), 'Atleten: 3 af 5')
  assert.equal(pasNoteLinje({ id: 's1', athlete_rating: null, athlete_comment: '' }, logs), null)
  assert.equal(pasNoteLinje({ id: 's1', athlete_rating: 9 }, logs), null)
})

test('Programfanen viser linjen under passet', () => {
  assert.match(kilde, /const linje = pasNoteLinje\(session, athleteLogs\); return linje && <div data-pas-note-4270=""/)
})
