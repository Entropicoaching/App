// Ordre 4191: kostønskernes række, omregning til skillens præferencer og coachens husstandsopslag. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { tilRaekke, praefTilSkill, praefTekst, husstandOpslag, husstandTekst, gemPraef, laesPraef } from './praefKlient.mjs'

const ID = '41910000-0000-4000-8000-00000000a001'

test('tilRaekke: allergier skal være svaret, ord normaliseres, tal tjekkes', () => {
  assert.throws(() => tilRaekke(ID, { kanLide: 'kylling' }), /Svar på allergier/)
  const r = tilRaekke(ID, { kanLide: 'Kylling, asiatisk,, kylling', kanIkkeLide: 'Svampe', allergier: ['fisk', 'ukendt'], allergiOrd: 'Kiwi', budgetUge: '900', tidPrDag: 45, maaltider: '4' })
  assert.deepEqual(r, { athlete_id: ID, kan_lide: ['kylling', 'asiatisk'], ikke_lide: ['svampe'], allergier: ['fisk'], allergi_ord: ['kiwi'], budget_uge: 900, tid_pr_dag: 45, maaltider: 4 })
  const ingen = tilRaekke(ID, { ingenAllergi: true })
  assert.deepEqual([ingen.allergier, ingen.allergi_ord, ingen.budget_uge, ingen.maaltider], [[], [], null, null])
  assert.throws(() => tilRaekke(ID, { ingenAllergi: true, budgetUge: 50 }), /Budget pr. uge skal være fra 100 til 10000/)
  assert.throws(() => tilRaekke(ID, { ingenAllergi: true, tidPrDag: 400 }), /Tid pr. dag/)
})

test('praefTilSkill: standarder med noter, budget delt på personer', () => {
  const fuld = praefTilSkill({ kan_lide: ['kylling'], ikke_lide: [], allergier: ['fisk'], allergi_ord: ['kiwi'], budget_uge: 900, tid_pr_dag: 30, maaltider: 4 })
  assert.deepEqual(fuld, { praef: { kanLide: ['kylling'], kanIkkeLide: [], allergier: ['fisk'], allergiOrd: ['kiwi'], budgetUge: 900, tidPrDag: 30, maaltider: 4 }, noter: [] })
  const tom = praefTilSkill({ allergier: [] }, { personer: 3 })
  assert.deepEqual(tom.praef, { kanLide: [], kanIkkeLide: [], allergier: [], allergiOrd: [], budgetUge: 10000, tidPrDag: 45, maaltider: 5 })
  assert.equal(tom.noter.length, 3)
  assert.equal(praefTilSkill({ allergier: [], budget_uge: 1800 }, { personer: 3 }).praef.budgetUge, 600)
  assert.equal(praefTilSkill({ allergier: [], budget_uge: 200 }, { personer: 4 }).praef.budgetUge, 100)
  assert.throws(() => praefTilSkill(null), /ikke svaret/)
  assert.match(praefTekst({ kan_lide: ['kylling'], allergier: ['noedder'], allergi_ord: ['kiwi'], budget_uge: 900 }), /kan lide: kylling · kan ikke lide: intet · allergier: nødder, kiwi · budget: 900 kr\/uge · tid: ikke svaret · måltider: ikke svaret/)
})

test('husstandOpslag og tekst til coachens forside', () => {
  const rows = [
    { husstand_id: 'h1', athlete_id: 'a', navn: 'Voksen A', antal_medlemmer: 2, antal_boern: 2, budget_kr: 1500 },
    { husstand_id: 'h1', athlete_id: 'b', navn: 'Voksen B', antal_medlemmer: 2, antal_boern: 2, budget_kr: 1500 },
    { husstand_id: 'h2', athlete_id: 'c', navn: 'Voksen C', antal_medlemmer: 2, antal_boern: 0, budget_kr: null },
  ]
  const m = husstandOpslag(rows)
  assert.equal(husstandTekst(m.get('a')), 'Husstand med Voksen B · 2 børn · budget 1500 kr/uge')
  assert.equal(husstandTekst(m.get('c')), 'Husstand med 1 uden for din klientliste')
  assert.equal(husstandTekst(null), null)
  assert.equal(husstandOpslag([]).size, 0)
})

// Klient i hukommelsen: update uden række giver tom liste, så der indsættes; næste gang opdateres.
function klient(findes = true) {
  const rows = []
  const svar = data => ({ then: (res, rej) => Promise.resolve({ data, error: null }).then(res, rej) })
  const fejl = () => ({ then: (res, rej) => Promise.resolve({ data: null, error: { code: '42P01', message: 'relation does not exist' } }).then(res, rej) })
  return { rows, from(table) {
    assert.equal(table, 'kost_praeferencer_v1')
    if (!findes) return { select: () => ({ eq: () => ({ limit: () => fejl() }) }) }
    return {
      select: () => ({ eq: (k, v) => ({ limit: () => svar(rows.filter(r => r[k] === v)) }) }),
      update: felter => ({ eq: (k, v) => ({ select: () => { const hit = rows.filter(r => r[k] === v); hit.forEach(r => Object.assign(r, felter)); return svar(hit) } }) }),
      insert: r => ({ select: () => { rows.push({ ...r, opdateret: '2026-12-14T10:00:00Z' }); return svar([rows.at(-1)]) } }),
    }
  } }
}

test('gemPraef indsætter første gang og opdaterer derefter; laesPraef skelner tom, svaret og manglende tabel', async () => {
  const c = klient()
  assert.deepEqual(await laesPraef(c, ID), { findes: 'ja', praef: null })
  const a = await gemPraef(c, ID, { ingenAllergi: true, kanLide: 'kylling', maaltider: 5 })
  assert.equal(a.maaltider, 5); assert.equal(c.rows.length, 1)
  const b = await gemPraef(c, ID, { allergier: ['maelk'], kanLide: 'okse', maaltider: 4, budgetUge: 700 })
  assert.equal(c.rows.length, 1); assert.deepEqual([b.allergier, b.kan_lide, b.maaltider, b.budget_uge], [['maelk'], ['okse'], 4, 700])
  assert.equal((await laesPraef(c, ID)).praef.budget_uge, 700)
  assert.deepEqual(await laesPraef(klient(false), ID), { findes: 'nej', praef: null })
})
