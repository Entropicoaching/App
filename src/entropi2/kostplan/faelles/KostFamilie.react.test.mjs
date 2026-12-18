// Ordre 4150: Kost, Fælles for en familie i React: to voksne og et barn. Mit mål, børn, fælles aftensmad med gram pr. person,
// kryds og budget på listen. Kun syntetiske navne. Uden 4150's tabeller vises kun 4099's dele.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import KostFaelles from './KostFaelles.mjs'
import { shoppingFixture, snapshot, today, dates, athleteId, tableNames, uuid } from '../atlet/approvedShopping.fixture.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import { listeUge } from './faellesMaaltid.mjs'

const partner = 'synthetic-shopping-partner'
const hus = '41500000-0000-4000-8000-000000000999'
const uge = listeUge(today)

function toUger() {
  const f = shoppingFixture()
  const parent = f.plan(71000, today, 'godkendt', partner)
  for (let i = 0; i < 3; i++) {
    f.data[tableNames[1]].push({ id: uuid(71010 + i), plan_id: parent.id, version_no: i + 1,
      effective_from: dates[i], portion_guidance: null, ...structuredClone(snapshot(2)) })
    f.approve(71010 + i, parent.id, today + 'T10:00:00Z', partner)
  }
  return f
}

// Mock af husstandens tabeller og funktioner: funktionerne retter i de samme rækker, som læses.
function klient(base, { familie = true, medlemmer, profiler = [], maaltider = [], kryds = [], budget = null, dagstal = [] }) {
  const kald = []
  const t = { medlemmer, profiler, maaltider, kryds, hus: [{ id: hus, budget_kr: budget }], invitationer: [] }
  const tabel = (kilde, findes = true) => ({ select() {
    let rows = [...kilde]
    const svar = () => (findes ? { data: rows, error: null } : { data: null, error: { code: '42P01', message: 'relation does not exist' } })
    const q = { eq(k, v) { rows = rows.filter(r => r[k] === v); return q }, limit: () => Promise.resolve(svar()),
      then: (res, rej) => Promise.resolve(svar()).then(res, rej) }
    return q
  } })
  return {
    kald, t,
    from(navn) {
      if (navn === 'kost_husstand_medlem_v1') return tabel(t.medlemmer)
      if (navn === 'kost_husstand_invitation_v1') return tabel(t.invitationer)
      if (navn === 'kost_husstand_profil_v1') return tabel(t.profiler, familie)
      if (navn === 'kost_husstand_maaltid_v1') return tabel(t.maaltider, familie)
      if (navn === 'kost_husstand_kryds_v1') return tabel(t.kryds, familie)
      if (navn === 'kost_husstand_v1') return tabel(t.hus, familie)
      return base.from(navn)
    },
    rpc(navn, args) {
      kald.push([navn, args])
      const ok = data => Promise.resolve({ data, error: null })
      if (navn === 'kost_husstand_v1_dagstal') return ok(dagstal)
      if (navn === 'kost_husstand_v1_saet_medlem') {
        const mig = t.medlemmer.find(m => m.athlete_id === athleteId)
        Object.assign(mig, { kcal_maal: args.p_kcal ?? 2600, protein_maal: args.p_protein ?? 160, allergier: args.p_allergier ?? mig.allergier, ikke_lide: args.p_ikke_lide ?? mig.ikke_lide })
        return ok(true)
      }
      if (navn === 'kost_husstand_v1_profil_gem') {
        const id = args.p_id ?? 'barn-' + (t.profiler.length + 1)
        const row = { id, navn: args.p_navn, alder: args.p_alder, andel: args.p_andel, kcal_maal: args.p_kcal, protein_maal: args.p_protein, allergier: args.p_allergier, ikke_lide: args.p_ikke_lide }
        const n = t.profiler.findIndex(p => p.id === id)
        if (n >= 0) t.profiler[n] = row; else t.profiler.push(row)
        return ok(id)
      }
      if (navn === 'kost_husstand_v1_profil_slet') { const n = t.profiler.findIndex(p => p.id === args.p_id); if (n >= 0) t.profiler.splice(n, 1); return ok(n >= 0) }
      if (navn === 'kost_husstand_v1_vaelg_maaltid') {
        const n = t.maaltider.findIndex(m => m.dato === args.p_dato && m.slot === args.p_slot)
        if (n >= 0) t.maaltider.splice(n, 1)
        if (args.p_opskrift) t.maaltider.push({ id: 'm-' + args.p_dato, dato: args.p_dato, slot: args.p_slot, opskrift_id: args.p_opskrift, valgt_af: athleteId })
        return ok(args.p_opskrift ? 'm-' + args.p_dato : null)
      }
      if (navn === 'kost_husstand_v1_kryds') {
        const n = t.kryds.findIndex(k => k.uge === args.p_uge && k.noegle === args.p_noegle)
        const row = { uge: args.p_uge, noegle: args.p_noegle, kryds: args.p_kryds, pris_kr: args.p_pris }
        if (n >= 0) t.kryds[n] = row; else t.kryds.push(row)
        return ok(true)
      }
      if (navn === 'kost_husstand_v1_saet_budget') { t.hus[0].budget_kr = args.p_kr; return ok(true) }
      return ok(true)
    },
  }
}

