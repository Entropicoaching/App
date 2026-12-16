// Ordre 4170: vælges eller fjernes en fælles aftensret, læser "Indkøb fra kostplanen" på samme skærm igen af sig selv,
// uden "Hent indkøbsgrundlag igen". Findes husstandens tabel ikke (prod før migration 4150), er listen som før. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import ApprovedPlanShopping from '../atlet/ApprovedPlanShopping.mjs'
import { shoppingFixture, today, dates, athleteId } from '../atlet/approvedShopping.fixture.mjs'
import { all, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import { vaelgMaaltid } from './faellesKlient.mjs'

const section = host => all(host, 'section').find(n => n.getAttribute('aria-label') === 'Indkøb fra kostplanen')
const list = host => all(section(host), 'ul').find(n => n.getAttribute('aria-label') === 'Samlet bruttobehov')

// Husstandens måltidstabel og vaelg_maaltid oven på den syntetiske kostuge. tabel=false: tabellen findes ikke.
function husstandsKlient(f, { tabel = true } = {}) {
  const maaltider = [], kald = []
  const client = Object.assign(Object.create(f.client), {
    from: navn => navn === 'kost_husstand_maaltid_v1'
      ? { select: async () => (tabel ? { data: maaltider.map(m => ({ ...m })), error: null } : { data: null, error: { code: '42P01' } }) }
      : f.client.from(navn),
    rpc: async (navn, args) => {
      kald.push(navn)
      if (navn !== 'kost_husstand_v1_vaelg_maaltid') return { data: null, error: { message: 'ukendt' } }
      const i = maaltider.findIndex(m => m.dato === args.p_dato && m.slot === args.p_slot)
      if (i >= 0) maaltider.splice(i, 1)
      if (args.p_opskrift) maaltider.push({ dato: args.p_dato, slot: args.p_slot, opskrift_id: args.p_opskrift })
      return { data: null, error: null }
    },
  })
  return { client, kald }
}

async function monteret(t, opts) {
  const f = shoppingFixture(), dom = hostFixture(), root = createRoot(dom.host), warnings = []
  const { client, kald } = husstandsKlient(f, opts)
  const original = console.error; console.error = (...args) => warnings.push(args.map(String).join(' '))
  t.after(async () => {
    try { await act(async () => { root.unmount(); await tick() }); assert.deepEqual(warnings, []) } finally { console.error = original; dom.restore() }
  })
  await act(async () => { root.render(h(StrictMode, null, h(ApprovedPlanShopping, { enabled: true, athleteId, today, client, husstand: true }))); await tick() })
  const vaelg = async opskrift => act(async () => { await vaelgMaaltid(client, { dato: dates[1], opskrift }); await tick(); await tick() })
  return { dom, vaelg, kald }
}

test('fælles aftensret valgt og fjernet: den personlige liste følger med straks, uden ekstra tryk', async t => {
  const r = await monteret(t)
  assert.match(list(r.dom.host).textContent, /Linser: 528 g/)
  assert.equal(all(section(r.dom.host), 'p').some(p => p.getAttribute('data-faelles-aftensmad') !== null), false)
  await r.vaelg('hh-bolognese')
  assert.match(list(r.dom.host).textContent, /Linser: 500 g/)
  assert.match(section(r.dom.host).textContent, /dit eget aftensmåltid de dage er ikke med/)
  await r.vaelg(null)
  assert.match(list(r.dom.host).textContent, /Linser: 528 g/)
  assert.doesNotMatch(section(r.dom.host).textContent, /dit eget aftensmåltid de dage er ikke med/)
  assert.deepEqual(r.kald, ['kost_husstand_v1_vaelg_maaltid', 'kost_husstand_v1_vaelg_maaltid'])
})

test('uden husstandens tabel (prod før migration 4150) er listen som før, også efter et valg', async t => {
  const r = await monteret(t, { tabel: false })
  assert.match(list(r.dom.host).textContent, /Linser: 528 g/)
  await r.vaelg('hh-bolognese')
  assert.match(list(r.dom.host).textContent, /Linser: 528 g/)
  assert.doesNotMatch(section(r.dom.host).textContent, /dit eget aftensmåltid/)
})
