// Ordre 4232: for en familie (accepteret i en husstand) står Fælles øverst under Kost; uden husstand nederst som før.
// Fælles flyttes uden at blive monteret igen. Kun syntetiske id'er.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { FaellesOeverst } from '../../Entropi2Kost.mjs'
import { iHusstand } from './faellesKlient.mjs'
import { all, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const mig = '42320000-0000-4000-8000-00000000a001'
const hus = '42320000-0000-4000-8000-000000000999'
const klient = (rows, { fejl = false } = {}) => ({ from(navn) {
  assert.equal(navn, 'kost_husstand_medlem_v1')
  let r = [...rows]
  const q = { select: () => q, eq(k, v) { r = r.filter(x => x[k] === v); return q },
    limit: () => Promise.resolve(fejl ? { data: null, error: { code: '42P01' } } : { data: r, error: null }) }
  return q
} })

test('4232: iHusstand er sand kun for et accepteret medlem; fejl og ingen tabel giver falsk', async () => {
  assert.equal(await iHusstand(klient([{ husstand_id: hus, athlete_id: mig, status: 'accepteret' }]), mig), true)
  assert.equal(await iHusstand(klient([{ husstand_id: hus, athlete_id: mig, status: 'inviteret' }]), mig), false)
  assert.equal(await iHusstand(klient([{ husstand_id: hus, athlete_id: 'anden', status: 'accepteret' }]), mig), false)
  assert.equal(await iHusstand(klient([], { fejl: true }), mig), false)
})

async function vis(t, client) {
  const dom = hostFixture(), root = createRoot(dom.host), monteret = []
  const Del = ({ navn }) => { useEffect(() => { monteret.push(navn) }, []); return h('section', { 'aria-label': navn }, navn) }
  await act(async () => {
    root.render(h(FaellesOeverst, { client, athleteId: mig, faelles: h(Del, { key: 'faelles', navn: 'Fælles' }),
      dele: [h(Del, { key: 'dag', navn: 'Kost i dag' }), h(Del, { key: 'praef', navn: 'Kostønsker' })] }))
    await tick()
  })
  for (let i = 0; i < 6; i++) await act(async () => { await tick() })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  return { orden: all(dom.host, 'section').map(n => n.getAttribute('aria-label')), monteret }
}

test('4232: familie: Fælles øverst under Kost og monteres kun én gang', async t => {
  const { orden, monteret } = await vis(t, klient([{ husstand_id: hus, athlete_id: mig, status: 'accepteret' }]))
  assert.deepEqual(orden, ['Fælles', 'Kost i dag', 'Kostønsker'])
  assert.equal(monteret.filter(n => n === 'Fælles').length, 1)
})

test('4232: uden husstand står Fælles nederst som før', async t => {
  const { orden } = await vis(t, klient([]))
  assert.deepEqual(orden, ['Kost i dag', 'Kostønsker', 'Fælles'])
})

test('4243: før svaret fra iHusstand er kendt vises intet Fælles-kort, så det ikke hopper', async t => {
  let svar
  const venter = { from() { const q = { select: () => q, eq: () => q, limit: () => new Promise(res => { svar = res }) }; return q } }
  const dom = hostFixture(), root = createRoot(dom.host)
  const Del = ({ navn }) => h('section', { 'aria-label': navn }, navn)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => {
    root.render(h(FaellesOeverst, { client: venter, athleteId: mig, faelles: h(Del, { key: 'faelles', navn: 'Fælles' }),
      dele: [h(Del, { key: 'dag', navn: 'Kost i dag' }), h(Del, { key: 'praef', navn: 'Kostønsker' })] }))
    await tick()
  })
  const navne = () => all(dom.host, 'section').map(n => n.getAttribute('aria-label'))
  assert.deepEqual(navne(), ['Kost i dag', 'Kostønsker'])
  await act(async () => { svar({ data: [{ husstand_id: hus, athlete_id: mig, status: 'accepteret' }], error: null }); await tick() })
  for (let i = 0; i < 4; i++) await act(async () => { await tick() })
  assert.deepEqual(navne(), ['Fælles', 'Kost i dag', 'Kostønsker'])
})