const medlemmerFixture = () => [
  { husstand_id: hus, athlete_id: athleteId, navn: 'Prøvebruger A', status: 'accepteret', kcal_maal: null, protein_maal: null, allergier: [], ikke_lide: [] },
  { husstand_id: hus, athlete_id: partner, navn: 'Prøvebruger B', status: 'accepteret', kcal_maal: 2000, protein_maal: 120, allergier: ['fisk'], ikke_lide: [] }]

async function mount(t, client, extra = {}) {
  const dom = hostFixture(), root = createRoot(dom.host), warnings = []
  const original = console.error; console.error = (...a) => warnings.push(a.map(String).join(' '))
  await act(async () => { root.render(h(StrictMode, null, h(KostFaelles, { enabled: true, athleteId, today, client, krydsInterval: 0, print: () => {}, ...extra }))); await tick() })
  for (let i = 0; i < 8; i++) await act(async () => { await tick() })
  t.after(async () => { try { await act(async () => { root.unmount(); await tick() }); assert.deepEqual(warnings, []) } finally { console.error = original; dom.restore() } })
  const vent = async () => { for (let i = 0; i < 12; i++) await act(async () => { await tick() }) }
  const klik = async tekst => {
    const n = tekst instanceof RegExp ? knap(dom.host, tekst) : button(dom.host, tekst); assert.ok(n, `knap: ${tekst}`)
    await act(async () => { await propsOf(n).onClick(); await tick() })
    await vent()
  }
  return { ...dom, klik, vent }
}
const sektion = (host, navn) => all(host, 'section').find(n => n.getAttribute('aria-label') === navn)
const med = (host, tag, navn) => all(host, tag).find(n => n.getAttribute('aria-label') === navn)
const input = (host, label) => all(host, 'input').find(n => (label instanceof RegExp ? label.test(n.getAttribute('aria-label') ?? '') : n.getAttribute('aria-label') === label))
const knap = (host, re) => all(host, 'button').find(n => re.test(n.textContent))
const saet = async (node, value) => { await act(async () => { await propsOf(node).onChange({ target: { value, checked: value === true } }); await tick() }) }

test('4150: uden familiens tabeller vises kun 4099\'s Fælles, og intet nyt kaldes', async t => {
  const f = toUger(), c = klient(f.client, { familie: false, medlemmer: medlemmerFixture() })
  const r = await mount(t, c)
  await r.klik('Åbn Fælles')
  assert.ok(med(r.host, 'ul', 'Medlemmer'))
  assert.equal(med(r.host, 'div', 'Husstanden'), undefined)
  assert.ok(!c.kald.some(k => k[0] === 'kost_husstand_v1_saet_medlem'), 'målet kopieres ikke uden 4150')
  assert.doesNotMatch(r.host.textContent, /Fælles aftensmad/)
})

