// Ordre 4018: med entropi2Analyse tegnes den gamle Fremgang-fane ikke, så "Dine rekorder" står én gang (den nye analyse).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, mount, nodes } from './analyseAtlet1Harness.mjs'

const entries = await Promise.all(['FremgangTab.jsx', 'EnkelFremgangTab.jsx', 'fremgangFokus.mjs'].map(async name => ({ name, Component: (await load(name)).default })))
const row = (day, weight) => ({ id: day, exercises: { name: 'Squat' }, logged_at: day + 'T12:00:00Z', weight, reps_completed: 5 })
const week = { id: 'w', start_date: '2026-10-26', block_name: 'Grundstyrke', sessions: [{ exercises: [{ id: 'e', name: 'Squat', sets: 3 }] }] }
const props = { rel1101: true, personalRecords: true, repRecords: true, fremgangLogs: ['2026-10-04', '2026-10-11', '2026-10-18'].map((d, i) => row(d, 80 + i * 5)),
  fremgangLoading: false, currentWeek: week, allWeeks: [week], exerciseLogs: [] }
const text = tree => JSON.stringify(tree)

for (const { name, Component } of entries) {
  test(`4018 ${name}: ingen data-fremgang-legacy og ingen gammel Dine rekorder med entropi2Analyse`, () => {
    const on = mount(Component, { ...props, entropi2Analyse: true }).render()
    assert.equal(on, null)
    assert.equal(nodes(on, n => n?.props?.['data-fremgang-legacy'] !== undefined).length, 0)
    assert.equal((text(on).match(/Dine rekorder/g) || []).length, 0)
    assert.doesNotMatch(text(on), /Flere analyser og rekorder|Bliver du stærkere/)
    // Uden flaget er den gamle fane uændret.
    assert.notEqual(mount(Component, { ...props, rel1101: false }).render(), null)
  })
}

test('4018: den nye analyse har "Dine rekorder" præcis én gang', () => {
  const src = readFileSync(new URL('../entropi2/analysis/Analysis.mjs', import.meta.url), 'utf8')
  assert.equal((src.match(/, 'Dine rekorder'\)/g) || []).length, 1)
})
