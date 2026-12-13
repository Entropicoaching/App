import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { mountConversation } from './ConversationView.mjs'

class Element {
  constructor(tag, ownerDocument) {
    Object.assign(this, { tagName: tag, ownerDocument, style: {}, dataset: {}, attributes: {}, children: [], events: new Map(), value: '', _text: '', disabled: false })
  }
  set textContent(value) { this._text = String(value); this.children = [] }
  get textContent() { return this._text + this.children.map(n => n.textContent).join(' ') }
  append(...children) { this.children.push(...children) }
  replaceChildren(...children) { this._text = ''; this.children = children }
  setAttribute(key, value) { this.attributes[key] = String(value) }
  addEventListener(type, fn) { this.events.set(type, fn) }
}
const find = (el, tag) => [...(el.tagName === tag ? [el] : []), ...el.children.flatMap(n => find(n, tag))]
const clip = (id, created_at, load_kg, reps_count) => ({ id, athlete_id: 'synthetic', status: 'shared', lift: 'squat',
  created_at, shared_at: created_at, load_kg, reps_count })

test('Vælg video bruger videoLabels: to klip samme øvelse og dag får forskellige tekster', async () => {
  const doc = { createElement: tag => new Element(tag, doc) }, root = doc.createElement('root')
  const analyses = [clip('v1', '2026-12-13T06:52:00Z', 80, 3), clip('v2', '2026-12-13T09:15:00Z', 100, 2),
    clip('v3', '2026-12-13T09:15:00Z', 100, 2)]
  const controller = createConversation({ enabled: true, storage: () => null, adapters: {
    scope: () => ({ role: 'coach', athleteId: 'synthetic', ownerId: 'synthetic-owner' }),
    load: async () => ({ messages: [], analyses }), seen: async () => {} } })
  const dispose = mountConversation(root, controller, { enabled: true, now: () => new Date('2026-12-13T12:00:00Z') })
  await controller.refresh?.()
  await new Promise(resolve => setTimeout(resolve, 20))
  const select = find(root, 'select').find(s => s.attributes['aria-label'] === 'Video til tidsfeedback')
  const texts = select.children.map(o => o.textContent).filter(t => t !== 'Vælg video')
  dispose?.()
  assert.equal(texts.length, 3)
  assert.equal(new Set(texts).size, 3)
  assert.ok(texts.every(t => /kl\. \d\d\.\d\d/.test(t)))
  assert.ok(texts.some(t => t.endsWith('(2)')))
  assert.ok(texts.some(t => t.includes('80 kg × 3')))
})