test('4150: to voksne og et barn: mit mål kopieres, barn tilføjes, fælles aftensmad med gram pr. person, kryds og budget', async t => {
  const f = toUger()
  const c = klient(f.client, { medlemmer: medlemmerFixture(), dagstal: [{ athlete_id: athleteId, kcal: 1800, protein: 120 }] })
  const r = await mount(t, c)
  await r.klik('Åbn Fælles')
  // Første åbning kopierer coachens mål til min række (serverside), og medlemmerne viser målet.
  assert.deepEqual(c.kald.find(k => k[0] === 'kost_husstand_v1_saet_medlem'), ['kost_husstand_v1_saet_medlem', { p_kcal: null, p_protein: null, p_allergier: null, p_ikke_lide: null }])
  const medlemmer = med(r.host, 'ul', 'Medlemmer')
  assert.match(medlemmer.textContent, /Prøvebruger A \(dig\).*mål 2\.600 kcal, 160 g protein/)
  assert.match(medlemmer.textContent, /Prøvebruger B.*mål 2\.000 kcal, 120 g protein.*allergi: fisk/)
  assert.ok(med(r.host, 'div', 'Husstanden'))
  // Barn: navn, alder, en halv voksenportion, nøddeallergi.
  await r.klik('Tilføj barn')
  const nyt = med(r.host, 'div', 'Nyt barn')
  assert.ok(nyt)
  await saet(input(nyt, 'Barnets navn eller kælenavn'), 'Lille')
  await saet(input(nyt, 'Barnets alder'), '6')
  await saet(input(nyt, 'Barnets allergi: nødder'), true)
  await r.klik('Gem barn')
  const gem = c.kald.find(k => k[0] === 'kost_husstand_v1_profil_gem')
  assert.deepEqual(gem[1], { p_id: null, p_navn: 'Lille', p_alder: 6, p_andel: 0.5, p_kcal: null, p_protein: null, p_allergier: ['noedder'], p_ikke_lide: [] })
  assert.match(med(r.host, 'ul', 'Børn').textContent, /Lille\s+· 6 år · 0,5 voksenportion\s+· allergi: nødder/)
  // Fælles aftensmad: retter med fisk (B) og nødder (barnet) er fravalgt med grund; vælg bolognese i dag.
  const aften = med(r.host, 'div', 'Fælles aftensmad')
  assert.ok(aften)
  await r.klik(/^Vis \d+ fravalgte retter$/)
  const fravalgte = med(r.host, 'ul', 'Fravalgte retter').textContent
  assert.match(fravalgte, /Ovnbagt laks.*Prøvebruger B: allergi \(laks\)/)
  await r.klik('Vælg Pasta bolognese med gulerod')
  assert.deepEqual(c.kald.find(k => k[0] === 'kost_husstand_v1_vaelg_maaltid')[1], { p_dato: today, p_opskrift: 'hh-bolognese', p_slot: 'aftensmad' })
  const valgt = med(r.host, 'div', 'Valgt ret')
  assert.match(valgt.textContent, /Aftensmad i dag .*: Pasta bolognese med gulerod/)
  const tabel = med(r.host, 'table', 'Gram pr. person')
  // 4268: én række pr. person under hver vare (navn, gram) og I alt sidst.
  const koed = all(tabel, 'tbody').find(n => (n.getAttribute('aria-label') ?? '').startsWith('Hakket oksekød'))
  assert.deepEqual(all(koed, 'tr').slice(1).map(tr => all(tr, 'td')[0].textContent), ['Prøvebruger A', 'Prøvebruger B', 'Lille', 'I alt'])
  const gram = all(koed, 'tr').slice(1).map(tr => Number(all(tr, 'td')[1].textContent.replace(/\D/g, '')))
  assert.ok(gram[0] > gram[1] && gram[1] > 0 && gram[2] > 0, 'den med det største mål får mest kød')
  assert.equal(gram[3], gram[0] + gram[1] + gram[2])
  assert.ok(med(r.host, 'ol', 'Sådan gør I'))
  // Dagknappen viser et flueben for i dag.
  assert.ok(all(med(r.host, 'div', 'Dag'), 'button').some(b => /^i dag .*✓$/.test(b.textContent)))
  // Liste: fælles aftensmad er med som egen post; kryds og pris går gennem funktionen; budget vises.
  await r.klik('Lav fælles indkøbsliste')
  const liste = sektion(r.host, 'Fælles indkøbsliste')
  assert.match(med(liste, 'ul', 'Hvem og hvilke dage').textContent, /Fælles aftensmad: /)
  assert.match(liste.textContent, /Fælles aftensmad i dag .*\(Pasta bolognese med gulerod\) er lagt til/)
  assert.match(med(liste, 'div', 'Budget').textContent, /Brugt 0 kr\. Intet budget sat\./)
  const koedBoks = input(liste, 'Købt: 1 pk Hakket oksekød 4 til 7 % (8 %) 500 g')
  assert.ok(koedBoks, 'linjen har en afkrydsning')
  await saet(input(liste, 'Pris for 1 pk Hakket oksekød 4 til 7 % (8 %) 500 g'), '45')
  await saet(koedBoks, true)
  await r.vent()
  const kryds = c.kald.filter(k => k[0] === 'kost_husstand_v1_kryds').at(-1)
  assert.deepEqual(kryds[1], { p_uge: uge, p_noegle: 'pk:Hakket oksekød 8%', p_kryds: true, p_pris: 45 })
  assert.equal(Boolean(input(liste, 'Købt: 1 pk Hakket oksekød 4 til 7 % (8 %) 500 g').checked), true)
  await saet(input(liste, 'Ugebudget i kr'), '800')
  await r.klik('Gem budget')
  assert.deepEqual(c.kald.find(k => k[0] === 'kost_husstand_v1_saet_budget')[1], { p_kr: 800 })
  assert.match(med(liste, 'div', 'Budget').textContent, /Brugt 45 kr af 800 kr\./)
  assert.match(med(liste, 'div', 'Budget').textContent, /1 af \d+ linjer købt/)
})

