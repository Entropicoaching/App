import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { draftKey, loadDraft } from './weeklyDraft.mjs'
import { createHost, descendants, memoryStorage } from './syntheticReact.mjs'

register('./syntheticReactLoader.mjs', import.meta.url)
const { default: WeeklyCheckIn } = await import('./WeeklyCheckIn.mjs')
const scope = { enabled: true, athleteId: 'synthetic-athlete-a', weekStart: '2026-11-02' }
const setup = () => createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage() })
const group = (host, name) => descendants(host.tree).find(node => node.props.role === 'radiogroup' && node.props.name === name)
const tap = (host, name, value) => {
  group(host, name).children.find(node => node.props['aria-label'].endsWith(` ${value}`)).props.onClick()
  host.render()
}
const pressed = (host, name) => group(host, name).children.filter(node => node.props['aria-pressed']).map(node => node.children[0])

test('energi, stress og smerte er knaprækker, ikke rullelister', () => {
  const host = setup()
  assert.equal(descendants(host.tree).filter(node => node.type === 'select').length, 0)
  assert.deepEqual(['energy', 'stress', 'pain'].map(name => group(host, name).children.length), [5, 5, 11])
  for (const name of ['energy', 'stress', 'pain']) {
    assert.ok(group(host, name).children.every(node => node.type === 'button' && node.props.style.minHeight >= 44))
    assert.deepEqual(pressed(host, name), [])
  }
})

test('tryk på 4 sætter energy 4, tryk igen sætter null, og kladden gemmes som før', () => {
  const storage = memoryStorage()
  const host = createHost(WeeklyCheckIn, { ...scope, storage })
  tap(host, 'energy', 4)
  assert.deepEqual(pressed(host, 'energy'), ['4'])
  assert.equal(group(host, 'energy').props.value, '4')
  tap(host, 'energy', 4)
  assert.deepEqual(pressed(host, 'energy'), [])
  assert.equal(group(host, 'energy').props.value, '')
  tap(host, 'energy', 4)
  tap(host, 'pain', 0)
  assert.deepEqual(pressed(host, 'pain'), ['0'])
  descendants(host.tree).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  host.render()
  const saved = loadDraft(draftKey(scope.athleteId, scope.weekStart), storage)
  assert.equal(saved.draft.energy, '4')
  assert.equal(saved.draft.pain, '0')
  assert.equal(saved.draft.stress, '')
})
