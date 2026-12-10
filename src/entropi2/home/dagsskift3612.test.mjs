import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { mount } from '../../athlete/trainingFullscreenFake.mjs'
import { manualClock } from '../tracking/hurtig/testFixtures.mjs'

// Ordre 3612 (3578 TJEK fund 3 og 4): fast ur, syntetiske data, ingen server.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier)) return {
      url: new URL('../../appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true }
    if (specifier === 'react') return { url: new URL('../../athlete/trainingFullscreenFake.mjs', import.meta.url).href, shortCircuit: true }
    if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
      const url = new URL(specifier + '.js', context.parentURL)
      if (existsSync(url)) return { url: url.href, shortCircuit: true }
    }
    return next(specifier, context)
  },
})
const { default: QuickLogs } = await import('./QuickLogs.mjs')
const { useParathedUdkast } = await import('../../athlete/useParathedUdkast.js')
hooks.deregister()

function fastUr(t, startIso) {
  const RealDate = globalThis.Date, RealSet = globalThis.setInterval, RealClear = globalThis.clearInterval
  const ur = { iso: startIso, ticks: [] }
  globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [ur.iso])) } static now() { return new RealDate(ur.iso).getTime() } }
  globalThis.setInterval = fn => { ur.ticks.push(fn); return ur.ticks.length }
  globalThis.clearInterval = () => {}
  const lager = new Map()
  globalThis.localStorage = { getItem: k => lager.get(k) ?? null, setItem: (k, v) => lager.set(k, String(v)), removeItem: k => lager.delete(k) }
  t.after(() => { globalThis.Date = RealDate; globalThis.setInterval = RealSet; globalThis.clearInterval = RealClear; delete globalThis.localStorage })
  ur.lager = lager
  return ur
}

test('F3: udkast startet foer midnat foelger med over i den nye dag', t => {
  const ur = fastUr(t, '2026-11-04T22:30:00Z') // 23:30 dansk tid
  const p = { athlete: { id: 'synthetic-athlete' }, lastReadiness: null,
    readinessInput: { sleep: '7', energy: '3', motivation: null, stress: null, soreness: null, soreZones: [] } }
  p.setReadinessInput = v => { p.readinessInput = typeof v === 'function' ? v(p.readinessInput) : v }
  const view = mount(props => { useParathedUdkast(props); return { type: 'div', props: {}, children: [] } }, p)
  assert.deepEqual([...ur.lager.keys()], ['entropi_readiness_draft:synthetic-athlete:2026-11-04'])
  ur.iso = '2026-11-04T23:30:00Z' // 00:30 dansk tid, ny dag
  for (const tick of ur.ticks) tick()
  view.render()
  assert.deepEqual([...ur.lager.keys()], ['entropi_readiness_draft:synthetic-athlete:2026-11-05'])
  view.unmount()
})

test('F4: dagsskift med aaben dagsform lukker formularen med én dansk besked', async t => {
  fastUr(t, '2026-11-04T22:30:00Z')
  const time = manualClock()
  const p = { quickClock: time.clock, enabled: true, athlete: { id: 'synthetic-athlete' }, today: '2026-11-04',
    getNow: () => new Date(), weightInput: '', weightLogs: [], readinessLog: null,
    readinessInput: { sleep: '7', energy: 3, motivation: 3, stress: 3, soreness: 3, soreZones: [] },
    trackingData: { status: 'ready', complete: true, athleteId: 'synthetic-athlete', today: '2026-11-04', readinessRows: [] },
    saveReadiness: async () => {}, setReadinessInput() {}, logWeight: async () => {}, setWeightInput() {} }
  const view = mount(QuickLogs, p)
  const btn = view.nodes(n => n.type === 'button' && n.children.includes('Dagsform'))[0]
  btn.props.onClick({ currentTarget: { focus() {} } }); view.render()
  assert.ok(view.nodes(n => n.type === 'form').length > 0)
  p.today = '2026-11-05'; p.trackingData = { ...p.trackingData, today: '2026-11-05' }
  view.render(); view.render()
  assert.equal(view.nodes(n => n.type === 'form').length, 0)
  assert.doesNotMatch(view.text(), /Henter dine registreringer/)
  assert.equal(view.nodes(n => n.props.role === 'alert').length, 1)
  assert.match(view.text(), /Dagen er skiftet\. Åbn dagens log igen\. Intet blev sendt\./)
  view.unmount()
})
