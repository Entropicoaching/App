// Ordre 3816 (plan\3795 fund 1): Gem på Profil skal gemme, og udkastet skal overleve en ny render.
// Ægte React og ReactDOM mod den syntetiske dokumentmodel; kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act, StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ProfilePage } from './ProfilePage.mjs'
import { sessionReactDocument } from '../session/sessionQuickSetReactDom.mjs'

const athlete = { id: 'fixture-athlete-3816', user_id: 'fixture-user-3816', goal: 'bulk', weight_class: 83, competition_date: '2027-03-14' }
const tick = () => new Promise(resolve => setImmediate(resolve))
// Den syntetiske model har ingen hændelsesbobling; som 2907 kaldes Reacts egne handlere på elementet.
const reactProps = node => node[Object.keys(node).find(k => k.startsWith('__reactProps'))]

async function mount(t, rows, { strict = false } = {}) {
  const doc = sessionReactDocument(), host = doc.createElement('div')
  doc.body.append(host)
  const storage = { getItem: key => rows.get(key) ?? null, setItem: (key, value) => rows.set(key, String(value)),
    removeItem: key => rows.delete(key) }
  const replacements = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true, localStorage: storage }
  const originals = Object.fromEntries(Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const root = createRoot(host)
  let bump
  function Host() {
    const [person, setPerson] = useState(athlete)
    bump = () => setPerson(p => ({ ...p }))
    return h(ProfilePage, { enabled: true, ownerId: athlete.user_id, athlete: person, onClose() {},
      client: { from() { throw new Error('ingen database i prøven') } } })
  }
  let closed = false
  const unmount = async () => {
    if (closed) return; closed = true
    await act(async () => root.unmount())
    for (const [key, value] of Object.entries(originals)) {
      if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key]
    }
  }
  t.after(unmount)
  await act(async () => { root.render(strict ? h(StrictMode, null, h(Host)) : h(Host)); await tick() })
  const field = key => host.querySelector(`[id="entropi2-profile-goal-${key}"]`)
  const type = async (key, value) => {
    const input = field(key)
    await act(async () => { reactProps(input).onChange({ target: { value } }); await tick() })
  }
  const save = async () => {
    await act(async () => { await reactProps(host.querySelector('form')).onSubmit({ preventDefault() {} }); await tick() })
    await act(async () => { await tick() })
  }
  const rerenderWithNewAthlete = async () => { await act(async () => { bump(); await tick() }) }
  return { host, field, type, save, rerenderWithNewAthlete, unmount }
}

test('3816: i StrictMode gemmer Gem vægtklasse og kropsvægtmål, og de står der efter genindlæsning', async t => {
  const rows = new Map()
  const first = await mount(t, rows, { strict: true })
  await first.type('weight_class', '93')
  await first.type('target_weight', '91,5')
  assert.equal(first.field('weight_class').value, '93', 'indtastningen nulstilles ikke')
  await first.save()
  assert.ok([...rows.values()].some(v => v.includes('93')), 'Gem skriver til enheden')
  await first.unmount()
  const again = await mount(t, rows, { strict: true })
  assert.match(again.host.textContent, /93 kg/)
  assert.match(again.host.textContent, /91,5 kg/)
})

test('3816: ny athlete-reference mens Profil er åben bevarer udkastet, og Gem virker bagefter', async t => {
  const rows = new Map()
  const page = await mount(t, rows)
  await page.type('weight_class', '105')
  await page.rerenderWithNewAthlete()
  assert.equal(page.field('weight_class').value, '105', 'udkastet overlever ny render')
  await page.type('target_weight', '100')
  await page.save()
  assert.ok([...rows.values()].some(v => v.includes('105')), 'Gem skriver efter ny reference')
  assert.match(page.host.textContent, /105 kg/)
})
