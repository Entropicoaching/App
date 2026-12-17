// Ordre 4150: fælles ret med egen portion, børneprofiler, fælles allergier og "kan ikke lide", budget. Kun syntetiske personer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { personPortion, faellesPortioner, kandidater, fravalg, personer, opskrift, ugeMandag, listeUge, dagTekst, faellesIndkoebsPost, ordListe, FORDELING } from './faellesMaaltid.mjs'
import { portion } from '../husstand/plan.mjs'
import { budgetStatus, afdelingsgrupper, samletIndkoeb } from './faellesIndkoeb.mjs'
import { ALLERGENER, PRISER, raekkePris } from './praeferencer.mjs'
import { PAKNINGER } from '../husstand/indkoeb.mjs'

const voksenA = { athleteId: 'a', navn: 'Prøvebruger A', kcal_maal: 2600, protein_maal: 160, allergier: [], ikke_lide: [] }
const voksenB = { athleteId: 'b', navn: 'Prøvebruger B', kcal_maal: 2000, protein_maal: 120, allergier: ['fisk'], ikke_lide: ['svampe'] }
const barn = { id: 'c', navn: 'Lille', alder: 6, andel: '0.50', kcal_maal: null, protein_maal: null, allergier: ['noedder'], ikke_lide: [] }

test('4150: samme ret, egen portion: voksne skaleres med husstandsplanens portion() til målet gange aftensmadens andel', () => {
  const r = opskrift('hh-bolognese')
  const p = personPortion(r, personer([voksenA], [])[0])
  const direkte = portion(r, { kcal: 2600 * FORDELING.aftensmad[0], protein: 160 * FORDELING.aftensmad[1] })
  assert.equal(p.kilde, 'maal')
  assert.deepEqual(p.items.map(i => i.grams), direkte.items.map(i => i.grams), 'ingen ny regnemodel')
  assert.ok(Math.abs(p.totals.kcal - 2600 * 0.28) / (2600 * 0.28) < 0.1, 'portionen rammer omtrent aftensmadens kcal')
  // Den med det største mål får mest.
  const b = personPortion(r, personer([voksenB], [])[0])
  assert.ok(p.totals.kcal > b.totals.kcal)
})

test('4150: barn uden mål får en andel af grundportionen; barn med mål skaleres som voksen', () => {
  const r = opskrift('hh-bolognese')
  const lille = personPortion(r, personer([], [barn])[0])
  assert.equal(lille.kilde, 'andel')
  const koed = r.ingredients[0]
  assert.equal(lille.items[0].grams, Math.round(koed.grams * 0.5 / 5) * 5)
  const medMaal = personPortion(r, personer([], [{ ...barn, andel: null, kcal_maal: 1400, protein_maal: 60 }])[0])
  assert.equal(medMaal.kilde, 'maal')
  assert.ok(medMaal.totals.kcal > 0)
  // Mål går forud for andel, og uden begge bruges grundportionen.
  assert.equal(personPortion(r, { key: 'x', navn: 'X' }).kilde, 'grund')
  assert.throws(() => personPortion(null, voksenA), TypeError)
})

test('4150: samlet mængde er summen af portionerne, i opskriftens rækkefølge', () => {
  const r = opskrift('hh-bolognese')
  const alle = personer([voksenA, voksenB], [barn])
  const { portioner, samlet } = faellesPortioner(r, alle)
  assert.equal(portioner.length, 3)
  assert.deepEqual(samlet.map(s => s.foodId), r.ingredients.map(i => i.foodId))
  for (const [n, s] of samlet.entries()) assert.equal(s.grams, portioner.reduce((sum, p) => sum + p.items[n].grams, 0))
})

test('4150: fælles retter undgår alle medlemmers allergener; "kan ikke lide" fravælger med grund; egne ord virker', () => {
  const alle = personer([voksenA, voksenB], [barn])
  const { ok, fravalgt } = kandidater(alle)
  assert.ok(ok.length > 0 && fravalgt.length > 0)
  for (const r of ok) assert.deepEqual(fravalg(r, alle), [])
  const laks = fravalgt.find(f => f.recipe.id === 'hh-ovnlaks')
  assert.deepEqual(laks.grunde, [{ navn: 'Prøvebruger B', slags: 'allergi', ord: ['laks'] }])
  const champignon = fravalgt.find(f => f.recipe.id === 'hh-moerbrad')
  assert.deepEqual(champignon.grunde, [{ navn: 'Prøvebruger B', slags: 'ikke_lide', ord: ['champignon'] }])
  // Barnets nøddeallergi rammer müsli og pesto, ikke græskarkerner.
  assert.ok(ALLERGENER.noedder.includes('pesto'))
  const pesto = kandidater(alle, 'frokost').fravalgt.find(f => f.recipe.id === 'hh-pastasalat-kylling')
  assert.ok(pesto?.grunde.some(g => g.navn === 'Lille' && g.slags === 'allergi'), 'barnets allergi fravælger pestoretten')
  // Fravalgte retter har kun grunde fra dem, der rammes; de andre står ikke på.
  assert.ok(!laks.grunde.some(g => g.navn === 'Prøvebruger A'))
  // Ingen allergier og ingen "kan ikke lide": alt passer.
  assert.equal(kandidater(personer([voksenA], [])).fravalgt.length, 0)
  assert.deepEqual(ordListe(' Svampe, fisk;  ,svampe\nkokos '), ['svampe', 'fisk', 'kokos'])
})

