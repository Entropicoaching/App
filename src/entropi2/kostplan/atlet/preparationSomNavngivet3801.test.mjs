// 3801: "Som navngivet: <navn>" er pladsholder (navnet igen), ikke en tilberedning for atleten.
import test from 'node:test'
import assert from 'node:assert/strict'
import { preparationSuffix } from './approvedShoppingModel.mjs'

test('Som navngivet vises ikke som tilberedning', () => {
  assert.equal(preparationSuffix('Som navngivet: Havregryn'), '')
  assert.equal(preparationSuffix('Som navngivet: Kylling, kød, rå'), '')
})

test('rigtig tilberedning og de gamle pladsholdere er uændrede', () => {
  assert.equal(preparationSuffix('Kogt'), ' Tilberedning: Kogt.')
  assert.equal(preparationSuffix('rå'), ' Tilberedning: rå.')
  assert.equal(preparationSuffix('unspecified'), '')
  assert.equal(preparationSuffix('as-named; otherwise unspecified'), '')
})
