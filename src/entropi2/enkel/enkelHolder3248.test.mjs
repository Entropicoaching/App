// Ordre 3248: "Pas lavet" lægger alle sæt i den almindelige kø med det samme, så en lukket side aldrig efterlader et halvt pas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { lavPasLavet } from './enkelPas.mjs'

const saet = n => Array.from({ length: n }, (_, i) => ({ setNumber: i + 1 }))

test('flush starter alle sæt, før det første er svaret (ingen halvt pas ved lukket side)', async () => {
  const startet = [], aaben = []
  const gem = s => new Promise(resolve => { startet.push(s.setNumber); aaben.push(resolve) })
  const ctl = lavPasLavet({ gem, ventetid: 10000, timers: { setTimeout: () => 1, clearTimeout: () => {} } })
  assert.equal(ctl.tryk('p1', saet(4)), true)
  const flush = ctl.flush()
  await Promise.resolve(); await Promise.resolve()
  assert.deepEqual(startet, [1, 2, 3, 4])
  aaben.forEach(r => r(true)); await flush
  assert.equal(ctl.status('p1'), 'gemt')
})

test('dobbelttryk gemmer præcis én gang, og et mislykket sæt giver ikke gemt', async () => {
  let kald = 0
  const ctl = lavPasLavet({ gem: async s => { kald++; return s.setNumber !== 2 }, timers: { setTimeout: () => 1, clearTimeout: () => {} } })
  assert.equal(ctl.tryk('p1', saet(3)), true)
  assert.equal(ctl.tryk('p1', saet(3)), false)
  await ctl.flush()
  assert.equal(kald, 3)
  assert.equal(ctl.status('p1'), 'fejl')
})
