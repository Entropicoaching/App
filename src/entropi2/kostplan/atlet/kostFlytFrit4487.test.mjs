// Ordre 4487 (Marc 18. dec. kl. 21:24: "mulighed for individuel variation på dagen alt efter hvad der passer i livet";
// kl. 20:41: højst 2 måltider mellem 7 og 16). Atleten flytter et måltid frit fra 07:00 til 21:00 i halve timer. Giver det
// 3 måltider før kl. 16, siges det blødt, men flytningen gemmes. Dagens kcal og protein er uændrede, og coachens uge
// ændres ikke. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { dagMedAfvigelser, gyldig } from './variation4425.mjs'
import { FLYT_TIDER, foer16Advarsel } from './flytFrit4487.mjs'
import { handlingLinje, coachDagModel } from '../coach/KostCoachDag4445.mjs'

const v = (name, grams, kcal100, protein100) => ({ name, grams, kcal100, protein100 })
function plan() {
  return [
    { id: 'm1', name: 'Morgenmad', foods: [v('Skyr', 200, 63, 11), v('Havregryn', 60, 370, 13)] },
    { id: 'm2', name: 'Frokost', foods: [v('Rugbrød', 120, 220, 7), v('Kyllingebryst', 120, 110, 23)] },
    { id: 'm3', name: 'Aftensmad', foods: [v('Laks', 180, 200, 20), v('Ris kogt', 300, 130, 3)] },
    { id: 'm4', name: 'Aftensnack', foods: [v('Skyr', 200, 63, 11), v('Havregryn', 50, 370, 13)] },
  ]
}
const sum = meals => meals.reduce((s, m) => {
  for (const f of m.foods) { s.kcal += f.kcal100 * f.grams / 100; s.protein += f.protein100 * f.grams / 100 }
  return s
}, { kcal: 0, protein: 0 })
const MAAL = (() => { const s = sum(plan()); return { kcal: Math.round(s.kcal), protein: Math.round(s.protein) } })()

test('4487: tiderne går fra 07:00 til 21:00 i halve timer, og hver er en gyldig flytning', () => {
  assert.equal(FLYT_TIDER.length, 29)
  assert.equal(FLYT_TIDER[0], 7 * 60)
  assert.equal(FLYT_TIDER.at(-1), 21 * 60)
  FLYT_TIDER.forEach((m, i) => { if (i) assert.equal(m - FLYT_TIDER[i - 1], 30) })
  for (const minut of FLYT_TIDER) assert.ok(gyldig({ type: 'flyt', mealId: 'm2', minut }), String(minut))
})

test('4487: frokost flyttet til 17:30 ændrer tiden, ikke dagens kcal, protein eller gram', () => {
  const foer = plan()
  const dag = dagMedAfvigelser(foer, [{ type: 'flyt', mealId: 'm2', minut: 17 * 60 + 30 }], { maal: MAAL })
  assert.equal(dag.maaltider.find(m => m.id === 'm2').minut, 17 * 60 + 30)
  const s = sum(plan())
  assert.ok(Math.abs(dag.sum.kcal - s.kcal) < 0.5, `kcal ${dag.sum.kcal} mod ${s.kcal}`)
  assert.ok(Math.abs(dag.sum.protein - s.protein) < 0.5, `protein ${dag.sum.protein} mod ${s.protein}`)
  for (const m of dag.maaltider) assert.deepEqual(m.foods.map(f => f.grams), plan().find(p => p.id === m.id).foods.map(f => f.grams), `${m.name} har samme gram`)
  assert.equal(dag.besked, null, 'ingen besked om at resten er rettet til')
  assert.equal(dag.foer16, null, 'kun morgenmad før kl. 16')
  assert.deepEqual(foer, plan(), 'coachens måltider er uændrede')
})

test('4487: aftensmad flyttet til 12:30 giver 3 måltider før kl. 16; det siges, og flytningen står', () => {
  const dag = dagMedAfvigelser(plan(), [{ type: 'flyt', mealId: 'm3', minut: 12 * 60 + 30 }], { maal: MAAL })
  assert.equal(dag.maaltider.find(m => m.id === 'm3').minut, 12 * 60 + 30)
  assert.equal(dag.maaltider.find(m => m.id === 'm3').afvigelse, 'Flyttet')
  assert.match(dag.foer16 ?? '', /^Det bliver 3 måltider før kl\. 16/)
  assert.ok(Math.abs(dag.sum.kcal - sum(plan()).kcal) < 0.5)
})

test('4487: advarslen kommer kun, når flytningen giver flere end 2 før kl. 16; sprunget og samlet tæller ikke', () => {
  assert.equal(dagMedAfvigelser(plan(), [{ type: 'flyt', mealId: 'm2', minut: 15 * 60 + 30 }], { maal: MAAL }).foer16, null, 'frokost senere: stadig 2 før kl. 16')
  const to = [{ type: 'flyt', mealId: 'm4', minut: 15 * 60 }, { type: 'flyt', mealId: 'm3', minut: 14 * 60 }]
  assert.match(dagMedAfvigelser(plan(), to, { maal: MAAL }).foer16 ?? '', /^Det bliver 4 måltider før kl\. 16/)
  const sprunget = [{ type: 'flyt', mealId: 'm3', minut: 13 * 60 }, { type: 'spring', mealId: 'm1' }]
  assert.equal(dagMedAfvigelser(plan(), sprunget, { maal: MAAL }).foer16, null)
  // Planen selv (uden flytning) giver aldrig advarslen.
  const tidlig = plan().map(m => m.id === 'm3' ? { ...m, name: 'Kl. 13:00 · Mellemmåltid' } : m)
  assert.equal(dagMedAfvigelser(tidlig, [{ type: 'spring', mealId: 'm4' }], { maal: MAAL }).foer16, null)
  assert.equal(foer16Advarsel([{ minut: 420, status: 'aaben' }, { minut: 720, status: 'spist' }, { minut: 900, status: 'ude' }]),
    'Det bliver 3 måltider før kl. 16. Planen siger højst 2, men flytningen er gemt.')
})

test('4487: coachen ser "Frokost: flyttet til 17:30" under tilpassede dage, og coachens uge røres ikke', () => {
  assert.equal(handlingLinje({ type: 'flyt', mealId: 'm2', minut: 17 * 60 + 30, navn: 'Frokost' }), 'Frokost: flyttet til 17:30')
  const rows = [{ athlete_id: 'a', dato: '2026-12-16', handlinger: [{ type: 'flyt', mealId: 'm2', minut: 17 * 60 + 30, navn: 'Frokost' }] }]
  const kopi = structuredClone(rows)
  assert.deepEqual(coachDagModel({ gyldig }, rows, 'a', '2026-12-14').map(d => d.linjer), [['Frokost: flyttet til 17:30']])
  assert.deepEqual(rows, kopi)
})
