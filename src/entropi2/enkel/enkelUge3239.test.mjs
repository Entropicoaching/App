// Ordre 3239: slås valget til under Mig, følger Program det med det samme, også uden om Hjem (Hjem er ellers den eneste, der sætter Programs valg).
import test from 'node:test'
import assert from 'node:assert/strict'

const { setEnkelVisning, ENKEL_PROGRAM_GLOBAL } = await import('../../enkelVisning.js')
const lager = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } }

test('3239: valget under Mig opdaterer Programs hukommelse til og fra', () => {
  const storage = lager()
  assert.equal(setEnkelVisning('atlet-3239', true, storage), true)
  assert.equal(globalThis[ENKEL_PROGRAM_GLOBAL]['atlet-3239'], true)
  assert.equal(setEnkelVisning('atlet-3239', false, storage), true)
  assert.equal(globalThis[ENKEL_PROGRAM_GLOBAL]['atlet-3239'], false)
})

test('3239: uden lager eller atlet sker der ingenting', () => {
  assert.equal(setEnkelVisning('', true, lager()), false)
  assert.equal(globalThis[ENKEL_PROGRAM_GLOBAL]?.[''], undefined)
})
