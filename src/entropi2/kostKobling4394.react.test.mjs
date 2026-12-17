// Ordre 4394 (Marc 17. dec.: "der skal ikke være så meget på atletens skærm det skal være noget jeg bag scenen kobler"):
// atletens Kost har ingen Fælles-sektion; husstandens liste ligger bag Indkøb; coachen kobler og fjerner koblingen under ⋯.
// Kun syntetiske id'er og navne.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, tick, hostFixture, propsOf } from './nutrition/diaryTemplate.fixture.mjs'
import HusstandIndkoeb from './kostplan/atlet/HusstandIndkoeb4394.mjs'
import { KostKoblingKontrol, koblingTekst } from './coach/KostKobling4394.mjs'
import AthleteOverview from './coach/AthleteOverview.mjs'
import { husstandOpslag } from './kostplan/praeferencer/praefKlient.mjs'

const A = '43940000-0000-4000-8000-00000000000a', B = '43940000-0000-4000-8000-00000000000b', C = '43940000-0000-4000-8000-00000000000c'
const HUS = '43940000-0000-4000-8000-000000000999'

test('4394: atletens Kost monterer ikke Fælles; Indkøb får husstandens samlede liste', () => {
  const kilde = readFileSync(new URL('./Entropi2Kost.mjs', import.meta.url), 'utf8')
  const ramme = kilde.slice(kilde.indexOf('function KostShoppingFrame'), kilde.indexOf('// 3677:'))
  assert.ok(ramme.length > 50, 'KostShoppingFrame findes')
  assert.doesNotMatch(ramme, /KostFaelles|FaellesOeverst/, 'ingen Fælles-sektion under Kost')
  assert.match(ramme, /samlet: true/)
  assert.doesNotMatch(kilde, /import KostFaelles/)
})

const medlemKlient = (rows, kald = []) => ({ from(navn) {
  kald.push(navn)
  let r = [...rows]
  const q = { select: () => q, eq(k, v) { r = r.filter(x => x[k] === v); return q },
    limit: () => Promise.resolve({ data: r, error: null }), then: (ok, fejl) => Promise.resolve({ data: r, error: null }).then(ok, fejl) }
  return q
}, rpc: () => Promise.resolve({ data: [], error: null }) })

async function monter(t, element) {
  const dom = hostFixture(), root = createRoot(dom.host)
  await act(async () => { root.render(element); await tick() })
  for (let i = 0; i < 4; i++) await act(async () => { await tick() })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  return dom.host
}

test('4394: husstandens liste vises kun for en koblet atlet, lukket og uden læsning før tryk', async t => {
  const kald = []
  const ukoblet = await monter(t, h(HusstandIndkoeb, { client: medlemKlient([], kald), athleteId: A, today: '2026-12-21' }))
  assert.equal(all(ukoblet, '[data-husstand-indkoeb]').length, 0)
})

test('4394: koblet atlet ser husstandens liste lukket bag Indkøb', async t => {
  const kald2 = []
  const koblet = await monter(t, h(HusstandIndkoeb, { client: medlemKlient([{ husstand_id: HUS, athlete_id: A, status: 'accepteret', navn: 'Prøve A' }], kald2), athleteId: A, today: '2026-12-21' }))
  const boks = all(koblet, '[data-husstand-indkoeb]')
  assert.equal(boks.length, 1)
  assert.equal(propsOf(boks[0]).open, undefined, 'lukket')
  assert.equal(boks[0].querySelector('summary').textContent, 'Samlet for husstanden')
  assert.deepEqual(kald2, ['kost_husstand_medlem_v1'], 'kun ét opslag, før listen åbnes')
})

const rpcKlient = () => {
  const kald = []
  return { kald, rpc: (navn, args) => { kald.push([navn, args]); return Promise.resolve({ data: true, error: null }) } }
}
const atleter = [{ id: A, name: 'Prøve A' }, { id: B, name: 'Prøve B' }, { id: C, name: 'Coach som atlet' }]

