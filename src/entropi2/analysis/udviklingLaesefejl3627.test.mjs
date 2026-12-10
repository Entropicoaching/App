// Ordre 3627 (3585 TJEK fund 2): fejler fremgangs- eller stævnelæsningen i laesninger.js, ser atleten en fejl
// med "Hent igen" i Udvikling, ikke "ikke klar endnu" eller ingenting. Ægte laesninger.js, ægte React og Analysis
// med værtens tilstand som i AthleteView (fremgangError gives ikke videre). Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { sessionReactDocument } from '../session/sessionQuickSetReactDom.mjs'

const fakes = new URL('../../appRev2Fakes.mjs', import.meta.url).href
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier)) return { url: fakes, shortCircuit: true }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { supabase } = await import(fakes)
const { lavLaesninger } = await import('../../athlete/laesninger.js')
const { default: Analysis } = await import('./Analysis.mjs')
test.after(() => hooks.deregister())

const athlete = { id: 'synthetic-3627', competition_date: null }
const flush = () => new Promise(resolve => setImmediate(resolve))
const u3Client = { from() { throw new Error('ingen læsning, værten har rækkerne') } }

// Værtens tilstand: samme startværdier som AthleteView (fremgangLogs null, meetResults []); onReadError gengiver igen som showFlash.
function vaert(t) {
  const original = supabase.from
  t.after(() => { supabase.from = original })
  const state = { fremgangLogs: null, fremgangLoading: false, meetResults: [] }
  let svar = () => ({ data: null, error: { message: 'syntetisk fejl' } })
  const reads = []
  supabase.from = table => {
    reads.push(table)
    const query = new Proxy({}, { get(_, key) {
      if (key === 'then') return (resolve, reject) => Promise.resolve(svar(table)).then(resolve, reject)
      return () => query
    } })
    return query
  }
  const set = key => value => { state[key] = value; vaert.render?.() }
  const laes = lavLaesninger({ athlete, mountedRef: { current: true }, onReadError: () => () => vaert.render?.(),
    setFremgangLoading: set('fremgangLoading'), setFremgangLogs: set('fremgangLogs'), setMeetResults: set('meetResults') })
  return { state, reads, laes, svar: fn => { svar = fn } }
}

async function vis(v, fn) {
  const doc = sessionReactDocument()
  const host = doc.createElement('div'); doc.body.append(host)
  const globals = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true }
  const prior = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const root = createRoot(host)
  const render = () => root.render(h(Analysis, { entropi2: true, now: '2026-11-18T12:00:00Z', athlete,
    fremgangLogs: v.state.fremgangLogs, fremgangLoading: v.state.fremgangLoading, exerciseLogs: [],
    meetResults: v.state.meetResults, u3Client }))
  try {
    await act(async () => { render(); await flush() })
    vaert.render = render
    await fn(host)
  } finally {
    vaert.render = null
    await act(async () => root.unmount())
    for (const [key, descriptor] of prior) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]
    }
  }
}

const udvikling = host => host.querySelector('[data-development]')?.textContent ?? ''
// Prøve-DOM'en har ingen hændelser; React-handleren kaldes som i de andre React-prøver.
const klik = node => node[Object.keys(node).find(key => key.startsWith('__reactProps$'))].onClick({ currentTarget: node })
const knap = (host, art) => host.querySelector(`[data-analysis-read-error="${art}"] button`)

test('fejl i fremgangslæsningen ses i Din udvikling med Hent igen, og nyt forsøg henter', async t => {
  const v = vaert(t)
  await vis(v, async host => {
    await act(async () => { await v.laes.fetchFremgangLogs(athlete.id); await flush() })
    assert.match(udvikling(host), /Din udvikling kunne ikke hentes/)
    assert.doesNotMatch(udvikling(host), /ikke klar endnu/)
    assert.equal(host.querySelector('[data-development] [role="alert"]') !== null, true)
    const button = knap(host, 'fremgang')
    assert.ok(button, 'Hent igen findes')
    v.svar(() => ({ data: [], error: null }))
    const foer = v.reads.length
    await act(async () => { await klik(button); await flush(); await flush() })
    assert.ok(v.reads.length > foer, 'nyt forsøg læser igen ')
    assert.doesNotMatch(udvikling(host), /kunne ikke hentes/)
    assert.equal(knap(host, 'fremgang'), null)
  })
})

test('fejl i stævnelæsningen ses i Udvikling med Hent igen, og nyt forsøg viser stævnet', async t => {
  const v = vaert(t)
  await vis(v, async host => {
    await act(async () => { await v.laes.fetchMeetResults(athlete.id); await flush() })
    const fejl = host.querySelector('[data-analysis-read-error="staevner"]')
    assert.ok(fejl, 'fejlen står i Udvikling')
    assert.match(fejl.textContent, /Dine stævneresultater kunne ikke hentes/)
    v.svar(() => ({ data: [{ athlete_id: athlete.id, meet_date: '2026-09-20', meet_name: 'Syntetisk stævne',
      squat: 100, bench: 60, deadlift: 120, total: 280, entered_by: 'coach' }], error: null }))
    await act(async () => { await klik(knap(host, 'staevner')); await flush(); await flush() })
    assert.equal(host.querySelector('[data-analysis-read-error="staevner"]'), null)
    assert.match(host.querySelector('[data-analysis-meets]')?.textContent ?? '', /Syntetisk stævne/)
  })
})

test('godt svar giver ingen fejl og ingen Hent igen', async t => {
  const v = vaert(t)
  v.svar(() => ({ data: [], error: null }))
  await vis(v, async host => {
    await act(async () => { await v.laes.fetchFremgangLogs(athlete.id); await v.laes.fetchMeetResults(athlete.id); await flush() })
    assert.equal(host.querySelector('[data-analysis-read-error]'), null)
    assert.doesNotMatch(udvikling(host), /kunne ikke hentes/)
  })
})

// Ordre 3855 (Marc 10. dec., dom om 3627): under nyt forsøg er Hent igen deaktiveret, og Din udvikling viser
// "Henter din udvikling…" som det eneste, ikke fejlteksten ved siden af. Fejler forsøget igen, kan der trykkes igen.
test('under nyt forsøg er Hent igen deaktiveret og Din udvikling viser kun Henter, og fejl åbner knappen igen', async t => {
  const v = vaert(t)
  await vis(v, async host => {
    await act(async () => { await v.laes.fetchFremgangLogs(athlete.id); await flush() })
    assert.equal(knap(host, 'fremgang').disabled, false)
    let slip
    v.svar(() => new Promise(resolve => { slip = resolve }))
    await act(async () => { klik(knap(host, 'fremgang')); await flush() })
    assert.match(udvikling(host), /Henter din udvikling/)
    assert.doesNotMatch(udvikling(host), /kunne ikke hentes/)
    assert.equal(knap(host, 'fremgang').disabled, true, 'Hent igen er deaktiveret under nyt forsøg')
    await act(async () => { slip({ data: null, error: { message: 'syntetisk fejl' } }); await flush(); await flush() })
    assert.match(udvikling(host), /Din udvikling kunne ikke hentes/)
    assert.equal(knap(host, 'fremgang').disabled, false, 'knappen kan trykkes igen efter en ny fejl')
  })
})
