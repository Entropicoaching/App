import test from 'node:test'
import assert from 'node:assert/strict'
import { installCoachTabsFixture, service, baseProps } from './dashboard/coachTabsFixture.mjs'

// Ordre 3491: styrkevinduet bruger dansk kalenderdag (ikke UTC), og "kopieret" vises kun naar clipboard lykkes.
// Den rigtige ProfilHoved.jsx koeres; kun databasegraensen er fast. Syntetiske data.
installCoachTabsFixture({ realReact: true })
const hooks = new URL('./profilStyrkeHooks1884.mjs', import.meta.url).href
const { registerHooks } = await import('node:module')
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react' && context.parentURL?.endsWith('/dashboard/ProfilHoved.jsx')) return { url: hooks, shortCircuit: true }
    return next(specifier, context)
  },
})
const { default: Profil } = await import('./dashboard/ProfilHoved.jsx')

const tick = () => new Promise(resolve => setImmediate(resolve))
const find = (n, ok, ud = []) => {
  if (Array.isArray(n)) n.forEach(x => find(x, ok, ud))
  else if (n && typeof n === 'object') { if (ok(n)) ud.push(n); find(n.props?.children, ok, ud) }
  return ud
}
const text = n => Array.isArray(n) ? n.map(text).join(' ') : n == null || typeof n === 'boolean' ? '' : typeof n === 'object' ? text(n.props?.children) : String(n)

async function tegn(extra = {}) {
  const r = { slots: {}, idx: 0, effects: [], dirty: false }
  globalThis[Symbol.for('PROFIL-STYRKE-1884.runtime')] = r
  service.calls.length = 0; service.responses = [{ data: [], error: null }]
  const props = { ...baseProps(), a: { id: 'f1', name: 'Atlet F', email: 'f@example.test' }, ...extra }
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

test('kl. 00:30 dansk tid (22:30 UTC): vinduet regnes fra dansk dag', async () => {
  const rigtig = Date.now
  Date.now = () => Date.parse('2026-07-01T22:30:00Z') // 2026-07-02 00:30 i Danmark
  try {
    await tegn()
    const kald = service.calls.find(c => c.table === 'exercise_logs')
    const gte = kald.steps.find(s => s[0] === 'gte')
    assert.equal(gte[2], '2026-03-04') // 120 dage foer 2. juli, ikke 1. juli
  } finally { Date.now = rigtig }
})

for (const [navn, clipboard, forventet] of [
  ['clipboard lykkes', { writeText: async () => {} }, 'Atlet-ID kopieret'],
  ['clipboard afvises', { writeText: async () => { throw new Error('afvist') } }, 'Kunne ikke kopiere atlet-ID'],
  ['clipboard findes ikke', undefined, 'Kunne ikke kopiere atlet-ID'],
]) {
  test(`kopier atlet-ID: ${navn}`, async () => {
    const blink = []
    const gammel = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard }, configurable: true })
    try {
      const tree = await tegn({ showFlash: m => blink.push(m), coachTabCleanup: true })
      const knap = find(tree, n => n.type === 'button' && text(n.props.children).includes('Kopiér atlet-ID'))[0]
      assert.ok(knap, 'knap')
      await knap.props.onClick(); await tick()
      assert.deepEqual(blink, [forventet])
    } finally {
      if (gammel) Object.defineProperty(globalThis, 'navigator', gammel); else delete globalThis.navigator
    }
  })
}
