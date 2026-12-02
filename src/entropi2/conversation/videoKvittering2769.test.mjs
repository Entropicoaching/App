import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { createConversationAdapters } from './conversationAdapters.mjs'
import { mountConversation } from './ConversationView.mjs'
import { athleteVideoReceiptContent } from './athleteConversation.mjs'
import { videoKvitteringTekst, videoKvitteret } from '../../athlete/videoFeedbackFollowUp.mjs'

// Ordre 2769: atleten kvitterer for coachens videosvar med ét tryk. Kun syntetiske data.
// In-memory host and backend only; actual view, controller and database adapter.
class Element {
  constructor(tagName, ownerDocument) {
    Object.assign(this, { tagName, ownerDocument, style: {}, dataset: {}, attributes: {},
      children: [], events: new Map(), value: '', _text: '', disabled: false })
  }
  set textContent(value) { this._text = String(value); this.children = [] }
  get textContent() { return this._text + this.children.map(n => n.textContent).join(' ') }
  append(...children) { this.children.push(...children) }
  replaceChildren(...children) { this._text = ''; this.children = children }
  setAttribute(key, value) { this.attributes[key] = String(value) }
  addEventListener(type, fn) { this.events.set(type, fn) }
  async click() { if (!this.disabled) return this.events.get('click')?.() }
  focus() { this.ownerDocument.focused = this }
}
const find = (el, tag) => [...(el.tagName === tag ? [el] : []), ...el.children.flatMap(n => find(n, tag))]
const button = (el, text) => {
  const rows = find(el, 'button').filter(n => n.textContent === text)
  assert.equal(rows.length, 1, text); return rows[0]
}
const field = (el, label) => [...find(el, 'input'), ...find(el, 'textarea')]
  .find(n => n.attributes['aria-label'] === label)
const type = (el, value) => { el.value = value; el.events.get('input')?.() }
const message = (id, content, role = 'coach', at = '2026-11-04T12:00:00Z') => ({
  id, content, sender_role: role, athlete_id: 'synthetic', created_at: at,
})

function fixture(role = 'athlete') {
  const doc = { createElement: tag => new Element(tag, doc) }, root = doc.createElement('root')
  let scope = { enabled: true, role, ownerId: 'synthetic-owner', athleteUserId: 'synthetic-owner',
    athleteId: 'synthetic', athletes: [{ id: 'synthetic' }] }, serial = 0, uploads = 0
  const rows = [], writes = [], reads = [], faults = {}, videos = []
  const database = {
    from(table) {
      if (table === 'video_analyses') { // Atletens "set" på videosvaret; kun registreret.
        const q = { update(patch) { writes.push(['video-seen', patch]); return q }, eq() { return q }, is() { return q }, select() { return q },
          then(resolve) { return Promise.resolve({ data: videos.map(row => ({ id: row.id })) }).then(resolve) } }
        return q
      }
      assert.equal(table, 'messages')
      const filters = []; let insert, patch
      const q = {
        select() { return q }, eq(key, value) { filters.push([key, value]); return q },
        order() { return q }, range() { return q },
        insert(row) { insert = row; return q }, update(value) { patch = value; return q },
        then(resolve, reject) {
          return Promise.resolve().then(async () => {
            if (insert) {
              writes.push(['insert', { ...insert }])
              if (faults.pending) await faults.pending
              if (faults.send) return { error: Error('synthetic send failure') }
              rows.push({ ...insert, created_at: '2026-11-04T13:00:00Z' })
              return faults.unknown ? { error: Error('synthetic lost receipt') } : { data: null }
            }
            assert.ok(filters.some(([key, value]) => key === 'athlete_id' && value === 'synthetic'))
            const data = rows.filter(row => filters.every(([key, value]) => row[key] === value))
            if (patch) {
              writes.push(['seen', filters, patch])
              if (faults.seen) return { error: Error('synthetic read receipt failure') }
              data.forEach(row => Object.assign(row, patch)); return { data: data.map(row => ({ id: row.id })) }
            }
            reads.push(filters)
            return faults.read ? { error: Error('synthetic load failure') } : { data: data.map(row => ({ ...row })) }
          }).then(resolve, reject)
        },
      }
      return q
    },
    async rpc(name) { assert.equal(name, 'get_my_shared_video_analyses_v3'); return { data: videos.map(row => ({ ...row })) } },
  }
  const adapters = createConversationAdapters({ enabled: true, database, storage: () => null,
    getScope: () => scope, openUpload: () => { uploads++; if (faults.upload) throw Error('synthetic upload failure') } })
  const controller = createConversation({ enabled: true, adapters, storage: () => null, uuid: () => `sent-${++serial}` })
  const dispose = mountConversation(root, controller, { enabled: true })
  return { root, controller, videos, rows, writes, reads, faults, dispose,
    scope: value => { scope = { ...scope, ...value } }, uploads: () => uploads }
}


const video = (feedback = {}) => ({ id: 'video-1', lift: 'squat', created_at: '2026-11-04T11:00:00Z',
  analyzed_at: '2026-11-04T11:00:00Z', athlete_feedback: feedback })

