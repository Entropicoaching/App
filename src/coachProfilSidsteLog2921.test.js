import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { installCoachTabsFixture, service, baseProps } from './dashboard/coachTabsFixture.mjs'

// Ordre 2921: profilen viser "Login oprettet", når atleten har oprettet login.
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
const rk = (id, logged_at, skipped = false) => ({ athlete_id: id, exercise_id: 'e1', note: null, weight: 100, reps_completed: 5, logged_at, skipped, exercises: { name: 'Squat', sessions: { id: 's', athlete_comment: null, weeks: { block_name: 'B' } } } })
const props = a => ({ ...baseProps(), a: { name: 'Atlet W', email: 'w@example.test', user_id: null, ...a } })

test('Login oprettet står én gang, når user_id er sat; ikke ved atlet uden login', async () => {
  opsaet({ data: [], error: null })
  const med = await tegn(props({ id: 'w1', user_id: 'u-1' }))
  assert.equal((med.match(/Login oprettet/g) || []).length, 1)
  opsaet({ data: [], error: null })
  const uden = await tegn(props({ id: 'w1', user_id: null }))
  assert.ok(!/Login oprettet/.test(uden))
})
