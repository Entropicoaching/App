import test from 'node:test'
import assert from 'node:assert/strict'
import { installCoachTabsFixture, service, baseProps } from './dashboard/coachTabsFixture.mjs'

// Ordre 2589: profilens hovedmaerke skal sige "Ferie til d/m" (som forsiden og sidemenuen), ikke bare "Ferie".
// Den rigtige ProfilHoved.jsx koeres; kun databasegraensen er fast.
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
const text = n => Array.isArray(n) ? n.map(text).join(' ') : n == null || typeof n === 'boolean' ? '' : typeof n === 'object' ? text(n.props?.children) : String(n)

async function tegn(a) {
  const r = { slots: {}, idx: 0, effects: [], dirty: false }
  globalThis[Symbol.for('PROFIL-STYRKE-1884.runtime')] = r
  service.calls.length = 0; service.responses = [{ data: [], error: null }]
  const props = { ...baseProps(), a: { id: 'f1', name: 'Atlet F', email: 'f@example.test', ...a } }
  let tree
  for (let i = 0; i < 8; i++) {
    r.idx = 0; r.dirty = false
    tree = Profil(props)
    const effects = r.effects.splice(0); effects.forEach(run => run())
    await tick()
    if (!r.dirty && !effects.length) break
  }
  return text(tree)
}
const dagForude = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)

test('ferie med slutdato: hovedmaerket siger Ferie til d/m', async () => {
  const til = dagForude(10)
  const d = new Date(til + 'T12:00:00')
  const html = await tegn({ status: 'ferie', vacation_until: til })
  assert.ok(html.includes(`Ferie til ${d.getDate()}/${d.getMonth() + 1}`), html)
})

test('ferie uden slutdato: hovedmaerket siger kun Ferie', async () => {
  const html = await tegn({ status: 'ferie', vacation_until: null })
  assert.ok(html.includes('Ferie'))
  assert.ok(!html.includes('Ferie til'))
})

test('aktiv atlet: uaendret statusmaerke', async () => {
  const html = await tegn({ status: 'active' })
  assert.ok(html.includes('Aktiv'))
  assert.ok(!html.includes('Ferie'))
})

test('afsluttet ferie (slutdato i fortiden): ikke Ferie til', async () => {
  const html = await tegn({ status: 'ferie', vacation_until: '2020-01-02' })
  assert.ok(!html.includes('Ferie til'))
})
