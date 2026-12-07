import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3222 (F23 i plan 3181): atleten gemmer en dagsværdi, før første læsning af dagens række
// har svaret. Læsningen startede før gemmet; dens gamle række må ikke erstatte det gemte tal.
// dayData er syntetisk og styres af prøven; React og hooket er de rigtige. Kun syntetiske id'er.
const fake = new URL('data:text/javascript,' + encodeURIComponent(`
  const d = () => globalThis.__dag3222
  export const readDaily = a => d().readDaily(a)
  export const saveDaily = a => d().saveDaily(a)
  export const moveLocalOnce = a => d().moveLocalOnce(a)
  export const readTargets = () => Promise.resolve({ state: 'off', rows: [] })
  export const appendTarget = () => Promise.resolve('off')
  export const targetOn = () => null
`)).href
registerHooks({ resolve(specifier, context, next) {
  if (specifier === './dayData.mjs' && context.parentURL?.endsWith('/u7/useDayRow.mjs')) return { url: fake, shortCircuit: true }
  return next(specifier, context)
} })

const { act, createElement: h } = await import('react')
const { createRoot } = await import('react-dom/client')
const { useDayRow } = await import('./useDayRow.mjs')
const { hostFixture, tick } = await import('../nutrition/diaryTemplate.fixture.mjs')

const athleteId = 'a3222aaa-0000-4000-8000-000000000001', date = '2026-12-07', client = {}
const serverRow = { athlete_id: athleteId, logged_date: date, sleep_quality: 2, water_ml: 500 }

function dag({ moved = false } = {}) {
  const reads = []
  globalThis.__dag3222 = {
    readDaily() { let slip; const p = new Promise(r => { slip = r }); reads.push(row => slip({ state: 'ready', rows: row ? [row] : [] })); return p },
    saveDaily: () => Promise.resolve('saved'),
    moveLocalOnce: () => Promise.resolve(moved ? 'moved' : 'none'),
  }
  return reads
}

async function mount(t) {
  const dom = hostFixture(), root = createRoot(dom.host), seen = {}
  function Probe() { Object.assign(seen, useDayRow({ enabled: true, client, athleteId, date, storage: null })); return null }
  await act(async () => { root.render(h(Probe)); await tick() })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore(); delete globalThis.__dag3222 })
  return seen
}

test('gem før første læsning svarer: tallet står efter læsningen', async t => {
  const reads = dag()
  const seen = await mount(t)
  assert.equal(seen.status, 'loading')
  await act(async () => { assert.equal(await seen.save({ sleep_quality: 4 }), 'saved'); await tick() })
  assert.equal(seen.row?.sleep_quality, 4, 'det gemte vises straks')
  await act(async () => { reads[0](serverRow); await tick() })
  assert.equal(seen.status, 'ready')
  assert.equal(seen.row.sleep_quality, 4, 'den gamle læsning må ikke overskrive det gemte')
  assert.equal(seen.row.water_ml, 500, 'resten af rækken kommer fra læsningen')
})

test('gem før første læsning, uden række på serveren endnu', async t => {
  const reads = dag()
  const seen = await mount(t)
  await act(async () => { await seen.save({ water_ml: 750 }); await tick() })
  await act(async () => { reads[0](null); await tick() })
  assert.equal(seen.row?.water_ml, 750)
})

test('læsningen efter flytning af telefonens data startede efter gemmet og vinder', async t => {
  const reads = dag({ moved: true })
  const seen = await mount(t)
  await act(async () => { await seen.save({ sleep_quality: 4 }); await tick() })
  await act(async () => { reads[0](serverRow); await tick() })
  assert.equal(seen.row.sleep_quality, 4)
  await act(async () => { reads[1]({ ...serverRow, sleep_quality: 4, pain: 1 }); await tick() })
  assert.equal(seen.row.sleep_quality, 4)
  assert.equal(seen.row.pain, 1)
})

test('gem efter læsningen: som før', async t => {
  const reads = dag()
  const seen = await mount(t)
  await act(async () => { reads[0](serverRow); await tick() })
  assert.equal(seen.row.sleep_quality, 2)
  await act(async () => { await seen.save({ sleep_quality: 5 }); await tick() })
  assert.equal(seen.row.sleep_quality, 5)
})
