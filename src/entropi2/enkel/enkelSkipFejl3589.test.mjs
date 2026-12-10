// Ordre 3589 (fund 4 i plan 3563): et delvist fejlet "Ikke lavet" efterfulgt af "Pas lavet" må ikke springe sæt over.
// Før nøglede lavPasLavet kun på øvelse og sætnummer, så et sprunget sæt talte som gemt med planens tal.
import test from 'node:test'
import assert from 'node:assert/strict'
import { lavPasLavet } from './enkelPas.mjs'
import { gemEllerSpring } from './ikkeLavet.mjs'

const timers = { setTimeout: () => 1, clearTimeout: () => {} }
const sprunget = [1, 2].map(n => ({ exerciseId: 'ex1', setNumber: n, sprunget: true }))
const planlagt = [1, 2].map(n => ({ exerciseId: 'ex1', setNumber: n }))

test('delvist fejlet "Ikke lavet" og så "Pas lavet": alle passets sæt gemmes med den almindelige skriver', async () => {
  const gemt = [], sprang = []
  const ctl = lavPasLavet({ timers, gem: gemEllerSpring(
    async s => { gemt.push(s.setNumber); return true },
    async (id, n) => { if (n === 2) return false; sprang.push(n); return true }) })
  ctl.tryk('p1', sprunget); await ctl.flush()
  assert.equal(ctl.status('p1'), 'fejl')
  assert.deepEqual(sprang, [1])
  // Logs er ikke nået at opdatere, så visningen sender begge sæt som "Pas lavet".
  ctl.tryk('p1', planlagt); await ctl.flush()
  assert.equal(ctl.status('p1'), 'gemt')
  assert.deepEqual(gemt.sort(), [1, 2])
})

test('fejler skipSet (false), står passet som fejl, ikke som gemt', async () => {
  const ctl = lavPasLavet({ timers, gem: gemEllerSpring(async () => true, async () => false) })
  ctl.tryk('p1', sprunget); await ctl.flush()
  assert.equal(ctl.status('p1'), 'fejl')
})

test('nyt forsøg af samme slags skriver stadig kun de manglende sæt (3293 uændret)', async () => {
  const sprang = []
  let afvis = true
  const ctl = lavPasLavet({ timers, gem: gemEllerSpring(async () => true,
    async (id, n) => { if (n === 2 && afvis) return false; sprang.push(n); return true }) })
  ctl.tryk('p1', sprunget); await ctl.flush()
  afvis = false
  ctl.tryk('p1', sprunget); await ctl.flush()
  assert.equal(ctl.status('p1'), 'gemt')
  assert.deepEqual(sprang.sort(), [1, 2])
})
