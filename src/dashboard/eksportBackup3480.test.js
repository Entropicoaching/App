import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { resetFake, writes } from '../appRev2Fakes.mjs'

// Ordre 3480: fejlet sikkerhedskopi stemples ikke som lykkedes; sæt efter midnat hører til dansk kalenderdag.
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier) || specifier.endsWith('/progressionState.js')) {
    return { url: new URL('../appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true }
  }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavAtletHandlinger } = await import('./atletHandlinger.js')

function setup(extra = {}) {
  const calls = { flash: [], last: [], busy: [], downloads: [] }
  globalThis.document = { createElement: () => ({ click() { calls.downloads.push(1) } }) }
  URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {}
  const h = lavAtletHandlinger({ session: { user: { id: 'u' } }, exerciseLibrary: [],
    setExportingBackup: v => calls.busy.push(v), setExportingTraening() {}, setLastBackup: v => calls.last.push(v),
    showFlash: (m, k) => calls.flash.push([m, k]), ...extra })
  return { h, calls }
}
const stempler = () => writes.filter(w => w.table === 'profiles')

test('fejlet hentning: ingen last_backup_at, ingen download, coachen ser fejlen', async () => {
  resetFake({ data: null, error: { code: '500', message: 'synthetic' } })
  const { h, calls } = setup()
  await h.exportBackup()
  assert.equal(stempler().length, 0)
  assert.deepEqual(calls.last, [])
  assert.equal(calls.downloads.length, 0)
  assert.equal(calls.flash.length, 1)
  assert.equal(calls.flash[0][1], 'error')
  assert.deepEqual(calls.busy, [true, false])
})

test('lykkedes: download, last_backup_at skrives og vises', async () => {
  resetFake({ data: [], error: null })
  const { h, calls } = setup()
  await h.exportBackup()
  assert.equal(stempler().length, 1)
  assert.equal(calls.last.length, 1)
  assert.equal(calls.downloads.length, 1)
  assert.equal(calls.flash.length, 0)
})

test('fejlet last_backup_at-skrivning: coachen ser fejlen, tidspunktet vises ikke, knappen frigives', async () => {
  resetFake((table, kind) => kind === 'update' ? { data: null, error: { code: '500', message: 'synthetic' } } : { data: [], error: null })
  const { h, calls } = setup()
  await h.exportBackup()
  assert.equal(stempler().length, 1)
  assert.deepEqual(calls.last, [])
  assert.equal(calls.downloads.length, 1)
  assert.equal(calls.flash.length, 1)
  assert.equal(calls.flash[0][1], 'error')
  assert.match(calls.flash[0][0], /tidspunktet blev ikke gemt/)
  assert.deepEqual(calls.busy, [true, false])
})

test('sæt logget kl. 23:30 UTC (efter midnat dansk tid) lander paa dansk dag', async () => {
  resetFake({ data: [{ logged_at: '2026-12-05T23:30:00Z', exercise_id: 'e', set_number: 1, exercises: { session_id: 's', name: 'X', sessions: {} } }], error: null })
  let json = ''
  const { h } = setup()
  globalThis.Blob = class { constructor(parts) { json += parts.join('') } }
  await h.exportTraeningsdata()
  const out = JSON.parse(json)
  assert.equal(out.athletes[0].sessions[0].date, '2026-12-06')
})
