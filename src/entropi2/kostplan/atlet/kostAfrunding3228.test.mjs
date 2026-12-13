import test from 'node:test'
import assert from 'node:assert/strict'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mealValues } from './dayModel.mjs'
import { athleteId, date, source, setup } from './day.fixture.mjs'
import { manglerLinje, statusLinje } from './kostIDagModel.mjs'
import { remainingToday, displayNumber } from '../../nutrition/startModel.mjs'
import { WaterGlass } from './WaterGoal.mjs'

// 3228 fund 16: fri-planens mål og loggens rækker rundes ens, så tre måltider à 10,4 g kulhydrat ikke giver "1 g mangler".
test('3228: fri-plan mål for kulhydrat er summen af måltidernes loggede værdier', async () => {
  const value = source(); value.plan.friPct = 15
  value.plan.meals = ['a', 'b', 'c'].map(id => ({ id, name: 'Måltid ' + id, foods: [
    { id: 'x' + id, name: 'Syntetisk', grams: 100, kcal100: 100, protein100: 10, carb100: 10.4, fat100: 5.4 }] }))
  const f = setup({ value }); await f.model.load()
  const s = f.model.snapshot()
  const logget = s.meals.map(meal => mealValues(meal.foods.map(food => ({ ...food }))))
  const sum = key => logget.reduce((n, v) => n + v[key], 0)
  assert.equal(s.targets.carb, sum('carb'), 'mål = log når alle måltider spises')
  assert.equal(s.targets.fat, sum('fat'))
})

const snap = (totals, targets) => ({ loaded: true, totals, targets, logs: [] })
test('3228: kort og plan siger det samme om "nået" og "mangler"', () => {
  const s = snap({ kcal: 2000, protein: 176 }, { kcal: 2000, protein: 176.4 })
  const kort = manglerLinje(s)
  // 4001: planens "Tilbage i dag" viser hele tal (3967), altså 0 g; kortet siger det samme og ikke "1 g mangler" under "176 af 176 g".
  assert.match(kort, /nået/, 'kortet og planen (0 g tilbage) siger det samme')
  assert.equal(displayNumber(remainingToday(s.totals, s.targets).protein), '0,4')
  assert.equal(manglerLinje(snap({ kcal: 2000, protein: 176.4 }, { kcal: 2000, protein: 176.4 })), 'Dagens kcal og protein er nået.')
  assert.match(statusLinje(s), /176 af 176 g protein/)
})

test('3228: glasset er først fyldt ved målet', () => {
  const html = fraction => renderToStaticMarkup(React.createElement(WaterGlass, { fraction, reached: fraction >= 1 }))
  assert.match(html(1990 / 2000), /data-water-fill="99"/)
  assert.match(html(1), /data-water-fill="100"/)
})
