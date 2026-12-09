// Ordre 3370b: coachens valg (athletes.enkel_visning) vinder over telefonen; null giver atletens eget valg.
import test from 'node:test'
import assert from 'node:assert/strict'
import { isEnkelVisning, isEgetEnkelValg, coachensEnkelValg } from '../../enkelVisning.js'

const lager = (data = {}) => ({ getItem: k => (k in data ? data[k] : null), setItem(k, v) { data[k] = v }, removeItem(k) { delete data[k] } })

test('true og false fra coachen vinder; null giver atletens eget valg', () => {
  const id = 'syntetisk-3370b-a'
  const til = lager({ [`entropi_enkel_visning:${id}`]: '1' })
  const fra = lager()
  assert.equal(isEnkelVisning({ id, enkel_visning: null }, til), true)
  assert.equal(isEnkelVisning({ id, enkel_visning: null }, fra), false)
  assert.equal(isEnkelVisning({ id }, til), true, 'række uden kolonnen opfører sig som null')
  assert.equal(isEnkelVisning({ id, enkel_visning: true }, fra), true)
  assert.equal(isEnkelVisning({ id, enkel_visning: true }, null), true, 'coachens valg gælder også uden lager')
  assert.equal(isEnkelVisning({ id, enkel_visning: false }, til), false)
})

test('steder med kun ID (pausetimeren) følger det sidst sete coachvalg', () => {
  const id = 'syntetisk-3370b-b'
  const til = lager({ [`entropi_enkel_visning:${id}`]: '1' })
  assert.equal(isEnkelVisning(id, til), true)
  isEnkelVisning({ id, enkel_visning: false }, til)
  assert.equal(isEnkelVisning(id, til), false)
  assert.equal(isEgetEnkelValg(id, til), true, 'atletens eget valg på telefonen er bevaret')
  isEnkelVisning({ id, enkel_visning: null }, til)
  assert.equal(isEnkelVisning(id, til), true)
})

test('coachensEnkelValg og tomme input', () => {
  assert.equal(coachensEnkelValg({ enkel_visning: true }), true)
  assert.equal(coachensEnkelValg({ enkel_visning: false }), false)
  assert.equal(coachensEnkelValg({ enkel_visning: null }), null)
  assert.equal(coachensEnkelValg({ enkel_visning: 'ja' }), null)
  assert.equal(coachensEnkelValg(null), null)
  assert.equal(isEnkelVisning(null, lager()), false)
  assert.equal(isEnkelVisning(undefined, lager()), false)
})
