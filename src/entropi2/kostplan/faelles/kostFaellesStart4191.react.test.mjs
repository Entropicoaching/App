// Ordre 4191: en ny familie i Kost, Fælles: trinlisten "Sådan kommer I i gang" følger med, Opdatér læser medlemmerne
// igen uden at lukke, og allergier fra kostønskerne kopieres til min række første gang. Rigtig React uden browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import KostFaelles, { startTrin } from './KostFaelles.mjs'
import { shoppingFixture, today, athleteId } from '../atlet/approvedShopping.fixture.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const partner = 'synthetic-shopping-partner'
const hus = '41910000-0000-4000-8000-000000000999'

test('startTrin: ✓ pr. trin, næste trin peges ud, færdig når alt er gjort', () => {
  const tom = startTrin({})
  assert.equal(tom.naeste, 0); assert.equal(tom.faerdig, false); assert.equal(tom.trin.length, 6)
  const kode = startTrin({ egne: [{ kode: 'X' }] })
  assert.deepEqual(kode.trin.map(t => t.gjort), [true, false, false, false, false, false]); assert.equal(kode.naeste, 1)
  const halv = startTrin({ andre: [{}], profiler: [{}], mig: { allergier: ['fisk'] } })
  assert.deepEqual(halv.trin.map(t => t.gjort), [true, true, true, true, false, false]); assert.equal(halv.naeste, 4)
  const alt = startTrin({ andre: [{}], profiler: [{}], mig: { praefSvaret: true }, maaltider: [{}], harUge: true })
  assert.equal(alt.faerdig, true); assert.equal(alt.naeste, -1)
})

function klient(base, { medlemmer, praef = [] }) {
  const kald = []
  const tabel = kilde => ({ select() {
    let rows = [...kilde()]
    const svar = () => ({ data: rows, error: null })
    const q = { eq(k, v) { rows = rows.filter(r => r[k] === v); return q }, limit: () => Promise.resolve(svar()), then: (res, rej) => Promise.resolve(svar()).then(res, rej) }
    return q
  } })
  return {
    kald,
    from(t) {
      if (t === 'kost_husstand_medlem_v1') return tabel(() => medlemmer)
      if (t === 'kost_husstand_invitation_v1') return tabel(() => [])
      if (t === 'kost_husstand_profil_v1' || t === 'kost_husstand_maaltid_v1' || t === 'kost_husstand_kryds_v1') return tabel(() => [])
      if (t === 'kost_husstand_v1') return tabel(() => [{ id: hus, budget_kr: null }])
      if (t === 'kost_praeferencer_v1') return tabel(() => praef)
      return base.from(t)
    },
    rpc(navn, args) {
      kald.push([navn, args])
      if (navn === 'kost_husstand_v1_dagstal') return Promise.resolve({ data: [], error: null })
      if (navn === 'kost_husstand_v1_saet_medlem') {
        const m = medlemmer.find(x => x.athlete_id === athleteId)
        Object.assign(m, { kcal_maal: args.p_kcal ?? 2400, protein_maal: args.p_protein ?? 150, allergier: args.p_allergier ?? m.allergier, ikke_lide: args.p_ikke_lide ?? m.ikke_lide })
      }
      return Promise.resolve({ data: true, error: null })
    },
  }
}

async function mount(t, client) {
  const dom = hostFixture(), root = createRoot(dom.host), warnings = []
  const original = console.error; console.error = (...a) => warnings.push(a.map(String).join(' '))
  await act(async () => { root.render(h(StrictMode, null, h(KostFaelles, { enabled: true, athleteId, today, client, krydsInterval: 0 }))); await tick() })
  for (let i = 0; i < 5; i++) await act(async () => { await tick() })
  t.after(async () => { try { await act(async () => { root.unmount(); await tick() }); assert.deepEqual(warnings, []) } finally { console.error = original; dom.restore() } })
  const klik = async tekst => {
    const n = button(dom.host, tekst); assert.ok(n, tekst)
    await act(async () => { await propsOf(n).onClick(); await tick() })
    for (let i = 0; i < 10; i++) await act(async () => { await tick() })
  }
  return { ...dom, klik }
}

test('alene i husstanden: trinlisten peger på invitationen; Opdatér viser partneren uden at lukke; kostønskernes allergier kopieres', async t => {
  const f = shoppingFixture()
  const medlemmer = [{ husstand_id: hus, athlete_id: athleteId, navn: 'Forælder A', status: 'accepteret', kcal_maal: null, protein_maal: null, allergier: [], ikke_lide: [] }]
  const c = klient(f.client, { medlemmer, praef: [{ athlete_id: athleteId, kan_lide: ['kylling'], ikke_lide: ['svampe'], allergier: ['fisk'], allergi_ord: [], budget_uge: 900, tid_pr_dag: 45, maaltider: 5 }] })
  const r = await mount(t, c)
  await r.klik('Åbn Fælles')
  const guide = all(r.host, 'div').find(n => n.getAttribute('aria-label') === 'Sådan kommer I i gang')
  assert.ok(guide, 'trinlisten vises')
  assert.equal(guide.getAttribute('data-start-trin'), '1')
  assert.match(guide.textContent, /Invitér din partner/)
  assert.match(r.host.textContent, /Ingen er koblet på endnu/)
  // Allergier og "kan ikke lide" fra kostønskerne står nu på min række, og i medlemslisten.
  const saet = c.kald.find(k => k[0] === 'kost_husstand_v1_saet_medlem')
  assert.deepEqual(saet[1].p_allergier, ['fisk']); assert.deepEqual(saet[1].p_ikke_lide, ['svampe'])
  assert.match(all(r.host, 'ul').find(n => n.getAttribute('aria-label') === 'Medlemmer').textContent, /allergi: fisk/)
  // Partneren bruger koden i mellemtiden; Opdatér læser igen uden Luk og Åbn.
  medlemmer.push({ husstand_id: hus, athlete_id: partner, navn: 'Forælder B', status: 'accepteret', kcal_maal: 1900, protein_maal: 115, allergier: [], ikke_lide: [] })
  await r.klik('Opdatér')
  const liste = all(r.host, 'ul').find(n => n.getAttribute('aria-label') === 'Medlemmer')
  assert.match(liste.textContent, /Forælder B/)
  assert.doesNotMatch(r.host.textContent, /Ingen er koblet på endnu/)
  const guide2 = all(r.host, 'div').find(n => n.getAttribute('aria-label') === 'Sådan kommer I i gang')
  assert.equal(guide2.getAttribute('data-start-trin'), '3', 'næste trin er børnene')
})
