import test from 'node:test'
import assert from 'node:assert/strict'

// 3063: "Udfyld dagsform" står ikke over den åbne fulde dagsform; lukket form er uændret.
let React, render, TodayCard, missing = false, signal = null
try {
  React = await import('react')
  ;({ renderToStaticMarkup: render } = await import('react-dom/server'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || !/Cannot find package '(react|react-dom)'/.test(error.message)) throw error
  missing = true
}
if (!missing) ({ default: TodayCard } = await import('./TodayCard.mjs'))
try { signal = await import('./dagsformAabenSignal.mjs') } catch (error) { if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error }
const gate = { skip: missing ? 'Kræver ægte React.' : false }
const h = (...a) => React.createElement(...a)
const A = 'atlet-syntetisk-3063'
const today = '2026-11-10'
const card = () => render(h(TodayCard, { athlete: { id: A }, today, trackingData: { status: 'ready', complete: true, athleteId: A, today, readinessRows: [] },
  weightLogs: [], logWeight() {}, setWeightInput() {}, saveReadiness() {}, setReadinessInput() {} }))

test('3063: knappen Udfyld dagsform står, når den fulde form er lukket', gate, () => {
  signal?.saetDagsformAaben(false)
  assert.match(card(), /Udfyld dagsform/)
})

test('3063: knappen står ikke, når den fulde form er åben, og kommer tilbage ved luk', gate, () => {
  assert.ok(signal, 'signalet findes')
  signal.saetDagsformAaben(true)
  try { assert.doesNotMatch(card(), /Udfyld dagsform/) } finally { signal.saetDagsformAaben(false) }
  assert.match(card(), /Udfyld dagsform/)
})