test('4150: fælles aftensmad lægges på indkøbslisten som én post og regnes i pakninger med de andre', () => {
  const alle = personer([voksenA, voksenB], [barn])
  const dates = ['2026-12-14', '2026-12-15', '2026-12-16']
  assert.equal(faellesIndkoebsPost([], alle, dates), null)
  assert.equal(faellesIndkoebsPost([{ dato: '2026-12-20', slot: 'aftensmad', opskrift_id: 'hh-bolognese' }], alle, dates), null, 'uden for perioden')
  const post = faellesIndkoebsPost([{ dato: '2026-12-15', slot: 'aftensmad', opskrift_id: 'hh-bolognese' }, { dato: '2026-12-16', slot: 'aftensmad', opskrift_id: 'ukendt-ret' }], alle, dates)
  assert.equal(post.navn, 'Fælles aftensmad')
  assert.deepEqual(post.result.dates, ['2026-12-15'])
  const liste = samletIndkoeb([post])
  const koed = liste.pakninger.find(p => p.key === 'Hakket oksekød 8%')
  assert.ok(koed && koed.antal >= 1 && koed.hvem.includes('Fælles aftensmad'))
  const grupper = afdelingsgrupper(liste)
  const linje = grupper.flatMap(g => g.linjer).find(l => l.key === 'pk:Hakket oksekød 8%')
  assert.equal(linje.skoen, koed.antal * PRISER['Hakket oksekød 8%'])
})

test('4150: budget: brugt er egne priser på afkrydsede linjer, skønnet bruger vejledende pris hvor der ikke er en egen', () => {
  const grupper = [{ afdeling: 'Kød og fisk', linjer: [
    { key: 'pk:Kyllingebryst', tekst: '1 pk', skoen: 75 }, { key: 'pk:Æg helt', tekst: '1 pk', skoen: 30 }, { key: 'g:Linser', tekst: 'Linser: 40 g', skoen: null }] }]
  const kryds = { 'pk:Kyllingebryst': { kryds: true, pris: 69.95 }, 'pk:Æg helt': { kryds: true, pris: null } }
  const s = budgetStatus(grupper, kryds, 500)
  assert.deepEqual(s, { brugt: 70, skoen: 100, udenPris: 1, krydset: 2, antal: 3, budget: 500, over: false })
  assert.equal(budgetStatus(grupper, kryds, 90).over, true)
  assert.equal(budgetStatus(grupper, {}, null).budget, null)
  assert.equal(budgetStatus(grupper, {}, null).brugt, 0)
  // Basisvarer koster kun den brugte del; ukendt vare har ingen pris.
  const basis = { key: 'Olivenolie', basis: true, koebGram: 46, antal: 1 }
  assert.equal(raekkePris(basis), 46 / PAKNINGER.Olivenolie.g * PRISER.Olivenolie)
  assert.equal(raekkePris({ key: 'Ukendt', antal: 1 }), null)
  for (const key of Object.keys(PAKNINGER)) assert.ok(PRISER[key] !== undefined, `pris mangler for ${key}`)
})

test('4150: ugens mandag og dagtekster', () => {
  assert.equal(ugeMandag('2026-12-13'), '2026-12-07')
  assert.equal(ugeMandag('2026-12-14'), '2026-12-14')
  assert.equal(ugeMandag('2026-12-20'), '2026-12-14')
  assert.throws(() => ugeMandag('x'), TypeError)
  // 4364: søndag 20. dec. krydser til ugen fra mandag 21. dec., så krydset står der stadig mandag.
  assert.equal(listeUge('2026-12-20'), '2026-12-21')
  assert.equal(listeUge('2026-12-21'), '2026-12-21')
  assert.equal(listeUge('2026-12-19'), '2026-12-14')
  assert.equal(dagTekst('2026-12-13', '2026-12-13'), 'i dag 13.12.')
  assert.equal(dagTekst('2026-12-14', '2026-12-13'), 'i morgen 14.12.')
  assert.equal(dagTekst('2026-12-16', '2026-12-13'), 'onsdag 16.12.')
})
