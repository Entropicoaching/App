// ORDRE 2514: lukkes fanen mens en sletning venter, advarer browseren; Fortryd og fuldført sletning fjerner advarslen.
import test from 'node:test'
import assert from 'node:assert/strict'

const lyttere = new Set()
globalThis.window = { addEventListener: (t, f) => t === 'beforeunload' && lyttere.add(f), removeEventListener: (t, f) => t === 'beforeunload' && lyttere.delete(f) }
const { exerciseDeletion } = await import('./exerciseDeletion.js')

test('advarsel ved lukning mens en sletning venter, væk efter Fortryd', () => {
  const timere = []; const later = fn => (timere.push(fn), timere.length)
  assert.equal(lyttere.size, 0)
  exerciseDeletion.schedule({ id: 'a', name: 'Planke', remove: async () => {} }, { later })
  assert.equal(lyttere.size, 1)
  const [advar] = lyttere; const e = { prevented: false, preventDefault() { this.prevented = true } }; advar(e)
  assert.ok(e.prevented); assert.equal(e.returnValue, '')
  assert.ok(exerciseDeletion.undo('a', () => {}))
  assert.equal(lyttere.size, 0)
})

test('advarsel væk, når sletningen er gennemført', async () => {
  let kor; const later = fn => { kor = fn; return 1 }
  exerciseDeletion.schedule({ id: 'b', name: 'Planke', remove: async () => {} }, { later })
  assert.equal(lyttere.size, 1)
  await kor()
  assert.equal(lyttere.size, 0)
})
