// Ordre 3293: når ét sæt ikke kunne gemmes, siger visningen det, og et nyt tryk gemmer kun de sæt, der mangler.
import test from 'node:test'
import assert from 'node:assert/strict'
import { lavPasLavet } from './enkelPas.mjs'

const saet = n => Array.from({ length: n }, (_, i) => ({ exerciseId: 'ex1', setNumber: i + 1 }))
const timers = { setTimeout: () => 1, clearTimeout: () => {} }

test('ét afvist sæt giver status fejl, og nyt tryk gemmer kun det manglende sæt', async () => {
  const skrevet = []
  let afvis = true
  const ctl = lavPasLavet({ gem: async s => { if (s.setNumber === 2 && afvis) return false; skrevet.push(s.setNumber); return true }, timers })
  assert.equal(ctl.tryk('p1', saet(3)), true)
  await ctl.flush()
  assert.equal(ctl.status('p1'), 'fejl')
  assert.deepEqual(skrevet.sort(), [1, 3])
  afvis = false
  // Visningen sender igen alle tre sæt (logs er ikke nået at opdatere); kun sæt 2 må skrives.
  assert.equal(ctl.tryk('p1', saet(3)), true)
  await ctl.flush()
  assert.equal(ctl.status('p1'), 'gemt')
  assert.deepEqual(skrevet.sort(), [1, 2, 3])
})

test('kastet fejl tæller også som fejl, og fortryd fra fejl er ikke nødvendig', async () => {
  const ctl = lavPasLavet({ gem: async () => { throw new Error('net') }, timers })
  ctl.tryk('p1', saet(2)); await ctl.flush()
  assert.equal(ctl.status('p1'), 'fejl')
})
