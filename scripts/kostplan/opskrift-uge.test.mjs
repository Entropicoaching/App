// Ordre 3940: prøver for kostugen af opskrifter. Kører både i app-repoet (node --test) og i
// skillens scripts-mappe (node opskrift-uge.test.mjs), fordi den kun importerer naboerne.
// Allergi er et hårdt filter: ingen vare, indkøbsvare, krydderi eller ret i ugen må ramme et
// allergiord. Kun opdigtede personer; ingen navne, ingen database, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ALLERGENER, ALLE_OPSKRIFTER_TIL_PROEVE as OPSKRIFTER, FOEDEVARE_NAVN, MAKS_GANGE, bygDag, opskriftUge } from './opskrift-uge.mjs'
import { skrivForslag } from './skriv-forslag.mjs'

const ind = (patch = {}) => ({ athleteId: '00000000-0000-4000-8000-0000000000c3', goal: 'vedligehold', intensity: 0.5,
  rationale: 'Opdigtet prøveperson.', basisAsOf: '2026-12-12', targets: { kcal: 2600, protein: 160, as_of: '2026-12-12' },
  carb: 300, fat: 80, start: '2026-12-14', kropsvaegt: 80, ...patch })
const praef = (patch = {}) => ({ kanLide: [], kanIkkeLide: [], allergier: [], budgetUge: 3000, tidPrDag: 120, maaltider: 5, ...patch })
const byId = new Map(OPSKRIFTER.map(r => [r.id, r]))

// Uafhængig af modulets egen kontrol: læs alt i ugen og se, om et allergiord står nogen steder.
function allergiFund(ugeplan, ord) {
  const fund = []
  for (const d of ugeplan.days) for (const m of d.meals) {
    const r = byId.get(m.opskrift_id)
    assert.ok(r, `${d.date} ${m.name}: opskrift_id ${m.opskrift_id} findes ikke`)
    const tekst = [r.name, ...r.krydderier, ...r.ingredients.flatMap(i => [FOEDEVARE_NAVN(i.foodId), i.vare]),
      ...m.portions.map(p => FOEDEVARE_NAVN(p.foodId))].filter(Boolean).map(s => s.toLowerCase())
    for (const w of ord) if (tekst.some(s => s.includes(w))) fund.push(`${d.date} ${m.name}: ${r.id} har ${w}`)
  }
  return fund
}

test('hver allergi alene: enten en uge uden allergenet eller et klart stop, aldrig en uge med det', () => {
  const bygget = []
  for (const allergi of Object.keys(ALLERGENER)) {
    let res
    try { res = opskriftUge(ind(), praef({ allergier: [allergi] })) } catch (e) {
      assert.match(e.message, /retter tilbage|ingen ret passer/, `${allergi}: uventet stop ${e.message}`)
      continue
    }
    assert.deepEqual(allergiFund(res.ugeplan, ALLERGENER[allergi]), [], allergi)
    bygget.push(allergi)
  }
  // De almindelige allergier skal kunne lade sig gøre med retterne, ellers er skillen ikke brugbar.
  for (const skal of ['fisk', 'skaldyr', 'noedder', 'jordnoedder', 'sesam', 'soja', 'sennep', 'selleri']) assert.ok(bygget.includes(skal), `${skal} gav ingen uge`)
})

test('fisk og skaldyr på én gang: ingen laks, tun, makrel, torsk eller rejer i portionerne', () => {
  const { ugeplan } = opskriftUge(ind(), praef({ allergier: ['fisk', 'skaldyr'], maaltider: 4 }))
  const navne = ugeplan.days.flatMap(d => d.meals.flatMap(m => m.portions.map(p => FOEDEVARE_NAVN(p.foodId).toLowerCase())))
  for (const fisk of ['laks', 'tun', 'makrel', 'torsk', 'rejer']) assert.ok(!navne.some(n => n.includes(fisk)), fisk)
})

test('egne allergiord er også et hårdt filter', () => {
  const { ugeplan } = opskriftUge(ind(), praef({ allergiOrd: ['kylling'] }))
  assert.deepEqual(allergiFund(ugeplan, ['kylling']), [])
})

test('ukendt allergi stopper i stedet for at gætte', () => {
  assert.throws(() => opskriftUge(ind(), praef({ allergier: ['kiwi'] })), /Ukendt allergi: kiwi/)
  assert.throws(() => opskriftUge(ind(), { kanLide: [], kanIkkeLide: [], budgetUge: 900, tidPrDag: 45, maaltider: 5 }), /allergier mangler/)
})

test('præferencer mærkes: "kan ikke lide" fjerner, "kan lide" vælges oftere', () => {
  const uden = opskriftUge(ind(), praef()).ugeplan
  const med = opskriftUge(ind(), praef({ kanLide: ['kylling'], kanIkkeLide: ['svampe', 'laks'] })).ugeplan
  const ids = u => u.days.flatMap(d => d.meals.map(m => m.opskrift_id))
  const kylling = u => ids(u).filter(id => byId.get(id).ingredients.some(i => FOEDEVARE_NAVN(i.foodId).startsWith('Kylling'))).length
  assert.ok(kylling(med) > kylling(uden), `kylling ${kylling(med)} mod ${kylling(uden)}`)
  assert.deepEqual(allergiFund(med, ['champignon', 'laks']), [])
})

