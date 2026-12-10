import test from 'node:test'
import assert from 'node:assert/strict'
import { installCoachTabsFixture, expand, text, nodes, baseProps, service } from './coachTabsFixture.mjs'
// Ordre 2813: stævneplanen ryddes kun fra skærmen, når sletningen lykkes.
installCoachTabsFixture()
const { default: Staevne } = await import('./StaevneTab.jsx')
const sletKnap = tree => nodes(tree).find(node => node.type === 'button' && text(node.children).includes('Slet plan'))
function kør(svar) {
  service.calls.length = 0; service.responses = [svar]
  const set = { plan: [], form: [], flash: [] }
  const tree = expand(Staevne(baseProps({
    meetPlan: { id: 'synthetic-plan' },
    setMeetPlan: v => set.plan.push(v), setMeetPlanForm: v => set.form.push(v),
    showFlash: (...x) => set.flash.push(x),
    askConfirm: (_msg, fn) => fn(),
  })))
  return { set, tree }
}

test('2813: stævneplanen ryddes, når sletningen lykkes', async () => {
  const { set, tree } = kør({ data: null, error: null })
  await sletKnap(tree).props.onClick()
  assert.equal(service.calls[0].table, 'meet_plans')
  assert.deepEqual(set.plan, [null])
  assert.equal(set.form.length, 1)
  assert.deepEqual(set.flash, [])
})
test('2813: stævneplanen bliver stående og fejlen vises, når sletningen returnerer error', async () => {
  const { set, tree } = kør({ data: null, error: { message: 'afvist' } })
  await sletKnap(tree).props.onClick()
  assert.deepEqual(set.plan, [])
  assert.deepEqual(set.form, [])
  assert.equal(set.flash.length, 1)
  assert.equal(set.flash[0][1], 'error')
})
