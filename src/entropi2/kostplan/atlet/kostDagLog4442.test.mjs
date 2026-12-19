// Ordre 4442 (Marc 18. dec.: kosten "skal have alt men samtidig gøre det nemt at organisere og planlægge sine måltider").
// Et byttet måltid og "spist ude" logges med ét tryk i meal_logs, de loggede tal tæller, når resten af dagen rettes til,
// og en skaleret vare bliver aldrig en lille rest som "5 g". Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { dagMedAfvigelser, logPost, MIN_GRAM } from './variation4425.mjs'

const v = (name, grams, kcal100, protein100, carb100 = null, fat100 = null) => ({ name, grams, kcal100, protein100, carb100, fat100 })
const skyr = g => v('Skyr', g, 63, 11, 4, 0.2), havre = g => v('Havregryn', g, 370, 13, 60, 7), rug = g => v('Rugbrød', g, 220, 7, 40, 3)
const kyl = g => v('Kyllingebryst', g, 110, 23, 0, 2), ris = g => v('Ris kogt', g, 130, 3, 28, 0.3), laks = g => v('Laks', g, 200, 20, 0, 13)
const aeble = g => v('Æble', g, 52, 0.3, 12, 0.2), pasta = g => v('Pasta kogt', g, 150, 5, 30, 1), honning = g => v('Honning', g, 300, 0.3, 80, 0)
function plan() {
  return [
    { id: 'm1', name: 'Morgenmad', foods: [skyr(200), havre(60), honning(15)] },
    { id: 'm2', name: 'Frokost', foods: [rug(120), kyl(120)] },
    { id: 'm3', name: 'Kl. 15:30 · Mellemmåltid', foods: [skyr(150), aeble(150)] },
    { id: 'm4', name: 'Aftensmad', foods: [laks(180), ris(300)] },
    { id: 'm5', name: 'Aftensnack', foods: [skyr(200), havre(50)] },
  ]
}
const sum = meals => meals.reduce((s, m) => { for (const f of m.foods) { s.kcal += f.kcal100 * f.grams / 100; s.protein += f.protein100 * f.grams / 100 } return s }, { kcal: 0, protein: 0 })
const MAAL = (() => { const s = sum(plan()); return { kcal: Math.round(s.kcal), protein: Math.round(s.protein) } })()
const bytRet = { navn: 'Kyllingebryst og Pasta kogt', foods: [kyl(200), pasta(250)] }

test('4442: spist ude giver en meal_logs-række under planmåltidets navn med de anslåede tal i hele tal', () => {
  const dag = dagMedAfvigelser(plan(), [{ type: 'ude', mealId: 'm2', skoen: 'normal' }], { maal: MAAL })
  const m2 = dag.maaltider.find(m => m.id === 'm2')
  const post = logPost(m2, 'Frokost')
  assert.equal(post.meal, 'Frokost')
  assert.equal(post.kcal, Math.round(m2.fast.kcal)); assert.equal(post.protein, Math.round(m2.fast.protein))
  for (const k of ['kcal', 'protein', 'carb', 'fat']) assert.ok(Number.isInteger(post[k]) && post[k] >= 0, k)
  // Kulhydrat og fedt er et skøn af resten efter protein; summen passer med kcal inden for afrunding.
  assert.ok(Math.abs(post.protein * 4 + post.carb * 4 + post.fat * 9 - post.kcal) <= 10)
  const vare = dagMedAfvigelser(plan(), [{ type: 'ude', mealId: 'm2', vare: { navn: 'Sandwich', kcal: 550, protein: 28 } }], { maal: MAAL })
  assert.deepEqual(logPost(vare.maaltider.find(m => m.id === 'm2'), 'Frokost').kcal, 550)
})

test('4442: et byttet måltid logges med de viste (skalerede) gram og varernes egne kulhydrat og fedt', () => {
  const dag = dagMedAfvigelser(plan(), [{ type: 'byt', mealId: 'm4', ret: bytRet }], { maal: MAAL })
  const m4 = dag.maaltider.find(m => m.id === 'm4')
  const post = logPost(m4, 'Aftensmad')
  const vis = m4.foods.reduce((s, f) => ({ kcal: s.kcal + f.kcal100 * f.grams / 100, carb: s.carb + f.carb100 * f.grams / 100 }), { kcal: 0, carb: 0 })
  assert.equal(post.meal, 'Aftensmad')
  assert.equal(post.kcal, Math.round(vis.kcal))
  assert.equal(post.carb, Math.round(vis.carb))
  // Et almindeligt, ubyttet måltid og et sprunget måltid går den gamle vej (ingen post).
  assert.equal(logPost(dag.maaltider.find(m => m.id === 'm1'), 'Morgenmad'), null)
  const spring = dagMedAfvigelser(plan(), [{ type: 'spring', mealId: 'm3' }], { maal: MAAL })
  assert.equal(logPost(spring.maaltider.find(m => m.id === 'm3'), 'Mellemmåltid'), null)
})

test('4442: efter logning ligger måltidet fast med de loggede tal; afvigelsen står stadig, og resten regnes ud fra det loggede', () => {
  const logget = { kcal: 1100, protein: 40 }
  const dag = dagMedAfvigelser(plan(), [{ type: 'ude', mealId: 'm2', skoen: 'normal' }], { maal: MAAL, spist: m => m.id === 'm2', spistTal: m => m.id === 'm2' ? logget : null })
  const m2 = dag.maaltider.find(m => m.id === 'm2')
  assert.equal(m2.status, 'spist')
  assert.equal(m2.afvigelse, 'Spist ude (normal)')
  assert.deepEqual(m2.logget, logget)
  // Dagens sum bruger de loggede 1.100 kcal, ikke planens frokost.
  const resten = dag.maaltider.filter(m => m.id !== 'm2').reduce((s, m) => s + m.foods.reduce((n, f) => n + f.kcal100 * f.grams / 100, 0), 0)
  assert.ok(Math.abs(dag.sum.kcal - (resten + 1100)) < 1)
  assert.equal(logPost(m2, 'Frokost'), null, 'et logget måltid logges ikke igen')
  const byt = dagMedAfvigelser(plan(), [{ type: 'byt', mealId: 'm4', ret: bytRet }], { maal: MAAL, spist: m => m.id === 'm4', spistTal: () => ({ kcal: 700, protein: 60 }) })
  assert.equal(byt.maaltider.find(m => m.id === 'm4').afvigelse, 'Byttet')
  assert.equal(byt.maaltider.find(m => m.id === 'm4').ret, 'Kyllingebryst og Pasta kogt')
})

test('4442: ingen skaleret vare under 10 g; rundes op, og coachens egne små mængder beholdes', () => {
  // En burger til frokost sætter energivarerne langt ned; honning (15 g) og havregryn må ikke ende på 5 g eller 0 g.
  const dag = dagMedAfvigelser(plan(), [{ type: 'ude', mealId: 'm2', vare: { navn: 'Burger og pommes', kcal: 1100, protein: 40 } }], { maal: MAAL })
  for (const m of dag.maaltider) for (const f of m.foods) assert.ok(f.grams >= MIN_GRAM, `${m.name}: ${f.name} ${f.grams} g`)
  const meals = plan(); meals[0].foods.push(v('Olie', 5, 900, 0, 0, 100))
  const olie = dagMedAfvigelser(meals, [{ type: 'spring', mealId: 'm3' }], { maal: MAAL })
  assert.equal(olie.maaltider.find(m => m.id === 'm1').foods.find(f => f.name === 'Olie').grams, 5, 'coachens 5 g olie står som planlagt')
})
