// Ordre 4394: to koblede atleter får samme aftensmad hver dag og egne gram efter egne mål. Kost-skillen laver den
// førstes uge med opskrift-uge.mjs og den andens med --aftensmad-fra; begge går gennem skriv-forslag.mjs.
// Kun opdigtede personer; ingen navne, ingen database, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { aftensmadFra, opskriftUge, samletIndkoeb } from './opskrift-uge.mjs'
import { skrivForslag } from './skriv-forslag.mjs'

const ind = (athleteId, kcal, protein, patch = {}) => ({ athleteId, goal: 'vedligehold', intensity: 0.5, rationale: 'Opdigtet prøveperson.',
  basisAsOf: '2026-12-19', targets: { kcal, protein, as_of: '2026-12-19' }, carb: Math.round(kcal * 0.5 / 4), fat: Math.round(kcal * 0.28 / 9),
  start: '2026-12-21', kropsvaegt: protein / 2, ...patch })
const praef = { kanLide: [], kanIkkeLide: [], allergier: [], budgetUge: 3000, tidPrDag: 120, maaltider: 5 }
const aften = ugeplan => ugeplan.days.map(d => d.meals.find(m => m.name === 'Aftensmad'))
const gram = m => m.portions.reduce((s, p) => s + p.grams, 0)

test('4394: koblet uge har samme aftensmad hver dag, egne gram, og begge uger kan skrives som forslag', async () => {
  const a = opskriftUge(ind('00000000-0000-4000-8000-0000000439a1', 3000, 190), praef).ugeplan
  const b = opskriftUge(ind('00000000-0000-4000-8000-0000000439b1', 1900, 110), praef, { aftensmad: aftensmadFra(a) }).ugeplan
  assert.deepEqual(aften(b).map(m => m.opskrift_id), aften(a).map(m => m.opskrift_id), 'samme ret hver aften')
  aften(a).forEach((m, i) => assert.ok(gram(m) > gram(aften(b)[i]), `${a.days[i].date}: den med størst mål får flest gram`))
  for (const uge of [a, b]) {
    const { plan } = await skrivForslag(uge, { fri: 0 })
    assert.equal(plan.days.length, 7)
  }
  assert.match(samletIndkoeb([{ ugeplan: a }, { ugeplan: b }]).tekst, /Samlet indkøbsliste for 2 personer/)
})

test('4394: en låst aftensmad, der ikke er en aftensret, eller en uge uden opskrift_id stopper', () => {
  assert.throws(() => opskriftUge(ind('00000000-0000-4000-8000-0000000439b1', 1900, 110), praef, { aftensmad: { '2026-12-21': 'findes-ikke' } }), /ikke en aftensret/)
  assert.throws(() => aftensmadFra({ days: [{ date: '2026-12-21', meals: [{ name: 'Aftensmad', portions: [] }] }] }), /ingen aftensmad med opskrift_id/)
})