test('4150: den anden i husstanden ser krydset ved næste læsning (Opdatér), og allergi kan ikke vælges alligevel', async t => {
  const f = toUger()
  const c = klient(f.client, { medlemmer: medlemmerFixture(), maaltider: [{ id: 'm1', dato: today, slot: 'aftensmad', opskrift_id: 'hh-hakkeboef', valgt_af: partner }], budget: 500 })
  const r = await mount(t, c)
  await r.klik('Åbn Fælles')
  assert.match(med(r.host, 'div', 'Valgt ret').textContent, /Hakkebøf med kartofler/)
  await r.klik('Lav fælles indkøbsliste')
  const liste = sektion(r.host, 'Fælles indkøbsliste')
  const noegle = 'pk:Kartofler kogte'
  assert.equal(Boolean(input(liste, /^Købt: .*Kartofler 2 kg$/).checked), false)
  // Den anden krydser af i databasen; Opdatér læser det ind.
  c.t.kryds.push({ uge, noegle, kryds: true, pris_kr: '15.00' })
  await r.klik('Opdatér')
  assert.equal(Boolean(input(liste, /^Købt: .*Kartofler 2 kg$/).checked), true)
  assert.match(med(liste, 'div', 'Budget').textContent, /Brugt 15 kr af 500 kr\./)
  // 4419 (Marc 18. dec.): at bytte retten foreslår kun retter fra ugens indkøb; her kan ingen anden ret laves af det.
  await r.klik('Vælg en anden ret')
  assert.match(r.host.textContent, /Ingen anden ret kan laves af ugens indkøb/)
  // Fravalgte retter på en dag uden ret: kun "kan ikke lide" kan vælges alligevel, allergi kan ikke.
  await r.klik(/^i morgen \d+\.\d+\.$/)
  await r.klik(/^Vis \d+ fravalgte retter$/)
  const fravalgte = med(r.host, 'ul', 'Fravalgte retter')
  const laks = all(fravalgte, 'li').find(n => /Ovnbagt laks/.test(n.textContent))
  assert.ok(laks && !all(laks, 'button').length, 'allergi: ingen "alligevel"-knap')
})

