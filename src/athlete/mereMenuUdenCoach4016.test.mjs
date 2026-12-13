// Ordre 4016: atletens Mere-menu viser kun "Skift til coach-visning", når brugeren er coach.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { install, modules } from './selectionHarness.mjs'

const hooks = install()
const { Ramme } = await modules()
test.after(() => hooks.deregister())

const tekst = root => !root || typeof root !== 'object' ? String(root ?? '')
  : Array.isArray(root) ? root.map(tekst).join('') : tekst(root.props?.children)
const alle = r => !r || typeof r !== 'object' ? [] : Array.isArray(r) ? r.flatMap(alle) : [r, ...alle(r.props?.children)]
const proxyer = tree => alle(tree).filter(n => n.props?.['data-konto-proxy']).map(n => n.props['data-konto-proxy'])
const tegn = (role, extra = {}) => Ramme({ role, onRecheckRole() {}, handleRecheckRole() {}, setAccountMenuOpen() {},
  askConfirm() {}, restartOnboardingGuide() {}, ...extra })
// Harnessens roleCache-stub giver globalThis.__rolleGaet; selve opslaget i roleCache.js har egen prøve.
const medRolle = (rolle, fn) => {
  globalThis.__rolleGaet = rolle
  try { return fn() } finally { delete globalThis.__rolleGaet }
}

test('atlet uden coachrolle faar ingen Skift til coach-visning', () => {
  const tree = medRolle('athlete', () => tegn('athlete'))
  assert.deepEqual(proxyer(tree), ['guide', 'logud'])
  assert.ok(!tekst(tree).includes('Skift til coach-visning'))
})

test('ingen rollehukommelse og rolle atlet giver heller ikke punktet', () => {
  assert.ok(!proxyer(medRolle(null, () => tegn('athlete'))).includes('coach'))
})

test('coach (rolle eller rollehukommelse) faar Skift til coach-visning', () => {
  assert.ok(proxyer(medRolle('athlete', () => tegn('coach'))).includes('coach'))
  assert.ok(proxyer(medRolle('coach', () => tegn('athlete'))).includes('coach'))
  assert.ok(tekst(medRolle('coach', () => tegn('athlete', { accountMenuOpen: true }))).includes('Skift til coach-visning'))
})

test('BundNav skjuler kontopunktet, naar proxyknappen mangler', () => {
  const bund = readFileSync(new URL('./BundNav.jsx', import.meta.url), 'utf8')
  assert.match(bund, /key: 'coach', label: 'Skift til coach-visning'/)
  assert.ok(bund.includes('body:not(:has([data-konto-proxy="${p.key}"])) [data-konto-punkt="${p.key}"] { display: none; }'))
})
