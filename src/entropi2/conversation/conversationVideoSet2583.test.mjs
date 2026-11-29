// Ordre 2583: samtalens videorække viser løft, kg, reps og RPE som egen linje. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { mountConversation } from './ConversationView.mjs'
import { videoSetLine } from './conversationModel.mjs'

class Element {
  constructor(tagName, ownerDocument) { Object.assign(this, { tagName, ownerDocument, style: {}, dataset: {}, attributes: {}, children: [], events: new Map(), value: '', _text: '' }) }
  set textContent(value) { this._text = String(value); this.children = [] }
  get textContent() { return this._text + this.children.map(n => n.textContent).join(' ') }
  append(...children) { this.children.push(...children) }
  replaceChildren(...children) { this._text = ''; this.children = children }
  setAttribute(key, value) { this.attributes[key] = String(value) }
  addEventListener(type, fn) { this.events.set(type, fn) }
}
const all = (el, test) => [...(test(el) ? [el] : []), ...el.children.flatMap(n => all(n, test))]
const scope = role => ({ enabled: true, role, ownerId: 'synthetic-owner', athleteId: 'synthetic', athleteUserId: 'synthetic-owner' })

async function lines(role, video) {
  const doc = { createElement: tag => new Element(tag, doc) }, root = doc.createElement('root')
  const controller = createConversation({ enabled: true, storage: () => null, adapters: {
    scope: () => scope(role),
    load: async () => ({ messages: [], analyses: [{ id: 'video', athlete_id: 'synthetic', status: 'draft', source_mode: 'athlete_submission', created_at: '2026-11-04T11:00:00Z', ...video }] }),
    seen: async item => item.value, open: () => {} } })
  const dispose = mountConversation(root, controller, { enabled: true, now: () => new Date('2026-11-04T12:00:00Z') })
  await controller.refresh()
  const found = all(root, n => n.dataset?.videoSet !== undefined && n.tagName === 'p').map(n => n.textContent)
  dispose()
  return found
}

test('videoSetLine: alle felter, uden RPE, uden løft, uden noget', () => {
  assert.equal(videoSetLine({ lift: 'squat', load_kg: 140, reps_count: 3, rpe: 8 }), 'Squat · 140 kg × 3 · RPE 8')
  assert.equal(videoSetLine({ lift: 'bench', load_kg: 92.5, reps_count: 5 }), 'Bænkpres · 92,5 kg × 5')
  assert.equal(videoSetLine({ load_kg: 140, reps_count: 3, rpe: 8.5 }), '140 kg × 3 · RPE 8,5')
  assert.equal(videoSetLine({ lift: 'deadlift', rpe: 0 }), 'Dødløft · RPE 0')
  assert.equal(videoSetLine({ lift: 'ukendt', load_kg: null, reps_count: 0, rpe: 11 }), '')
  assert.equal(videoSetLine({}), '')
  assert.equal(videoSetLine(null), '')
})

test('Samtalens videorække: linjen står én gang, og intet element uden felter', async () => {
  assert.deepEqual(await lines('coach', { lift: 'squat', load_kg: 140, reps_count: 3, rpe: 8 }), ['Squat · 140 kg × 3 · RPE 8'])
  assert.deepEqual(await lines('athlete', { lift: 'squat', load_kg: 140, reps_count: 3 }), ['Squat · 140 kg × 3'])
  assert.deepEqual(await lines('coach', { load_kg: 140, reps_count: 3, rpe: 8 }), ['140 kg × 3 · RPE 8'])
  assert.deepEqual(await lines('coach', {}), [])
})