test('4232: ingen dobbelt punktum efter datoen i Fælles aftensmad (retter passer, ret valgt)', async t => {
  const f = toUger()
  const c = klient(f.client, { medlemmer: medlemmerFixture() })
  const r = await mount(t, c)
  await r.klik('Åbn Fælles')
  assert.match(med(r.host, 'div', 'Vælg ret').textContent, /\d+ retter passer alle i husstanden i dag \d+\.\d+\./)
  assert.doesNotMatch(r.host.textContent, /\d\.\./)
  await r.klik('Vælg Pasta bolognese med gulerod')
  assert.match(r.host.textContent, /Pasta bolognese med gulerod er valgt i dag \d+\.\d+\./)
  assert.doesNotMatch(r.host.textContent, /\d\.\./)
})

test('4266: krydser den anden af, mens Fælles er åben, ses krydset, når listen laves, uden Opdatér', async t => {
  const f = toUger()
  const c = klient(f.client, { medlemmer: medlemmerFixture(), maaltider: [{ id: 'm1', dato: today, slot: 'aftensmad', opskrift_id: 'hh-hakkeboef', valgt_af: partner }] })
  const r = await mount(t, c)
  await r.klik('Åbn Fælles')
  // Den anden i husstanden krydser af, efter Fælles er åbnet her, men før listen laves.
  c.t.kryds.push({ uge, noegle: 'pk:Kartofler kogte', kryds: true, pris_kr: null })
  await r.klik('Lav fælles indkøbsliste')
  const liste = sektion(r.host, 'Fælles indkøbsliste')
  assert.equal(Boolean(input(liste, /^Købt: .*Kartofler 2 kg$/).checked), true)
})

// 4268: Gram pr. person skal stå helt i 390 px uden at rulle til siden. Én række pr. person under hver vare
// (navn og gram) og en I alt-række, så tabellen har to kolonner, uanset om husstanden er to eller tre voksne.
const tredje = { husstand_id: hus, athlete_id: 'synthetic-shopping-third', navn: 'Prøvebruger C', status: 'accepteret', kcal_maal: 2300, protein_maal: 140, allergier: [], ikke_lide: [] }
for (const [antal, medlemmer] of [[2, () => medlemmerFixture()], [3, () => [...medlemmerFixture(), tredje]]]) {
  test(`4268: Gram pr. person med ${antal} voksne har én række pr. person og ingen vandret rulning`, async t => {
    const f = toUger()
    const c = klient(f.client, { medlemmer: medlemmer(), maaltider: [{ id: 'm1', dato: today, slot: 'aftensmad', opskrift_id: 'hh-bolognese', valgt_af: partner }] })
    const r = await mount(t, c)
    await r.klik('Åbn Fælles')
    const tabel = med(r.host, 'table', 'Gram pr. person')
    assert.ok(tabel)
    // Ingen kasse, der ruller til siden, og ingen række med mere end to celler.
    for (let n = tabel.parentElement; n && n !== r.host; n = n.parentElement) assert.notEqual(n.style?.overflowX, 'auto', 'tabellen ruller i sin egen kasse')
    assert.equal(tabel.style.whiteSpace === 'nowrap', false, 'hele tabellen må ikke stå på én linje')
    for (const tr of all(tabel, 'tr')) assert.ok(all(tr, 'th, td').length <= 2, `rækken har for mange kolonner: ${tr.textContent}`)
    const navne = medlemmer().map(m => m.navn)
    const koed = all(tabel, 'tbody').find(g => (g.getAttribute('aria-label') ?? '').startsWith('Hakket oksekød'))
    assert.ok(koed, 'kødet har sin egen gruppe')
    const raekker = all(koed, 'tr').map(tr => all(tr, 'th, td').map(n => n.textContent.trim()))
    const gram = s => Number(String(s).replace(/\D/g, ''))
    const pr = navne.map(navn => raekker.find(x => x[0] === navn))
    assert.ok(pr.every(Boolean), 'hver voksen har sin række: ' + JSON.stringify(raekker))
    const iAlt = raekker.find(x => x[0] === 'I alt')
    assert.ok(iAlt, 'I alt står under varen')
    assert.equal(gram(iAlt[1]), pr.reduce((s, x) => s + gram(x[1]), 0))
    const kcal = all(tabel, 'tbody').find(g => g.getAttribute('aria-label') === 'Kcal og protein')
    assert.equal(all(kcal, 'tr').filter(tr => navne.includes(all(tr, 'th, td')[0]?.textContent.trim())).length, navne.length)
  })
}

