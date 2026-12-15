// 4238: den gamle dagsliste er væk; kontrakten (spist, ret gram, blokeret, lås op) bor nu i MaaltidHandling
// med dagsmodellens snapshot og controller. Rigtige React-elementer, kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { isValidElement } from 'react'
import { setup, source, deferred } from './day.fixture.mjs'
import MaaltidHandling from './MaaltidHandling.mjs'

const nodes = node => !isValidElement(node) ? []
  : [node, ...[node.props.children].flat(Infinity).flatMap(nodes)]
const text = node => node == null || typeof node === 'boolean' ? ''
  : typeof node !== 'object' ? String(node) : [node.props.children].flat(Infinity).map(text).join(' ')
const matching = (tree, tag, label) => nodes(tree).find(n => n.type === tag && text(n).trim() === label)
const view = (model, id = 'lunch', styring) =>
  MaaltidHandling({ styring: styring ?? { snapshot: model.snapshot(), controller: model }, mealId: id })

test('synthetic view: ingen styring eller ikke-plan giver ingen handling', async () => {
  const { model } = setup(); await model.load()
  assert.equal(MaaltidHandling({ styring: null, mealId: 'lunch' }), null)
  assert.equal(MaaltidHandling({ styring: { snapshot: { ...model.snapshot(), mode: 'tracker' }, controller: model }, mealId: 'lunch' }), null)
  assert.equal(view(model, 'findes-ikke'), null)
})

test('synthetic view: editor, felter og spist-knap sender præcis måltids- og vare-id', async () => {
  const { model } = setup(); await model.load()
  const events = []
  const styring = { snapshot: model.snapshot(), controller: {
    toggleEdit: (...args) => events.push(['edit', ...args]),
    setGrams: (...args) => events.push(['grams', ...args]),
    markEaten: (...args) => events.push(['eaten', ...args]) } }
  for (const [name, id, foodIds, labels] of [
    ['Frokost <test>', 'lunch', ['rice', 'chicken', 'veg'], ['Ris', 'Kylling', 'Grøntsager']],
    ['Mellemmåltid', 'snack', ['apple'], ['Æble']],
  ]) {
    const tree = view(model, id, styring)
    assert.equal(tree.props['aria-label'], `Registrér ${name}`)
    const editor = nodes(tree).find(n => n.type === 'details')
    assert.equal(editor.props.open, false, 'Editor starter lukket: ' + name)
    const summaries = nodes(editor).filter(n => n.type === 'summary')
    assert.equal(summaries.length, 1); assert.equal(text(summaries[0]).trim(), `Ret gram: ${name}`)
    const inputs = nodes(editor).filter(n => n.type === 'input')
    assert.deepEqual(inputs.map(n => n.props['aria-label']), labels.map(label => `${name}: ${label} (g)`))
    assert.ok(inputs.every(n => n.props.type === 'text' && n.props.inputMode === 'decimal' &&
      n.props.disabled === false && typeof n.props.onChange === 'function'))
    editor.props.onToggle({ currentTarget: { open: false } })
    assert.deepEqual(events, [], 'Uændret native tilstand skifter ikke modellen')
    editor.props.onToggle({ currentTarget: { open: true } })
    assert.deepEqual(events.splice(0), [['edit', id]], 'Skift sender præcist måltids-id')
    inputs.forEach((input, index) => {
      input.props.onChange({ currentTarget: { value: '125,5' } })
      assert.deepEqual(events.splice(0), [['grams', id, foodIds[index], '125,5']], 'Decimalt gram sender præcise id')
    })
    const saves = nodes(tree).filter(n => n.type === 'button')
    assert.equal(saves.length, 1, 'Én spist-knap pr. måltid')
    assert.equal(text(saves[0]), 'Spist som planlagt')
    assert.equal(saves[0].props['aria-label'], `${name}: Spist som planlagt`)
    assert.equal(saves[0].props.type, 'button'); assert.equal(saves[0].props.disabled, false)
    saves[0].props.onClick()
    assert.deepEqual(events.splice(0), [['eaten', id]], 'Spist sender præcist måltids-id')
  }
  const tree = view(model)
  assert.ok(nodes(tree).filter(n => ['button', 'summary', 'input'].includes(n.type)).every(n => n.props.style.minHeight >= 44))
  assert.match(text(tree), /\d+ kcal · \d+ g protein · \d+ g kulhydrat · \d+ g fedt/)
})

test('synthetic view: ret gram og ét tryk kalder den rigtige model og opdaterer status', async () => {
  const f = setup(); await f.model.load()
  nodes(view(f.model)).find(n => n.type === 'details').props.onToggle({ currentTarget: { open: true } })
  assert.equal(f.model.snapshot().meals[0].editing, true)
  nodes(view(f.model)).find(n => n.type === 'input').props.onChange({ currentTarget: { value: '125,5' } })
  assert.match(text(view(f.model)), /323 kcal/)
  await matching(view(f.model), 'button', 'Spist med rettede gram').props.onClick()
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].foods[0].grams, 125.5)
  const tree = view(f.model)
  assert.equal(f.model.snapshot().eatenCount, 1)
  assert.equal(matching(tree, 'button', 'Spist med rettede gram'), undefined)
  assert.ok(matching(tree, 'p', 'Spist'))
})

test('synthetic view: igangværende gem låser knapper og felter; bekræftet fejl kan prøves igen', async () => {
  const gate = deferred(), f = setup({ saveMeal: () => gate.promise }); await f.model.load()
  const write = matching(view(f.model), 'button', 'Spist som planlagt').props.onClick()
  assert.ok(nodes(view(f.model)).filter(n => n.type === 'button' || n.type === 'input').every(n => n.props.disabled))
  assert.equal(f.model.snapshot().totals.kcal, 0)
  gate.resolve(false); await write
  assert.ok(nodes(view(f.model)).some(n => n.props.role === 'alert'))
  assert.equal(matching(view(f.model), 'button', 'Spist som planlagt').props.disabled, false)
})

test('synthetic view: ukendte værdier og manglende gemme-adapter er tydelige', async () => {
  const value = source(); value.plan.targets = {}; value.plan.meals[0].foods[0].kcal100 = null
  const { model } = setup({ value, saveMeal: undefined }); await model.load()
  const tree = view(model)
  assert.match(text(tree), /Næringsdata mangler/)
  assert.match(text(tree), /Registrering af planmåltider er ikke tilsluttet/)
  assert.equal(matching(tree, 'button', 'Spist som planlagt').props.disabled, true)
  assert.ok(!/NaN|Infinity|undefined/.test(text(tree)))
})

test('synthetic view: blokeret måltid kan kontrolleres og låses op uden at logge', async () => {
  const value = source(); value.blockedMeals = ['lunch']
  const f = setup({ value, releaseMeal: async () => { value.blockedMeals = []; return true } }); await f.model.load()
  const tree = view(f.model)
  assert.match(text(tree), /Registreringen er uafklaret eller ændret i kostloggen/)
  assert.equal(matching(tree, 'button', 'Spist som planlagt').props.disabled, true)
  assert.ok(nodes(tree).filter(n => n.type === 'input').every(n => n.props.disabled))
  await matching(tree, 'button', 'Måltidet står ikke i kostloggen – lås op').props.onClick()
  assert.equal(f.model.snapshot().meals[0].canSave, true); assert.equal(f.calls.length, 0)
})
