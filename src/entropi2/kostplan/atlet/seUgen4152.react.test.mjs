// Ordre 4152 (Marc 13. dec.): Hjems "Se ugens måltider" og Kost i dags "Ugens måltider" ruller Kost frem til Ugen (4101).
// Signalet lever kun i hukommelsen (og sessionStorage i browseren) i 30 sekunder og tages én gang. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { UgeOverblikView } from './UgeOverblik.mjs'
import { ugeDatoer, bygUge } from './ugeOverblikModel.mjs'
import { bestilSeUgen, tagSeUgen, rulTilUgen } from './seUgenSignal.mjs'
import { tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const food = (id, name, grams) => ({ id, name, grams })
const dag = (d, i) => ({ date: d, meals: [{ id: d + 'a', name: 'Kl. 18:30 · Aftensmad', foods: [food('b', 'Ret ' + (i + 1), 300)] }] })
const raekker = bygUge(ugeDatoer('2026-12-07').map(dag))

test('signalet gælder én gang og højst 30 sekunder', () => {
  assert.equal(tagSeUgen(), false)
  bestilSeUgen(1000)
  assert.equal(tagSeUgen(1000 + 29999), true)
  assert.equal(tagSeUgen(1000 + 29999), false)
  bestilSeUgen(1000)
  assert.equal(tagSeUgen(1000 + 30000), false)
})

test('rulTilUgen ruller til Ugen, når den findes, ellers intet', () => {
  const kald = []
  const doc = { querySelector: sel => sel === '[data-uge-overblik]' ? { scrollIntoView: o => kald.push(o) } : null }
  assert.equal(rulTilUgen(doc), true)
  assert.deepEqual(kald, [{ block: 'start', behavior: 'smooth' }])
  assert.equal(rulTilUgen({ querySelector: () => null }), false)
  assert.equal(rulTilUgen(undefined), false)
})

async function mount(t, el) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(el); await tick() })
  return dom
}

test('Ugen ruller sig ikke frem uden bestilling', async t => {
  const rullet = []
  await mount(t, h(UgeOverblikView, { raekker, today: '2026-12-07', bred: false, hour: 16, rul: () => rullet.push(true) }))
  await act(async () => { await new Promise(r => setTimeout(r, 450)) })
  assert.deepEqual(rullet, [])
})

test('Ugen ruller sig frem én gang, når Hjem har bestilt det', async t => {
  const rullet = []
  bestilSeUgen()
  await mount(t, h(UgeOverblikView, { raekker, today: '2026-12-07', bred: false, hour: 16, rul: () => rullet.push(true) }))
  await act(async () => { await new Promise(r => setTimeout(r, 450)) })
  // Rulles straks og igen efter 400 ms (Kost i dag over Ugen vokser, mens den hentes); signalet er brugt.
  assert.deepEqual(rullet, [true, true])
  assert.equal(tagSeUgen(), false)
})
