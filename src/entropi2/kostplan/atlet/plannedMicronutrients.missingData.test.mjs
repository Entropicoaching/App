import test from 'node:test'
import assert from 'node:assert/strict'
import { seeded, mounted, nutrientFold, nutrientRows, freeze, micros, athleteId, date, all, propsOf, act, tick } from './plannedMicronutrients.fixture.mjs'
import { tableNames } from '../coach/activation.fixture.mjs'
import { createPlanAdapter } from '../planAdapter.mjs'
import { readAthletePlan } from './dayModel.mjs'

// 4163 (Marc 13. dec.): tolv stoffer; ukendt kun når ingen fødevare har tallet, og fødevaren nævnes.
const labels = ['D-vitamin', 'B12-vitamin', 'Folat', 'C-vitamin', 'A-vitamin', 'Jern', 'Calcium', 'Magnesium', 'Zink', 'Kalium', 'Jod', 'Selen']
const unknown = 'ukendt'
// 4238: for i dag findes planens vitaminer kun som Ugens vitaminer og mineraler (snit pr. plandag, her lig dagens tal);
// "Vitaminer og mineraler i dag" står stadig i Fremtid (UpcomingPlan).
const ugenFold = host => all(host, 'details').find(n => all(n, 'summary')[0]?.textContent.startsWith('Ugens vitaminer og mineraler'))
const foldRows = fold => Object.fromEntries(all(fold, 'tbody tr').map(tr => [all(tr, 'th')[0].textContent.replace(' ▼ lavt', ''), all(tr, 'td')[0].textContent]))
async function ugenMikro(ui) {
  for (let i = 0; i < 600 && !ugenFold(ui.host); i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); await tick() })
  const fold = ugenFold(ui.host); assert.ok(fold, 'Ugens vitaminer og mineraler'); return fold
}

for (const kind of ['partial', 'legacy', 'unsupported']) test('missing-data lead: actual StrictMode Ugen (today) and Future names every supported nutrient for ' + kind, async t => {
  const f = seeded(kind === 'partial' ? 'partial' : 'complete')
  if (kind !== 'partial') for (const index of [0, 1]) {
    const version = structuredClone(f.plan.data[tableNames[1]][index])
    for (const meal of version.meals) for (const portion of meal.portions) {
      if (kind === 'legacy') for (const key of Object.keys(micros)) delete portion.food.nutrientsPer100g[key]
      else portion.food.source.unrecognized = 'Unsupported metadata'
    }
    f.plan.data[tableNames[1]][index] = freeze(version)
  }
  const original = JSON.stringify(f.plan.data), ui = await mounted(t, f)
  for (const selected of [date, '2026-11-06']) {
    let fold
    if (selected === date) fold = await ugenMikro(ui); else { await ui.choose(selected); fold = nutrientFold(ui.future()) }
    const rows = foldRows(fold)
    assert.deepEqual(Object.keys(rows), labels)
    assert.equal(all(fold, 'tbody tr').length, labels.length)
    assert.equal(fold.getAttribute('open'), null)
    assert.ok(propsOf(all(fold, 'summary')[0]).style.minHeight >= 44)
    assert.match(fold.textContent, selected === date ? /Snit pr. dag af planens [0-9] dage i ugen/ : /Planlagte mængder for dagen/)
    assert.doesNotMatch(fold.textContent, /RDA|tilskud|dosis/)
    const plan = await createPlanAdapter({ enabled: true, athleteId, date: selected, client: f.client }).loadActive()
    const known = readAthletePlan(plan, athleteId, selected).plannedMicronutrients ?? []
    assert.equal(known.length, kind === 'partial' ? 8 : 0, 'Known-only model does not gain placeholder rows')
    if (kind === 'partial') {
      assert.equal(rows.Jern, 'mindst 3 mg', 'Jern er summen af den fødevare, der har tallet')
      assert.equal(rows.Calcium, '176 mg'); assert.equal(rows['D-vitamin'], '0 µg'); assert.equal(rows['B12-vitamin'], '0,9 µg')
      assert.match(fold.textContent, /Syntetisk mad 2 \([^)]*Jern/)
    } else {
      assert.deepEqual(rows, Object.fromEntries(labels.map(label => [label, unknown])))
      assert.match(fold.textContent, /Syntetisk mad \(alle stoffer\)/)
    }
  }
  assert.equal(JSON.stringify(f.plan.data), original)
  assert.equal(f.plan.writes().length + f.writes.length + f.rows.length, 0)
  assert.equal(f.calls.filter(call => call.action !== 'select').length, 0)
})
