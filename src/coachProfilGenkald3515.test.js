import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { installCoachTabsFixture, service, baseProps } from './dashboard/coachTabsFixture.mjs'

// Ordre 3515: mens et kald er undervejs, maa samme atlets gem af mail eller kopiering af invitation ikke sende et nyt kald,
// heller ikke efter en rundtur A til B til A. Den rigtige ProfilHoved.jsx koeres.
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
const walk = n => Array.isArray(n) ? n.flatMap(walk) : n && typeof n === 'object' ? [n, ...walk(n.props?.children)] : []
const text = n => Array.isArray(n) ? n.map(text).join(' ') : n == null || typeof n === 'boolean' ? '' : typeof n === 'object' ? text(n.props?.children) : String(n)

function monter(props) {
  const r = { slots: {}, idx: 0, effects: [], dirty: false }
  globalThis[Symbol.for('PROFIL-STYRKE-1884.runtime')] = r
  let tree
  const tegn = async () => {
    for (let i = 0; i < 8; i++) {
      r.idx = 0; r.dirty = false
      tree = Profil(props.current)
      const effects = r.effects.splice(0); effects.forEach(run => run())
      await tick()
      if (!r.dirty && !effects.length) break
    }
    return tree
  }
  return { tegn }
}
const atlet = (id, email) => ({ id, name: `Atlet ${id}`, email, user_id: null })
const felt = tree => walk(tree).find(n => n.props?.id === 'atlet-login-mail')
const formular = tree => walk(tree).find(n => n.type === 'form' && n.props?.onSubmit)
const knap = (tree, label) => walk(tree).find(n => n.type === 'button' && text(n).includes(label))
const skiftTil = async (m, props, a) => { props.current = { ...props.current, a }; return m.tegn() }
const mailKald = () => service.calls.filter(c => c.table === 'athletes').length
function udskudt() {
  let resolve
  const loefte = new Promise(r => { resolve = r })
  return { loefte, resolve }
}
function opsaet() {
  service.calls.length = 0; service.responses = []
  const props = { current: { ...baseProps(), a: atlet('a1', 'gammel.a@example.test') } }
  return { props, m: monter(props) }
}
async function skrivOgSend(m, mail, d) {
  let tree = await m.tegn()
  felt(tree).props.onChange({ target: { value: mail } })
  service.responses = [() => d.loefte]
  tree = await m.tegn()
  formular(tree).props.onSubmit({ preventDefault() {} })
  await tick()
}

test('andet tryk paa Gem mail mens det foerste svar er undervejs sender ikke et nyt kald', async () => {
  const { m } = opsaet()
  const d = udskudt()
  await skrivOgSend(m, 'ny.a@example.test', d)
  const foer = mailKald()
  assert.ok(foer > 0, 'det foerste kald er sendt')
  const tree = await m.tegn()
  formular(tree).props.onSubmit({ preventDefault() {} })
  await tick(); await tick()
  assert.equal(mailKald(), foer, 'intet nyt kald')
  d.resolve({ data: [{ id: 'a1', email: 'ny.a@example.test' }], error: null })
  await tick(); await tick()
})

test('A til B til A mens A\'s kald er undervejs: gem paa A sender ikke et nyt kald', async () => {
  const { props, m } = opsaet()
  const d = udskudt()
  await skrivOgSend(m, 'ny.a@example.test', d)
  const foer = mailKald()
  await skiftTil(m, props, atlet('b1', 'b@example.test'))
  let tree = await skiftTil(m, props, atlet('a1', 'gammel.a@example.test'))
  felt(tree).props.onChange({ target: { value: 'tredje.a@example.test' } })
  tree = await m.tegn()
  formular(tree).props.onSubmit({ preventDefault() {} })
  await tick(); await tick()
  assert.equal(mailKald(), foer, 'intet nyt kald for A')
  d.resolve({ data: [{ id: 'a1', email: 'ny.a@example.test' }], error: null })
  await tick(); await tick()
})

test('B kan stadig gemme, mens A er undervejs', async () => {
  const { props, m } = opsaet()
  const dA = udskudt(), dB = udskudt()
  await skrivOgSend(m, 'ny.a@example.test', dA)
  const foer = mailKald()
  await skiftTil(m, props, atlet('b1', 'b@example.test'))
  await skrivOgSend(m, 'ny.b@example.test', dB)
  assert.ok(mailKald() > foer, 'B sender sit kald')
  dA.resolve({ data: [{ id: 'a1', email: 'ny.a@example.test' }], error: null })
  dB.resolve({ data: [{ id: 'b1', email: 'ny.b@example.test' }], error: null })
  await tick(); await tick()
})

test('andet tryk paa Kopier invitation mens kopieringen er undervejs kopierer ikke igen', async () => {
  const { m } = opsaet()
  const clip = udskudt()
  let kald = 0
  const gammel = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: () => { kald++; return clip.loefte } } } })
  try {
    let tree = await m.tegn()
    knap(tree, 'Kopiér invitation').props.onClick()
    await tick(); await tick()
    assert.equal(kald, 1)
    tree = await m.tegn()
    knap(tree, 'Kopiér invitation').props.onClick()
    await tick(); await tick()
    assert.equal(kald, 1, 'ingen ny kopiering undervejs')
    clip.resolve()
    await tick(); await tick()
    tree = await m.tegn()
    assert.ok(text(tree).includes('Invitation kopieret'))
    knap(tree, 'Kopiér invitation').props.onClick()
    await tick(); await tick()
    assert.equal(kald, 2, 'efter svaret kan der kopieres igen')
    clip.resolve()
  } finally {
    if (gammel) Object.defineProperty(globalThis, 'navigator', gammel); else delete globalThis.navigator
  }
})
