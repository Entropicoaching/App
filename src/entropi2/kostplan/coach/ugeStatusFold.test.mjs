// 2876: ugepanelet siger, hvilke dage atleten har, og rapporten foldes til én linje ved ugens forslag.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { statusText } from './ClaudeWeek.mjs'
import { activeReportView } from './activeReport.mjs'
import { buildDailyPlanNutritionReport } from '../rapport/nutritionReport.mjs'
import { meal } from '../rapport/reportFixture.mjs'

const ugen = states => ({ status: 'udkast', days: states.map((state, i) => ({ state, label: `dag${i + 1}` })) })

test('statusText: udkast kun mens intet er sendt eller aktiveret', () => {
  assert.equal(statusText(ugen(['udkast', 'udkast', 'udkast'])), 'Udkast fra Claude')
  assert.equal(statusText(ugen(['sendt', 'udkast', 'sendt', 'udkast', 'udkast', 'udkast', 'udkast'])),
    '2 af 7 dage er allerede hos atleten: dag1, dag3')
  assert.equal(statusText({ status: 'sendt', sentOn: '2026-11-05', days: [] }), 'Sendt 5. nov.')
  assert.equal(statusText({ status: 'aendret', days: [] }), 'Ændret efter sending')
})

test('activeReportView folder rapporten til én linje med tal kun når ugen vises', () => {
  const date = '2026-11-05'
  const report = buildDailyPlanNutritionReport({ enabled: true, athleteId: 'a', date, mealLogs: [meal(date, 'x', { athlete_id: 'a', kcal: 2500 })] })
  const result = { state: 'ready', report }
  const aaben = renderToStaticMarkup(activeReportView(h, result, undefined, false, false))
  const foldet = renderToStaticMarkup(activeReportView(h, result, undefined, false, true))
  assert.doesNotMatch(aaben, /data-rapport-fold/)
  assert.match(foldet, /<details data-rapport-fold[^>]*><summary[^>]*>Plan og registreret kost · 1 af 7 dage med log · 2\.500 kcal registreret/)
  assert.equal((foldet.match(/<h2>Plan og registreret kost<\/h2>/g) ?? []).length, 1)
  assert.doesNotMatch(foldet, /<details[^>]* open/)
})
