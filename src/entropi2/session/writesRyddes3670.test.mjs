// Ordre 3670 (fund 3 i 3645 TJEK): en post i writes blev aldrig slettet efter gemt. Forsvandt rækken ved en
// genhentning (coach sletter sættet, fortryd fra Program), stod sættet som "waiting", og Godkendt var låst,
// til passet blev genmonteret. Nu fjernes posten, når værtens række har bekræftet sættet gemt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionController } from './sessionModel.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

function host() {
  const f = quickSetFixture()
  const c = createSessionController(() => f.p)
  c.start()
  const approve = () => { const s = c.state(); return c.approve(s.key, s.input, s.selection.stamp) }
  return { f, c, approve }
}

test('gemt sæt forsvinder ved genhentning: Godkendt låses op igen uden genmontering', async () => {
  const { f, c, approve } = host()
  assert.equal(await approve(), true)
  assert.equal(c.state().key, 'quick-a_2')
  // Genhentning uden rækken, fx coach har slettet sættet.
  f.p.exerciseLogs = []
  const s = c.state()
  assert.equal(s.key, 'quick-a_1')
  assert.equal(s.phase, 'idle')
  assert.equal(await approve(), true)
  assert.deepEqual(f.calls.map(call => call.set_number), [1, 1])
})

test('senere sæt i samme pas låses heller ikke, når et tidligere gemt sæt slettes', async () => {
  const { f, c, approve } = host()
  assert.equal(await approve(), true)
  assert.equal(await approve(), true)
  c.state()
  f.p.exerciseLogs = f.p.exerciseLogs.filter(row => row.set_number !== 2)
  assert.equal(c.state().key, 'quick-a_2')
  assert.equal(c.state().phase, 'idle')
  assert.equal(await approve(), true)
  assert.deepEqual(f.calls.map(call => call.set_number), [1, 2, 2])
})

test('svaret saved uden række hos værten rydder ikke posten: sættet sendes ikke igen', async () => {
  const { f, c, approve } = host()
  f.p.onLogSet = (ex, set_number) => { f.calls.push({ set_number }); return { phase: 'saved' } }
  assert.equal(await approve(), false)
  assert.equal(c.state().phase, 'waiting')
  assert.equal(await approve(), false)
  assert.equal(f.calls.length, 1)
})
