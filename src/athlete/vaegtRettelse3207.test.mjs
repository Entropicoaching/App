import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync, existsSync } from 'node:fs'
import { jsx } from '../homeRo2Jsx.mjs'

// Ordre 3207: en vægtrettelse (update på dagens række), der rammer 0 rækker (RLS, slettet række),
// må ikke melde "gemt". Klienten er syntetisk og gives ind via guardWrite; ingen server, ingen nøgler.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier) || specifier.endsWith('/progressionState.js')) return {
      url: new URL('../appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true,
    }
    if (specifier === 'react') return { url: new URL('./trainingFullscreenFake.mjs', import.meta.url).href, shortCircuit: true }
    if (context.parentURL?.endsWith('/beskederOgVaegt.jsx') &&
        ['./athleteAnalysisConclusion.mjs', './VideoFeedbackPlayback.jsx'].includes(specifier)) return {
      url: 'data:text/javascript,export default function UnusedVideo(){};export function VideoFeedbackPlayback(){}', shortCircuit: true,
    }
    if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
      const url = new URL(specifier + '.js', context.parentURL)
      if (existsSync(url)) return { url: url.href, shortCircuit: true }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.endsWith('/beskederOgVaegt.jsx')) return { format: 'module',
      source: 'const __h=()=>{throw Error("Unused video renderer")};\n' + jsx(readFileSync(new URL(url), 'utf8')), shortCircuit: true }
    return next(url, context)
  },
})
const { lavBeskederOgVaegt } = await import('./beskederOgVaegt.jsx')
const { today } = await import('../athleteShared.js')
hooks.deregister()

function run(reply) {
  const seen = [], flashes = [], state = { weightInput: '81,5', fetched: 0 }
  const query = { eq: (col, id) => { seen.push(['eq', col, id]); return query },
    select: cols => { seen.push(['select', cols]); return Promise.resolve(reply) } }
  const client = { from: table => ({ update: values => { seen.push(['update', table, values]); return query },
    insert() { throw Error('insert må ikke bruges, når dagens række findes') } }) }
  const p = {
    athlete: { id: 'synthetic-athlete' }, weightInput: state.weightInput,
    weightLogs: [{ id: 'w1', logged_at: today(), weight: 80 }],
    setWeightInput: v => { state.weightInput = v }, setSavingWeight() {}, setWeightLogs() {}, setWeightStatus() {},
    showFlash: (...args) => flashes.push(args), onReadError: () => () => {}, guardWrite: () => client,
  }
  const api = lavBeskederOgVaegt(p)
  api.fetchWeightLogs = () => {}
  return { api, seen, flashes, state }
}

test('3207: vægtrettelse, der rammer 0 rækker, viser fejl og bevarer tallet', async () => {
  for (const data of [[], null]) {
    const r = run({ data, error: null })
    await r.api.logWeight()
    assert.deepEqual(r.seen.slice(0, 3), [['update', 'weight_logs', { weight: 81.5 }], ['eq', 'id', 'w1'], ['select', 'id']])
    assert.equal(r.flashes.length, 1)
    assert.equal(r.flashes[0][1], 'error')
    assert.match(r.flashes[0][0], /Vægten blev ikke gemt/)
    assert.equal(r.state.weightInput, '81,5')
  }
})

test('3207: vægtrettelse, der rammer 1 række, er gemt som før', async () => {
  const r = run({ data: [{ id: 'w1' }], error: null })
  await r.api.logWeight()
  assert.equal(r.flashes.length, 0)
  assert.equal(r.state.weightInput, '')
})

test('3207: almindelig fejl ved rettelse giver samme fejlvisning', async () => {
  const r = run({ data: null, error: { message: 'synthetic' } })
  await r.api.logWeight()
  assert.equal(r.flashes.length, 1)
  assert.match(r.flashes[0][0], /Vægten blev ikke gemt/)
  assert.equal(r.state.weightInput, '81,5')
})
