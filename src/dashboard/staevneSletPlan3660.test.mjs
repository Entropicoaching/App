import test from 'node:test'
import assert from 'node:assert/strict'
import { installCoachTabsFixture, expand, text, nodes, baseProps, service } from './coachTabsFixture.mjs'
// Ordre 3660: Slet plan kraever bekraeftelse og er disabled under gem.
installCoachTabsFixture()
const { default: Staevne } = await import('./StaevneTab.jsx')
const sletKnap = tree => nodes(tree).find(node => node.type === 'button' && text(node.children).includes('Slet plan'))
function byg(extra) {
  service.calls.length = 0; service.responses = [{ data: null, error: null }]
  return expand(Staevne(baseProps({ meetPlan: { id: 'synthetic-plan' }, setMeetPlan: () => {}, setMeetPlanForm: () => {}, ...extra })))
}

test('3660: ét tryk sletter ikke, før bekræftelsen gives', async () => {
  const asked = []
  const tree = byg({ askConfirm: (msg, fn) => asked.push({ msg, fn }) })
  await sletKnap(tree).props.onClick()
  assert.equal(asked.length, 1)
  assert.equal(service.calls.length, 0)
  await asked[0].fn()
  assert.equal(service.calls[0].table, 'meet_plans')
})
test('3660: Slet plan er disabled under gem', () => {
  assert.equal(sletKnap(byg({ savingMeetPlan: true, askConfirm: () => {} })).props.disabled, true)
  assert.notEqual(sletKnap(byg({ savingMeetPlan: false, askConfirm: () => {} })).props.disabled, true)
})
