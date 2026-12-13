import test from 'node:test'
import assert from 'node:assert/strict'
import { installCoachTabsFixture, service, baseProps } from './coachTabsFixture.mjs'

// Ordre 4023: Supportoplysninger viser kun de foerste 8 tegn af atlet-ID med "…"; knappen kopierer hele id'et.
// Den rigtige ProfilHoved.jsx koeres. Syntetiske data.
installCoachTabsFixture({ realReact: true })
const hooks = new URL('../profilStyrkeHooks1884.mjs', import.meta.url).href
const { registerHooks } = await import('node:module')
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react' && context.parentURL?.endsWith('/dashboard/ProfilHoved.jsx')) return { url: hooks, shortCircuit: true }
    return next(specifier, context)
  },
})
const { default: Profil } = await import('./ProfilHoved.jsx')

const ID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'
const tick = () => new Promise(resolve => setImmediate(resolve))
const find = (n, ok, ud = []) => {
  if (Array.isArray(n)) n.forEach(x => find(x, ok, ud))
  else if (n && typeof n === 'object') { if (ok(n)) ud.push(n); find(n.props?.children, ok, ud) }
  return ud
}
const text = n => Array.isArray(n) ? n.map(text).join('') : n == null || typeof n === 'boolean' ? '' : typeof n === 'object' ? text(n.props?.children) : String(n)

async function tegn(extra) {
  const r = { slots: {}, idx: 0, effects: [], dirty: false }
  globalThis[Symbol.for('PROFIL-STYRKE-1884.runtime')] = r
  service.calls.length = 0; service.responses = [{ data: [], error: null }]
  const props = { ...baseProps(), a: { id: ID, name: 'Atlet F', email: 'f@example.test' }, ...extra }
  let tree
  for (let i = 0; i < 8; i++) {
    r.idx = 0; r.dirty = false
    tree = Profil(props)
    const effects = r.effects.splice(0); effects.forEach(run => run())
    await tick()
    if (!r.dirty && !effects.length) break
  }
  return tree
}

test('Supportoplysninger: 8 tegn plus "…", hele id i title, knap kopierer hele id', async () => {
  const kopieret = []
  const gammel = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async v => { kopieret.push(v) } } }, configurable: true })
  try {
    const tree = await tegn({ showFlash: () => {}, coachTabCleanup: true })
    const kort = find(tree, n => n.props && 'data-atlet-id-kort' in n.props)[0]
    assert.ok(kort, 'kort id-tekst')
    assert.equal(text(kort), '0a1b2c3d…')
    assert.equal(kort.props.title, ID)
    assert.equal(kort.props.style.whiteSpace, 'nowrap')
    assert.ok(!find(tree, n => n.type === 'div' && text(n) === ID).length, 'hele id vises ikke som tekst')
    const knap = find(tree, n => n.type === 'button' && text(n).includes('Kopiér atlet-ID'))[0]
    await knap.props.onClick(); await tick()
    assert.deepEqual(kopieret, [ID])
  } finally {
    if (gammel) Object.defineProperty(globalThis, 'navigator', gammel); else delete globalThis.navigator
  }
})
