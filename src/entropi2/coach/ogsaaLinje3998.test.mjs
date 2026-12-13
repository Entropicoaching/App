import test from 'node:test'
import assert from 'node:assert/strict'
import { alsoLine } from './coachAttention.mjs'

const VIDEO = 'Video venter på feedback'

test('3998: række med kun videoer har ingen Også-linje', () => {
  assert.equal(alsoLine([VIDEO, VIDEO]), null)
  assert.equal(alsoLine([VIDEO, VIDEO, VIDEO]), null)
})

test('3998: række med besked og video: Også nævner kun video', () => {
  assert.equal(alsoLine(['1 ulæst besked', VIDEO]), 'Også: video venter på feedback')
  assert.equal(alsoLine(['1 ulæst besked', VIDEO, VIDEO]), 'Også: 2 videoer venter på feedback')
  assert.equal(alsoLine([VIDEO, '1 ulæst besked', VIDEO]), 'Også: 1 ulæst besked')
})

test('3998: andre grunde der er lig rækkens egen, gentages ikke', () => {
  assert.equal(alsoLine(['Protein under målet', 'Protein under målet']), null)
})