// 4268: vælger den anden fælles aftensmad, mens Fælles står åben, ses valget ved næste løbende læsning,
// som krydsene (4266), uden at lukke og åbne Fælles og uden at lave listen.
test('4268: den andens valg af fælles aftensmad ses, mens Fælles står åben', async t => {
  const f = toUger()
  const c = klient(f.client, { medlemmer: medlemmerFixture() })
  const r = await mount(t, c, { krydsInterval: 5 })
  await r.klik('Åbn Fælles')
  assert.equal(med(r.host, 'div', 'Valgt ret'), undefined)
  assert.ok(med(r.host, 'div', 'Vælg ret'))
  c.t.maaltider.push({ id: 'm-b', dato: today, slot: 'aftensmad', opskrift_id: 'hh-bolognese', valgt_af: partner })
  await act(async () => { await new Promise(res => setTimeout(res, 60)); await tick() })
  await r.vent()
  assert.match(med(r.host, 'div', 'Valgt ret')?.textContent ?? '', /Pasta bolognese med gulerod/)
})

// 4329: en tredje voksen bruger koden, mens Fælles står åben hos en anden. Ved næste løbende læsning står den nye med
// i medlemmerne og med sin egen portion i gram pr. person (før: først efter Opdatér eller Luk og Åbn).
test('4329: et nyt medlem ses med egen portion i den fælles aftensmad, mens Fælles står åben', async t => {
  const f = toUger()
  const c = klient(f.client, { medlemmer: medlemmerFixture(), maaltider: [{ id: 'm-a', dato: today, slot: 'aftensmad', opskrift_id: 'hh-bolognese', valgt_af: athleteId }] })
  const r = await mount(t, c, { krydsInterval: 5 })
  await r.klik('Åbn Fælles')
  assert.doesNotMatch(med(r.host, 'div', 'Valgt ret')?.textContent ?? '', /Prøvebruger C/)
  c.t.medlemmer.push({ husstand_id: hus, athlete_id: 'synthetic-shopping-tredje', navn: 'Prøvebruger C', status: 'accepteret', kcal_maal: 2300, protein_maal: 130, allergier: [], ikke_lide: [] })
  await act(async () => { await new Promise(res => setTimeout(res, 60)); await tick() })
  await r.vent()
  assert.match(med(r.host, 'ul', 'Medlemmer')?.textContent ?? '', /Prøvebruger C/)
  assert.match(med(r.host, 'div', 'Valgt ret')?.textContent ?? '', /Prøvebruger C/)
})
