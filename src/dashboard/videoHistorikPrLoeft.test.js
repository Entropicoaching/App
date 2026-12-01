import test from 'node:test'
import assert from 'node:assert/strict'
import { hentVideoHistorikPrLoeft } from './videoHistorikPrLoeft.mjs'
import { foerEfterVideos, foerEfterStart } from './analyseSammenlign.mjs'

const dag = n => `2026-11-${String(n).padStart(2, '0')}T10:00:00Z`
const raekker = [
  ...Array.from({ length: 31 }, (_, i) => ({ id: `s${i}`, lift: 'squat', video_path: `p/s${i}.mp4`, analyzed_at: dag(30 - (i % 28)), status: 'coach_approved' })),
  ...['a', 'b', 'c'].map((id, i) => ({ id: `b${id}`, lift: 'bench', video_path: `p/${id}.mp4`, analyzed_at: `2026-09-0${i + 1}T10:00:00Z`, status: 'coach_approved' })),
]
const forespoerg = async (lift, loft) => ({
  data: raekker.filter(r => !lift || r.lift === lift).sort((a, b) => b.analyzed_at.localeCompare(a.analyzed_at)).slice(0, loft), error: null,
})

test('før: ét fælles loft på 30 giver 0 bænk', async () => {
  const { data } = await forespoerg(undefined, 30)
  assert.equal(data.filter(r => r.lift === 'bench').length, 0)
})
test('efter: 31 squat og 3 bænk giver 3 bænk og 30 squat', async () => {
  const { data, error } = await hentVideoHistorikPrLoeft(forespoerg)
  assert.equal(error, null)
  assert.equal(data.filter(r => r.lift === 'bench').length, 3)
  assert.equal(data.filter(r => r.lift === 'squat').length, 30)
  assert.deepEqual(data.map(r => r.analyzed_at), [...data.map(r => r.analyzed_at)].sort().reverse())
})
test('Før og efter får bænkens ældste video med', async () => {
  const { data } = await hentVideoHistorikPrLoeft(forespoerg)
  const state = foerEfterStart(data, 'bench')
  assert.equal(foerEfterVideos(data, 'bench').length, 3)
  assert.equal(state.left, 'ba')
})
test('fejl fra én forespørgsel returneres', async () => {
  const { error } = await hentVideoHistorikPrLoeft(async (lift, loft) => lift === 'bench' ? { data: null, error: { message: 'x' } } : forespoerg(lift, loft))
  assert.equal(error.message, 'x')
})
