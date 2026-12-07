import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { installCoachTabsFixture, service, baseProps } from './dashboard/coachTabsFixture.mjs'

// Ordre 3075.
// Samme opsætning som coachProfilStyrke1884.test.js; den rigtige ProfilHoved.jsx køres, kun databasegrænsen er fast.
installCoachTabsFixture({ realReact: true })
const hooks = new URL('./profilStyrkeHooks1884.mjs', import.meta.url).href
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react' && context.parentURL?.endsWith('/dashboard/ProfilHoved.jsx')) return { url: hooks, shortCircuit: true }
    return next(specifier, context)
  },
})
const { default: Profil } = await import('./dashboard/ProfilHoved.jsx')

const tick = () => new Promise(resolve => setImmediate(resolve))
const text = n => Array.isArray(n) ? n.map(text).join(' ') : n == null || typeof n === 'boolean' ? '' : typeof n === 'object' ? text(n.props?.children) : String(n)
async function tegn(p) {
  const r = { slots: {}, idx: 0, effects: [], dirty: false }
  globalThis[Symbol.for('PROFIL-STYRKE-1884.runtime')] = r
  let tree
  for (let i = 0; i < 8; i++) {
    r.idx = 0; r.dirty = false
    tree = Profil(p)
    const effects = r.effects.splice(0); effects.forEach(run => run())
    await tick()
    if (!r.dirty && !effects.length) break
  }
  return text(tree)
}
const opsaet = (...svar) => { service.calls.length = 0; service.responses = [...svar] }
const kø = { state: 'open', remainingCount: 3, currentOpen: true }
const opgave = { color: '#d8a24a', label: 'Check-in', summary: 'Synlig koetekst 3075' }

// Ordre 3075: køteksten og køtælleren vises kun, når profilen er åbnet fra køen (begge kontekster findes).
const tegnMed = async (extra) => { opsaet({ data: [], error: null }); return tegn({ ...baseProps(), a: { id: 'k1', name: 'Atlet K', email: 'k@example.test', user_id: null }, ...extra }) }

test('åbnet uden priorityContext (check-in-linjen): ingen køtekst', async () => {
  const ud = await tegnMed({ priorityQueueContext: null, profilePriorityContext: null })
  assert.ok(!/Aktuel opgave|Synlig koetekst 3075|tilbage/.test(ud))
})

test('kun den ene kontekst: ingen køtekst', async () => {
  assert.ok(!/Aktuel opgave|tilbage/.test(await tegnMed({ priorityQueueContext: kø, profilePriorityContext: null })))
  assert.ok(!/Aktuel opgave|tilbage/.test(await tegnMed({ priorityQueueContext: null, profilePriorityContext: opgave })))
})

test('åbnet fra køen (begge kontekster): køteksten som før', async () => {
  const ud = await tegnMed({ priorityQueueContext: kø, profilePriorityContext: opgave })
  assert.ok(/Aktuel opgave/.test(ud) && /Synlig koetekst 3075/.test(ud) && /3 opgaver tilbage efter denne/.test(ud))
})
