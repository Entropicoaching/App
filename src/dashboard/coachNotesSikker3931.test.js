import test from 'node:test'
import assert from 'node:assert/strict'
import { createCoachNoteSaver } from './coachNotes.mjs'
import { load, mount, nodes, text, client, results } from './coachNotesHarness.mjs'
const { default: Tab } = await load('NoterTab.jsx')
const event = { preventDefault() {} }
const find = (tree, type) => nodes(tree, n => n.type === type)[0]

test('manglende athletes.notes: skrivefejl skjuler notefeltet stille, med højst én console.warn', async () => {
  const warns = [], original = console.warn
  console.warn = (...args) => warns.push(args)
  try {
    const athlete = { id: 'a', notes: null, name: 'Syntetisk' }
    const onAddNote = createCoachNoteSaver({ enabled: true, athlete, coachId: 'c', client, onSaved() {} })
    const view = mount(Tab, { coachNotesEnabled: true, a: athlete, onAddNote })
    assert.match(text(view.render()), /Coachens noter/)
    find(view.render(), 'textarea').props.onChange({ target: { value: 'Ny note' } })
    results.push({ data: null, error: { code: '42703', message: 'column athletes.notes does not exist' } })
    await find(view.render(), 'form').props.onSubmit(event)
    const tree = view.render()
    assert.equal(nodes(tree, n => n.type === 'textarea').length, 0)
    assert.doesNotMatch(text(tree), /ikke gemt|Coachens noter|Genindlæs/)
    for (const error of [{ code: 'PGRST204' }, { status: 400 }]) {
      results.push({ data: null, error })
      await assert.rejects(createCoachNoteSaver({ enabled: true, athlete, coachId: 'c', client, onSaved() {} })('Ny'), { notesUnavailable: true })
    }
    assert.equal(warns.length, 1)
  } finally { console.warn = original }
})

test('række uden notes-nøglen (kolonnen findes ikke): resten af fanen tegnes uden notefelt og uden fejl', () => {
  const view = mount(Tab, { coachNotesEnabled: true, a: { id: 'a', name: 'Syntetisk' }, onAddNote() {} })
  const tree = view.render()
  assert.equal(nodes(tree, n => n.type === 'textarea').length, 0)
  assert.equal(nodes(tree, n => n.type === 'form').length, 0)
})

test('3937: uden athletes.notes viser fanen én forklarende linje i stedet for at være tom', () => {
  const view = mount(Tab, { coachNotesEnabled: true, a: { id: 'a', name: 'Syntetisk' }, onAddNote() {} })
  const tree = view.render()
  assert.match(text(tree), /Noter er ikke klar endnu/)
  assert.equal(nodes(tree, n => n.type === 'textarea').length, 0)
})