test('kvitteringstekst: løft og coachens fokus på én kort linje plus Video-id', () => {
  assert.equal(videoKvitteringTekst(video({ talesvar: { id: 't1', focus: '  Knæ ud  i bunden ' }, focus: [{ text: 'Andet' }] }), 'Squat'),
    'Forstået, jeg prøver det. Squat: Knæ ud i bunden\nVideo-id: video-1')
  assert.equal(videoKvitteringTekst(video({ focus: [{ text: '' }, { text: 'Bryst op' }] })),
    'Forstået, jeg prøver det. Squat: Bryst op\nVideo-id: video-1')
  assert.equal(videoKvitteringTekst(video({ next_set: [{ text: 'Samme vægt' }] }), 'Knæbøj'),
    'Forstået, jeg prøver det. Knæbøj: Samme vægt\nVideo-id: video-1')
  assert.equal(videoKvitteringTekst({ id: 'video-2' }), 'Forstået, jeg prøver det\nVideo-id: video-2')
  const lang = videoKvitteringTekst(video({ focus: [{ text: 'x'.repeat(300) }] })).split('\n')[0]
  assert.ok(lang.length < 180 && lang.endsWith('…'))
  assert.throws(() => videoKvitteringTekst({ id: 'ikke gyldig' }))
})

test('kvittering genkendes kun for samme video og kun fra atleten', () => {
  const content = videoKvitteringTekst(video())
  assert.equal(videoKvitteret([{ sender_role: 'athlete', content }], 'video-1'), true)
  assert.equal(videoKvitteret([{ sender_role: 'athlete', content }], 'o-1'), false)
  assert.equal(videoKvitteret([{ sender_role: 'coach', content }], 'video-1'), false)
  assert.equal(videoKvitteret([{ sender_role: 'athlete', content: 'Hej\nVideo-id: video-1' }], 'video-1'), false)
  assert.equal(videoKvitteret(null, 'video-1'), false)
})

test('atleten trykker Forstået: én almindelig besked, derefter Sendt, og knappen kommer ikke igen', async () => {
  const f = fixture(); f.videos.push(video({ talesvar: { id: 't1', focus: 'Knæ ud i bunden' } }))
  await f.controller.refresh()
  const toggle = find(f.root, 'button').find(n => n.attributes['aria-expanded'] !== undefined && /Video/.test(n.textContent))
  await toggle?.click()
  const receipt = button(f.root, 'Forstået, jeg prøver det')
  assert.equal(receipt.dataset.videoKvittering, 'klar')
  await receipt.click()
  const inserts = f.writes.filter(w => w[0] === 'insert')
  assert.equal(inserts.length, 1, JSON.stringify({ e: f.controller.snapshot().error, keys: f.controller.snapshot().thread.map(i => i.key) }))
  assert.equal(inserts[0][1].content, 'Forstået, jeg prøver det. Squat: Knæ ud i bunden\nVideo-id: video-1')
  assert.equal(inserts[0][1].sender_role, 'athlete')
  assert.ok(['besked', 'teknik'].includes(inserts[0][1].category))
  assert.equal(find(f.root, 'button').some(n => n.textContent === 'Forstået, jeg prøver det'), false)
  const sent = button(f.root, 'Sendt ✓')
  assert.equal(sent.disabled, true)
  await receipt.click(); await sent.click() // Et gammelt knapobjekt kan ikke sende igen.
  assert.equal(await f.controller.acknowledgeVideo('video:video-1'), false)
  assert.equal(f.writes.filter(w => w[0] === 'insert').length, 1)
  await f.controller.refresh() // Efter genindlæsning står der stadig Sendt.
  assert.equal(find(f.root, 'button').filter(n => n.textContent === 'Sendt ✓').length, 1)
  assert.equal(find(f.root, 'button').some(n => n.textContent === 'Forstået, jeg prøver det'), false)
  f.dispose()
})

test('coachen ser ingen kvitteringsknap, og et videoudkast uden svar kan ikke kvitteres', async () => {
  const f = fixture('coach'); f.videos.push(video({ focus: [{ text: 'Bryst op' }] }))
  await f.controller.refresh()
  assert.equal(find(f.root, 'button').some(n => /Forstået|Sendt ✓/.test(n.textContent)), false)
  f.dispose()
  assert.throws(() => athleteVideoReceiptContent([{ key: 'v', kind: 'video', value: { id: 'v1', status: 'draft' } }], 'v'))
})

test('visningen skjuler kun kvitteringens Video-id-linje; andre atletbeskeder er uændrede', async () => {
  const { messageText } = await import('./conversationModel.mjs')
  const content = videoKvitteringTekst(video({ focus: [{ text: 'Bryst op' }] }))
  assert.equal(messageText({ sender_role: 'athlete', category: 'besked', content }), 'Forstået, jeg prøver det. Squat: Bryst op')
  assert.equal(messageText({ sender_role: 'athlete', category: 'besked', content: 'Hej\nVideo-id: video-1' }), 'Hej\nVideo-id: video-1')
  assert.equal(messageText({ sender_role: 'athlete', category: 'besked', content: 'Forstået, jeg prøver det\nVideo-id: ikke gyldig' }), 'Forstået, jeg prøver det\nVideo-id: ikke gyldig')
})
