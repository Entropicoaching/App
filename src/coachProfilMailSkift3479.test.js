import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { installCoachTabsFixture, service, baseProps } from './dashboard/coachTabsFixture.mjs'

// Ordre 3479: et sent svar for atlet A maa ikke vise A's mail eller besked i B's login-felt.
// Den rigtige ProfilHoved.jsx koeres; kun databasegraensen og hook-koereren er faste.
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

function udskudt() {
  let resolve
  const loefte = new Promise(r => { resolve = r })
  return { loefte, resolve }
}

async function gemOgSkift({ svar, skiftFoerSvar }) {
  service.calls.length = 0; service.responses = []
  const gemt = []
  const props = { current: { ...baseProps({ onMobilitySaved: r => gemt.push(r) }), a: atlet('a1', 'gammel.a@example.test') } }
  props.current.onMobilitySaved = r => gemt.push(r)
  const m = monter(props)
  let tree = await m.tegn()
  felt(tree).props.onChange({ target: { value: 'ny.a@example.test' } })
  const d = udskudt()
  service.responses = [() => d.loefte]
  tree = await m.tegn()
  formular(tree).props.onSubmit({ preventDefault() {} })
  await tick()
  if (skiftFoerSvar) { props.current = { ...props.current, a: atlet('b1', 'b@example.test') }; tree = await m.tegn() }
  d.resolve(svar)
  await tick(); await tick()
  tree = await m.tegn()
  return { tree, gemt }
}

test('svar for A efter skift til B: B beholder sin egen mail og ingen af A\'s besked', async () => {
  const { tree, gemt } = await gemOgSkift({ svar: { data: [{ id: 'a1', email: 'ny.a@example.test' }], error: null }, skiftFoerSvar: true })
  assert.equal(felt(tree).props.value, 'b@example.test')
  assert.ok(!text(tree).includes('Mailen er gemt'), 'A\'s besked vises ikke hos B')
  assert.deepEqual(gemt.map(r => r.id), ['a1'], 'A\'s gemte raekke gives stadig videre til kortet')
})

test('fejlsvar for A efter skift til B: ingen fejlbesked hos B', async () => {
  const { tree } = await gemOgSkift({ svar: { data: null, error: { message: 'afvist' } }, skiftFoerSvar: true })
  assert.equal(felt(tree).props.value, 'b@example.test')
  assert.ok(!text(tree).includes('ikke gemt'))
})

test('uden skift vises svaret som foer', async () => {
  const { tree } = await gemOgSkift({ svar: { data: [{ id: 'a1', email: 'ny.a@example.test' }], error: null }, skiftFoerSvar: false })
  assert.equal(felt(tree).props.value, 'ny.a@example.test')
  assert.ok(text(tree).includes('Mailen er gemt'))
})

const knap = (tree, label) => walk(tree).find(n => n.type === 'button' && text(n).includes(label))
function opsaet() {
  service.calls.length = 0; service.responses = []
  const gemt = []
  const props = { current: { ...baseProps(), a: atlet('a1', 'gammel.a@example.test') } }
  props.current.onMobilitySaved = r => gemt.push(r)
  return { props, gemt, m: monter(props) }
}
async function skrivOgSend(m, props, mail, svar) {
  let tree = await m.tegn()
  felt(tree).props.onChange({ target: { value: mail } })
  service.responses = [() => svar.loefte]
  tree = await m.tegn()
  formular(tree).props.onSubmit({ preventDefault() {} })
  await tick()
}
const skiftTil = async (m, props, a) => { props.current = { ...props.current, a }; return m.tegn() }

test('to forsinkede svar i omvendt raekkefoelge: B kan gemme mens A er undervejs, og hvert svar ramler kun sin egen atlet', async () => {
  const { props, gemt, m } = opsaet()
  const dA = udskudt(), dB = udskudt()
  await skrivOgSend(m, props, 'ny.a@example.test', dA)
  await skiftTil(m, props, atlet('b1', 'b@example.test'))
  await skrivOgSend(m, props, 'ny.b@example.test', dB)
  dB.resolve({ data: [{ id: 'b1', email: 'ny.b@example.test' }], error: null })
  await tick(); await tick()
  let tree = await m.tegn()
  assert.equal(felt(tree).props.value, 'ny.b@example.test')
  assert.ok(text(tree).includes('Mailen er gemt'))
  assert.match(knap(tree, 'Gem mail').props.disabled ? 'hang' : 'fri', /fri/, 'B\'s gem-knap hang ikke')
  dA.resolve({ data: [{ id: 'a1', email: 'ny.a@example.test' }], error: null })
  await tick(); await tick()
  tree = await m.tegn()
  assert.equal(felt(tree).props.value, 'ny.b@example.test', 'A\'s sene svar rører ikke B')
  assert.deepEqual(gemt.map(r => r.id), ['b1', 'a1'])
})

test('A til B og tilbage til A foer svaret: svaret vises hos A, gem-knappen haenger ikke', async () => {
  const { props, m } = opsaet()
  const dA = udskudt()
  await skrivOgSend(m, props, 'ny.a@example.test', dA)
  await skiftTil(m, props, atlet('b1', 'b@example.test'))
  await skiftTil(m, props, atlet('a1', 'gammel.a@example.test'))
  dA.resolve({ data: [{ id: 'a1', email: 'ny.a@example.test' }], error: null })
  await tick(); await tick()
  const tree = await m.tegn()
  assert.equal(felt(tree).props.value, 'ny.a@example.test')
  assert.ok(!knap(tree, 'Gem mail').props.disabled)
})

test('forsinket kopiering af invitation for A efter skift til B: B viser ikke "Invitation kopieret"', async () => {
  const { props, m } = opsaet()
  const clip = udskudt()
  const gammel = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: () => clip.loefte } } })
  try {
    let tree = await m.tegn()
    knap(tree, 'Kopiér invitation').props.onClick()
    await tick(); await tick()
    await skiftTil(m, props, atlet('b1', 'b@example.test'))
    clip.resolve()
    await tick(); await tick()
    tree = await m.tegn()
    assert.ok(!text(tree).includes('Invitation kopieret'))
  } finally {
    if (gammel) Object.defineProperty(globalThis, 'navigator', gammel); else delete globalThis.navigator
  }
})
