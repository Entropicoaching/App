import test from 'node:test'
import assert from 'node:assert/strict'
import { athleteAnswerContent } from './athleteConversation.mjs'

// Synthetic question text only; emoji sits across the 240 limit.
const question = text => ({ value: { content: text } })

test('citat afkortes efter tegn og skaerer ikke et emoji over', () => {
  const text = 'a'.repeat(239) + '😀' + 'b'.repeat(20)
  const out = athleteAnswerContent(question('Har du det godt? ' + text.slice(17)), 'Ja')
  const quote = out.split('\n')[0].slice('Svar på: '.length)
  assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(quote), 'ingen enlige surrogater')
  assert.ok(quote.endsWith('…'))
})

test('kort tekst og praecis 240 tegn afkortes ikke', () => {
  const text = 'Har ' + '😀'.repeat(236)
  assert.equal(Array.from(text).length, 240)
  assert.equal(athleteAnswerContent(question(text), 'Ja'), `Svar på: ${text}\nJa`)
})
