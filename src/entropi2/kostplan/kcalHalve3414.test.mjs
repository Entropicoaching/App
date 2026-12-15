// 3414: plan med halve kcal giver samme hele tal hos atlet og coach. Syntetiske tal, ingen skrivning.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import MaaltidHandling from './atlet/MaaltidHandling.mjs'
import { activeReportView } from './coach/activeReport.mjs'
import { heleKcal } from './kcalVisning.mjs'

// 4238: atletens dagsliste er væk; hele kcal vises nu i Ugens måltid (MaaltidHandling).
const atletTekst = kcal => renderToStaticMarkup(h(MaaltidHandling, { mealId: 'a', styring: { controller: {}, snapshot: {
  phase: 'ready', mode: 'plan', canSave: true, pending: false,
  meals: [{ id: 'a', name: 'Syntetisk', foods: [], values: { kcal, protein: 10, carb: 20, fat: 5 }, canSave: true }] } } })).replace(/&#x27;|<[^>]*>/g, ' ')
const m = { actual: 0, target: 0, percent: 0 }
const coachTekst = (actual, target) => renderToStaticMarkup(activeReportView(h, { state: 'ready', activePlan: { id: 'p' },
  report: { comparison: 'active-plan', from: '2026-11-05', through: '2026-11-05', date: '2026-11-05', days: [],
    week: { loggedDays: 1, elapsedDays: 1, missingDays: 0, plannedDays: 1, conflictDays: 0, unknownReferenceDays: 0,
      metrics: { kcal: { actual, target, percent: 50 }, protein: m, carb: m, fat: m } } } }, undefined, false, true))

test('helper: halve kcal rundes til hele tal i dansk format', () => {
  assert.equal(heleKcal(2599.5), '2.600')
  assert.equal(heleKcal(2600), '2.600')
  assert.equal(heleKcal(728.4), '728')
})

test('plan med halve kcal viser 2.600 hos atlet og coach, ikke 2.599,5', () => {
  const atlet = atletTekst(2599.5), coach = coachTekst(1299.5, 2599.5)
  assert.match(atlet, /2\.600 kcal · 10 g protein/)
  assert.match(coach, /1\.300 kcal registreret af 2\.600 plan/)
  assert.doesNotMatch(atlet + coach, /,5/)
})