test('4394: coachen kobler kost med en anden af sine atleter (også sig selv) og fjerner koblingen', async t => {
  const client = rpcKlient()
  let efter = 0
  const kobling = { client, efter: () => { efter++ } }
  const host = await monter(t, h(KostKoblingKontrol, { athlete: atleter[0], athletes: atleter, husstand: null, kobling }))
  const vaelg = host.querySelector('select')
  assert.deepEqual(all(vaelg, 'option').map(o => o.value), ['', B, C], 'atleten selv kan ikke vælges, coachen som atlet kan')
  const knap = all(host, 'button').find(b => b.textContent === 'Kobl kost')
  assert.equal(propsOf(knap).disabled, true)
  await act(async () => { propsOf(vaelg).onChange({ target: { value: C } }); await tick() })
  await act(async () => { propsOf(all(host, 'button').find(b => b.textContent === 'Kobl kost')).onClick(); await tick(); await tick() })
  assert.deepEqual(client.kald, [['kost_husstand_v1_coach_kobl', { p_athlete: A, p_med: C }]])
  assert.equal(efter, 1)
})

test('4394: en koblet atlet har Fjern kobling og ingen vælger', async t => {
  const koblet = husstandOpslag([{ husstand_id: HUS, athlete_id: A, navn: 'Prøve A' }, { husstand_id: HUS, athlete_id: C, navn: 'Coach som atlet' }])
  const client2 = rpcKlient()
  const host2 = await monter(t, h(KostKoblingKontrol, { athlete: atleter[0], athletes: atleter, husstand: koblet.get(A), kobling: { client: client2 } }))
  assert.match(host2.textContent, /Kost koblet med Coach som atlet/)
  assert.equal(host2.querySelector('select'), null, 'en koblet atlet har ingen vælger')
  await act(async () => { propsOf(all(host2, 'button').find(b => b.textContent === 'Fjern kobling')).onClick(); await tick(); await tick() })
  assert.deepEqual(client2.kald, [['kost_husstand_v1_coach_fjern', { p_athlete: A }]])
})

test('4394: en fejl fra databasen står som besked, og koblingen læses ikke igen', async t => {
  let efter = 0
  const client = { rpc: () => Promise.resolve({ data: null, error: { message: 'Begge skal være dine atleter.' } }) }
  const host = await monter(t, h(KostKoblingKontrol, { athlete: atleter[0], athletes: atleter, kobling: { client, efter: () => { efter++ } } }))
  await act(async () => { propsOf(host.querySelector('select')).onChange({ target: { value: B } }); await tick() })
  await act(async () => { propsOf(all(host, 'button').find(b => b.textContent === 'Kobl kost')).onClick(); await tick(); await tick() })
  assert.equal(all(host, 'p').find(p => p.getAttribute('role') === 'alert').textContent, 'Begge skal være dine atleter.')
  assert.equal(efter, 0)
})

test('4394: atletkortets ⋯ har Kobl kost med for alle og ingen gentaget husstandslinje', () => {
  const context = { day: '2026-12-21', athletes: atleter.map(a => ({ ...a, status: 'active' })), plans: {}, calendarReady: false, logs: null, actions: [] }
  const husstande = husstandOpslag([{ husstand_id: HUS, athlete_id: A, navn: 'Prøve A', antal_medlemmer: 2 }, { husstand_id: HUS, athlete_id: C, navn: 'Coach som atlet', antal_medlemmer: 2 }])
  const html = renderToStaticMarkup(h(AthleteOverview, { context, openProfile: () => {}, husstande, kostKobling: { client: rpcKlient() } }))
  assert.equal((html.match(/data-kost-kobling="/g) || []).length, 3)
  assert.equal((html.match(/data-kost-koblet="/g) || []).length, 2)
  assert.match(html, /Kobl kost med/)
  assert.doesNotMatch(html, /data-u11-husstand/)
  const uden = renderToStaticMarkup(h(AthleteOverview, { context, openProfile: () => {}, husstande }))
  assert.doesNotMatch(uden, /data-kost-kobling/)
  assert.equal(koblingTekst(null), null)
})
