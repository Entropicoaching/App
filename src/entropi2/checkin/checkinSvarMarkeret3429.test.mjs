import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sendSvar, erUsvaret } from './CoachWeeklyCheckin.mjs'

// Ordre 3429: Send svar markerer check-in som besvaret uden genindlæsning; fejl lader det stå usvaret.
test('lykkedes svar kalder onSent og kortet bliver besvaret', async () => {
  let answered = null
  const kind = await sendSvar({ send: async () => {}, onSent: () => { answered = 'synthetic-a' } })
  assert.equal(kind, 'sent')
  assert.equal(erUsvaret({ replied: false, answered: null, athleteId: 'synthetic-a' }), true)
  assert.equal(erUsvaret({ replied: false, answered, athleteId: 'synthetic-a' }), false)
})

test('fejlet svar giver error og kortet forbliver usvaret', async () => {
  let called = 0
  const kind = await sendSvar({ send: async () => { throw new Error('net') }, onSent: () => { called += 1 } })
  assert.equal(kind, 'error')
  assert.equal(called, 0)
  assert.equal(erUsvaret({ replied: false, answered: null, athleteId: 'synthetic-a' }), true)
})

test('besvaret ved genindlæsning og svar på anden atlet påvirker rigtigt', () => {
  assert.equal(erUsvaret({ replied: true, answered: null, athleteId: 'synthetic-a' }), false)
  assert.equal(erUsvaret({ replied: false, answered: 'synthetic-b', athleteId: 'synthetic-a' }), true)
})

test('kortet bruger erUsvaret med answered', () => {
  const source = readFileSync(new URL('./CoachWeeklyCheckin.mjs', import.meta.url), 'utf8')
  assert.match(source, /erUsvaret\(\{ replied: state\.replied, answered, athleteId \}\)/)
})
