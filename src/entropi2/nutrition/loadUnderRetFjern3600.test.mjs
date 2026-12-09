// 3600: en load() afvist under ret eller fjern køres én gang, når gemmet er slut. Syntetiske data, falske løfter.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createNutritionController } from './controller.mjs'

const meal = { meal: 'Syntetisk måltid', kcal: 500, protein: 30, carb: 50, fat: 10 }
const row = { id: 'r1', athlete_id: 'syn-a', date: '2026-11-02', ...meal }
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const settle = async () => { for (let i = 0; i < 10; i++) await tick() }

const build = kind => {
  const state = { loads: 0, release: null, rows: [row] }
  const contracts = {
    async load() { state.loads++; return state.rows },
    [kind]() { return new Promise(resolve => { state.release = () => resolve(true) }) },
  }
  const c = createNutritionController({ enabled: true, athlete: { id: 'syn-a' }, date: '2026-11-02', contracts })
  return { c, state }
}
const start = (kind, c) => kind === 'update'
  ? c.update('r1', { ...meal, kcal: 600 }, 'i1')
  : c.remove('r1', 'i1', true)

for (const kind of ['update', 'remove']) {
  test(`3600: load under ${kind} afvises, men forsøges igen én gang bagefter`, async () => {
    const { c, state } = build(kind)
    await c.load()
    assert.equal(state.loads, 1)
    const saving = start(kind, c)
    await tick()
    assert.equal(await c.load(), false)
    assert.equal(await c.load(), false)
    assert.equal(state.loads, 1)
    state.rows = kind === 'remove' ? [] : [{ ...row, kcal: 600 }]
    state.release(); assert.equal(await saving, true)
    await settle()
    assert.equal(state.loads, 2)
    assert.equal(c.snapshot().logs.length, kind === 'remove' ? 0 : 1)
  })

  test(`3600: ingen ekstra load efter ${kind}, når intet blev afvist`, async () => {
    const { c, state } = build(kind)
    await c.load()
    const saving = start(kind, c)
    await tick(); state.release(); await saving; await settle()
    assert.equal(state.loads, 1)
  })

  test(`3600: ingen load efter dispose midt i ${kind}`, async () => {
    const { c, state } = build(kind)
    await c.load()
    const saving = start(kind, c)
    await tick()
    assert.equal(await c.load(), false)
    c.dispose(); state.release(); await saving; await settle()
    assert.equal(state.loads, 1)
  })
}
