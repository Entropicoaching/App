// Ordre 4099: Kost, Fælles i React med to koblede prøvebrugere. Uden husstandens tabel vises intet.
// Kostugerne læses af den rigtige indkøbslæsning mod den syntetiske kostplan-fixture.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import KostFaelles from './KostFaelles.mjs'
import { shoppingFixture, snapshot, today, dates, athleteId, tableNames, uuid } from '../atlet/approvedShopping.fixture.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const partner = 'synthetic-shopping-partner'
const hus = '40990000-0000-4000-8000-000000000999'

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

function klient(base, { findes = true, medlemmer = [], invitationer = [], dagstal = [] } = {}) {
  const kald = []
  const tabel = kilde => ({ select() {
    let rows = [...kilde]
    const svar = () => (findes ? { data: rows, error: null } : { data: null, error: { code: '42P01', message: 'relation does not exist' } })
    const q = { eq(k, v) { rows = rows.filter(r => r[k] === v); return q }, limit: () => Promise.resolve(svar()),
      then: (res, rej) => Promise.resolve(svar()).then(res, rej) }
    return q
  } })
  return {
    kald,
    from(t) {
      if (t === 'kost_husstand_medlem_v1') return tabel(medlemmer)
      if (t === 'kost_husstand_invitation_v1') return tabel(invitationer)
      return base.from(t)
    },
    rpc(navn, args) {
      kald.push([navn, args])
      if (navn === 'kost_husstand_v1_dagstal') return Promise.resolve({ data: dagstal, error: null })
      if (navn === 'kost_husstand_v1_inviter') return Promise.resolve({ data: [{ invitation_id: 'syntetisk', kode: 'ABCD2345' }], error: null })
      return Promise.resolve({ data: true, error: null })
    },
  }
}

async function mount(t, client, extra = {}) {
  const dom = hostFixture(), root = createRoot(dom.host), warnings = []
  const original = console.error; console.error = (...a) => warnings.push(a.map(String).join(' '))
  const printet = []
  await act(async () => { root.render(h(StrictMode, null, h(KostFaelles, { enabled: true, athleteId, today, client, print: () => printet.push(1), ...extra }))); await tick() })
  for (let i = 0; i < 5; i++) await act(async () => { await tick() })
  t.after(async () => { try { await act(async () => { root.unmount(); await tick() }); assert.deepEqual(warnings, []) } finally { console.error = original; dom.restore() } })
  const klik = async tekst => {
    const n = button(dom.host, tekst); assert.ok(n, tekst)
    await act(async () => { await propsOf(n).onClick(); await tick() })
    for (let i = 0; i < 10; i++) await act(async () => { await tick() })
  }
  return { ...dom, klik, printet }
}
const sektion = (host, navn) => all(host, 'section').find(n => n.getAttribute('aria-label') === navn)

test('uden husstandens tabel (produktion før migrationen) vises Fælles ikke', async t => {
  const f = toUger(), c = klient(f.client, { findes: false })
  const r = await mount(t, c)
  assert.equal(sektion(r.host, 'Fælles'), undefined)
  assert.equal(r.host.textContent, '')
  assert.deepEqual(c.kald, [])
})

test('to koblede prøvebrugere: medlemmer med dagens tal, fælles liste lagt sammen og Print', async t => {
  const f = toUger()
  const c = klient(f.client, {
    medlemmer: [{ husstand_id: hus, athlete_id: athleteId, navn: 'Prøvebruger A', status: 'accepteret' },
      { husstand_id: hus, athlete_id: partner, navn: 'Prøvebruger B', status: 'accepteret' }],
    dagstal: [{ athlete_id: athleteId, kcal: 1800, protein: 120 }, { athlete_id: partner, kcal: 1400, protein: 95 }],
  })
  const r = await mount(t, c)
  assert.ok(sektion(r.host, 'Fælles'))
  assert.equal(c.kald.length, 0, 'intet læses før siden åbnes')
  await r.klik('Åbn Fælles')
  const medlemmer = all(r.host, 'ul').find(n => n.getAttribute('aria-label') === 'Medlemmer')
  assert.match(medlemmer.textContent, /Prøvebruger A \(dig\)\s+· i dag 1\.800 kcal, 120 g protein/)
  assert.match(medlemmer.textContent, /Prøvebruger B\s+· i dag 1\.400 kcal, 95 g protein/)
  assert.deepEqual(c.kald[0], ['kost_husstand_v1_dagstal', { p_dato: today }])
  await r.klik('Lav fælles indkøbsliste')
  const liste = sektion(r.host, 'Fælles indkøbsliste')
  assert.ok(liste, 'listen vises')
  const tekst = liste.textContent
  assert.match(tekst, /Prøvebruger A: /); assert.match(tekst, /Prøvebruger B: /)
  // Linser står én gang med begges navne; mængden er summen af de to uger.
  const linser = all(liste, 'li').filter(n => n.textContent.startsWith('Linser:'))
  assert.equal(linser.length, 1)
  assert.match(linser[0].textContent, /Prøvebruger A, Prøvebruger B/)
  const gram = Number(linser[0].textContent.match(/Linser: (\d+) g/)[1])
  assert.ok(gram > 0)
  await r.klik('Print')
  assert.deepEqual(r.printet, [1])
})

test('invitation med kode og accept af kode går gennem funktionerne', async t => {
  const f = toUger()
  const c = klient(f.client, { invitationer: [{ id: 'inv-1', husstand_id: 'andet', email: 'b@proeve.test', kode: 'WXYZ2345', status: 'aaben', fra_navn: 'Prøvebruger C', udloeber: '2999-01-01T00:00:00Z' }] })
  const r = await mount(t, c)
  await r.klik('Åbn Fælles')
  assert.match(r.host.textContent, /Ingen er koblet på endnu/)
  assert.match(r.host.textContent, /Prøvebruger C vil koble dig på sin kost\./)
  await r.klik('Invitér')
  assert.deepEqual(c.kald.find(k => k[0] === 'kost_husstand_v1_inviter'), ['kost_husstand_v1_inviter', { p_email: null }])
  assert.match(r.host.textContent, /Kode:\s+ABCD2345/)
  await r.klik('Acceptér')
  assert.deepEqual(c.kald.find(k => k[0] === 'kost_husstand_v1_accepter'), ['kost_husstand_v1_accepter', { p_kode: 'WXYZ2345' }])
})
