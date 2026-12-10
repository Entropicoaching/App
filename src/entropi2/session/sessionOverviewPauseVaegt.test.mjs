import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom, button } from './a11y-dom.mjs'

const PAUSE = 'Pausen i planen kan ikke vises. Hold den pause, du plejer, eller spørg din coach.'
const VAEGT = 'Din coach har ikke sat en vægt. Vælg en vægt, du kan løfte med de gentagelser.'
function overview(exercises) {
  const session = { id: 's', title: 'Pas', exercises }
  const week = { id: 'w', sessions: [session] }
  const p = { enabled: true, athleteId: 'synthetic', currentWeek: week, allWeeks: [week], exerciseLogs: [], logInputs: {} }
  const root = dom(), view = mountSession(root, () => p)
  button(root, 'Start dagens pas').click()
  const fold = i => root.querySelector(`[data-detail="overview-${i}"]`).textContent
  return { fold, view }
}

test('oversigt: ulæselig pause får forståelig tekst', () => {
  const { fold, view } = overview([{ id: 'a', name: 'Squat', sets: 2, reps: 5, recommended_weight: 80, restSeconds: 'abc' }])
  try {
    assert.ok(fold(0).includes(PAUSE))
    assert.doesNotMatch(fold(0), /Planlagt pause kan ikke læses/)
  } finally { view.dispose() }
})

test('oversigt: uden kg og med 0 kg står der, at vægten vælges selv; 80 kg vises som vægt', () => {
  const { fold, view } = overview([
    { id: 'a', name: 'Row', sets: 1, reps: 8 },
    { id: 'b', name: 'Lunge', sets: 1, reps: 8, recommended_weight: 0 },
    { id: 'c', name: 'Squat', sets: 1, reps: 5, recommended_weight: 80 }])
  try {
    assert.ok(fold(0).includes(VAEGT))
    assert.ok(fold(1).includes(VAEGT))
    assert.doesNotMatch(fold(1), /Planlagt vægt:/)
    assert.match(fold(2), /Planlagt vægt: 80 kg/)
    assert.ok(!fold(2).includes(VAEGT))
  } finally { view.dispose() }
})