test('variation, tid, antal måltider og 5 %-grænsen', () => {
  const res = opskriftUge(ind({ targets: { kcal: 2200, protein: 170, as_of: '2026-12-12' } }), praef({ tidPrDag: 40, maaltider: 4 }))
  const gange = new Map()
  for (const d of res.ugeplan.days) {
    assert.equal(d.meals.length, 4)
    for (const m of d.meals) gange.set(m.opskrift_id, (gange.get(m.opskrift_id) ?? 0) + 1)
  }
  assert.ok(Math.max(...gange.values()) <= MAKS_GANGE)
  for (const linje of res.tekst.split('\n').filter(l => /^\d{4}-/.test(l))) assert.ok(Number(linje.match(/madlavning ca\. (\d+) min/)[1]) <= 40, linje)
})

test('opskrift_id rejser med til SQL-teksten i calculation_basis.opskrift_ids, ikke i meals', async () => {
  const { ugeplan } = opskriftUge(ind(), praef({ allergier: ['fisk'] }))
  const { sql } = await skrivForslag(ugeplan, { fri: 15 })
  assert.match(sql, /jsonb_build_object\('opskrift_ids', d\.o::jsonb\)/)
  for (const d of ugeplan.days) assert.ok(sql.includes(JSON.stringify(d.meals.map(m => m.opskrift_id))), d.date)
  assert.ok(!/"opskrift_id"/.test(sql), 'opskrift_id må ikke stå på måltidet')
})

test('budgettet holdes, eller ugen stopper med prisen', () => {
  assert.throws(() => opskriftUge(ind(), praef({ budgetUge: 150 })), /Budgettet holder ikke: billigste uge/)
  const res = opskriftUge(ind(), praef({ budgetUge: 1000 }))
  assert.ok(res.kr <= 1000)
})

test('3958: en dag rammer protein inden for 2 % (før 3 %-grænsen gav 2,8 % over målet)', () => {
  const slots = ['morgenmad', 'frokost', 'foer-traening', 'aftensmad', 'aftensnack']
  const menu = { morgenmad: 'hh-havregroed-skyr', frokost: 'hh-wrap-kylling-hummus', 'foer-traening': 'hh-kakaomaelk-rugbroed', aftensmad: 'hh-shawarma-bowl', aftensnack: 'ku-hytteost-aeble-mandler' }
  const { total } = bygDag(menu, slots, { kcal: 3000, protein: 160 }, 40)
  assert.ok(Math.abs(total.protein - 160) / 160 <= 0.02, `protein ${total.protein} g ligger mere end 2 % fra 160 g`)
  assert.ok(Math.abs(total.kcal - 3000) / 3000 <= 0.02, `kcal ${total.kcal} ligger mere end 2 % fra 3000`)
})

// 1312: indkøbslisten følger de gram, atleten får (fri pulje), og to personer giver én samlet liste.
test('indkøb med fri pulje bruger de skalerede gram, og samlet liste er summen af personerne', async () => {
  const { samletIndkoeb } = await import('./opskrift-uge.mjs')
  const a = opskriftUge(ind(), praef(), { fri: 15 })
  const b = opskriftUge(ind({ athleteId: '00000000-0000-4000-8000-0000000000c4', targets: { kcal: 2000, protein: 130, as_of: '2026-12-12' }, carb: 235, fat: 60, kropsvaegt: 65 }),
    praef({ allergier: ['noedder'], maaltider: 4 }), { fri: 15 })
  const alene = samletIndkoeb([{ ugeplan: a.ugeplan, fri: 15 }])
  assert.deepEqual(alene.indkoeb.map(r => [r.key, r.behovGram]), a.indkoeb.map(r => [r.key, r.behovGram]))
  const bygget = samletIndkoeb([{ ugeplan: a.ugeplan, fri: 0 }])
  assert.notDeepEqual(bygget.indkoeb.map(r => r.behovGram), alene.indkoeb.map(r => r.behovGram))
  const samlet = samletIndkoeb([{ ugeplan: a.ugeplan, fri: 15 }, { ugeplan: b.ugeplan, fri: 15 }])
  const g = rows => Object.fromEntries(rows.map(r => [r.key, r.behovGram]))
  const ga = g(a.indkoeb), gb = g(b.indkoeb), gs = g(samlet.indkoeb)
  for (const k of new Set([...Object.keys(ga), ...Object.keys(gb)])) assert.equal(gs[k], (ga[k] ?? 0) + (gb[k] ?? 0), k)
  assert.match(samlet.tekst, /^Samlet indkøbsliste for 2 personer/)
  for (const r of samlet.indkoeb) assert.ok(r.antal >= 1 && r.antal < 20, `${r.key}: ${r.antal} ${r.enhed}`)
})
