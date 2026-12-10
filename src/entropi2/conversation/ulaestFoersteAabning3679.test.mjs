// Ordre 3679 (3644 F3): coachen åbner en samtale med 3 ulæste. Den første
// ulæst-opgørelse skal straks give Hjem besked, ellers står tallet gammelt til
// næste hentning (60 s eller fokus). Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { CONVERSATION_UNREAD_EVENT, shareUnread } from './unreadHost.mjs'

// Minimal React og tomme visninger: prøven kører effekten selv.
globalThis.__u3679 = { effects: [] }
const stub = body => 'data:text/javascript,' + encodeURIComponent(body)
const react = stub(`
  export const createElement = (...args) => args
  export const useEffect = fn => { globalThis.__u3679.effects.push(fn) }
  export const useRef = init => ({ current: init ?? {} })
  export const useState = init => [init, () => {}]
`)
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react') return { url: react, shortCircuit: true }
  if (specifier === './ConversationView.mjs') return { url: stub('export const mountConversation = () => () => {}'), shortCircuit: true }
  if (specifier === './liveRefresh.mjs') return { url: stub('export const startLiveRefresh = () => () => {}'), shortCircuit: true }
  if (specifier.endsWith('previewInitialPresentation.mjs')) return { url: stub('export const InitialConversation = () => null'), shortCircuit: true }
  return next(specifier, context)
} })
const { default: Conversation } = await import('./Conversation.mjs')
hooks.deregister()

const unreadVideo = id => ({ kind: 'video', key: `video:${id}`, value: { id }, unreadAthlete: false, unreadCoach: true })
const unreadMessage = id => ({ kind: 'message', key: `message:${id}`, value: { id }, unreadAthlete: false, unreadCoach: true })

function open(role, thread) {
  const events = []
  const target = { dispatchEvent: event => events.push([event.type, event.detail]) }
  const counts = []
  const entry = { athlete: { id: 'syntetisk-atlet' }, setUnreadMsgCount: n => counts.push(n) }
  let listener = null
  const controller = {
    subscribe(fn) { listener = fn; return () => { listener = null } },
    async refresh() {
      listener?.({ available: true, loaded: true, role, athleteId: 'syntetisk-atlet', thread })
    },
    dispose() {},
  }
  globalThis.__u3679.effects = []
  Conversation({ enabled: true, createController: () => controller,
    onUnread: (summary, previous) => shareUnread(entry, summary, previous, target) })
  const cleanups = globalThis.__u3679.effects.map(fn => fn())
  return { events, counts, close: () => cleanups.forEach(fn => fn?.()) }
}

test('3679: coachen åbner med 3 ulæste, Hjem får besked straks ved første opgørelse', async () => {
  const thread = [unreadVideo('v1'), unreadVideo('v2'), unreadMessage('m1')]
  const h = open('coach', thread)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(h.events.length, 1)
  assert.equal(h.events[0][0], CONVERSATION_UNREAD_EVENT)
  assert.equal(h.events[0][1].role, 'coach')
  assert.equal(h.events[0][1].messages + h.events[0][1].videos, 3)
  h.close()
})

test('3679: atletens prik er uændret og sender stadig ingen begivenhed', async () => {
  const thread = [1, 2, 3].map(n => ({ kind: 'message', key: `message:a${n}`, value: { id: `a${n}` }, unreadAthlete: true, unreadCoach: false }))
  const h = open('athlete', thread)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(h.counts, [3])
  assert.deepEqual(h.events, [])
  h.close()
})
