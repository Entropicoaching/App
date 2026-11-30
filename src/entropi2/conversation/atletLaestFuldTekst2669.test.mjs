// Ordre 2669: coachens korte besked, der står med hele teksten i atletens samtale, er læst uden tryk på linjen.
// Den rigtige createEntryFactory, ConversationEntrys indpakning og de rigtige adaptere kører mod en syntetisk database; kun React er stubbet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { createConversation } from './conversationController.mjs'
import { laesFuldTekst, visesHelt, FULD_TEKST, medFuldTekstLaesning } from './atletLaestFuldTekst.mjs'
import { unreadSummary } from './unreadHost.mjs'

const react = 'data:text/javascript,' + encodeURIComponent(`
  export const createElement = () => { throw Error('Unexpected React render') }
  export const useEffect = createElement, useRef = createElement,
    useMemo = createElement, useState = createElement
`)
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && context.parentURL === new URL('ConversationEntry.mjs', import.meta.url).href)
    return { url: react, shortCircuit: true }
  return next(specifier, context)
} })
const { createEntryFactory } = await import('./ConversationEntry.mjs')
hooks.deregister()

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)) }
const KORT = 'Hej og velkommen. Hold igen med skulderen, jeg ringer i morgen.'
const LANG = 'Syntetisk lang besked. '.repeat(8)
const msg = (id, sender_role, content, extra = {}) => ({ id, athlete_id: 'athlete', sender_role, content,
  category: 'besked', created_at: `2026-11-30T1${id.length}:00:00Z`, read_at: null, read_by_coach: false, ...extra })

// Kæde-database: læser messages, delte videoer via RPC og skriver kun update på messages. Hver skrivning logges.
function database(rows) {
  const updates = []
  const query = (table, state = { filters: [] }) => {
    const chain = {
      select() { return chain }, order() { return chain },
      eq(key, value) { state.filters.push([key, value]); return chain },
      update(patch) { state.patch = patch; return chain },
      range() {
        const data = table === 'messages' ? rows.filter(row => state.filters.every(([k, v]) => row[k] === v)).map(row => ({ ...row })) : []
        return Promise.resolve({ data, error: null })
      },
      then(resolve, reject) {
        if (!state.patch) return Promise.resolve({ data: [], error: null }).then(resolve, reject)
        const hit = rows.filter(row => state.filters.every(([k, v]) => row[k] === v))
        updates.push({ table, patch: state.patch, filters: state.filters })
        for (const row of hit) Object.assign(row, state.patch)
        return Promise.resolve({ data: hit.map(row => ({ id: row.id })), error: null }).then(resolve, reject)
      },
    }
    return chain
  }
  return { updates, from: table => query(table), rpc: async () => ({ data: [], error: null }) }
}
function athleteFactory(rows, role = 'athlete') {
  const db = database(rows)
  const entry = { enabled: true, session: { user: { id: 'owner' } }, inboxDatabase: db,
    athlete: { id: 'athlete', user_id: 'owner' }, selectedAthlete: { id: 'athlete' }, athletes: [{ id: 'athlete', name: 'Testatlet' }],
    storage: () => ({ getItem: () => null, setItem() {} }) }
  const bare = createEntryFactory({ enabled: true, role, getEntry: () => entry })
  // Samme valg som ConversationEntry: kun atletens levende samtale pakkes ind.
  return { db, bare, factory: role === 'athlete' ? medFuldTekstLaesning(bare) : bare }
}

test('grænsen er visningens forhåndstekst: 120 tegn står helt, 121 afkortes', () => {
  assert.equal(FULD_TEKST, 120)
  assert.equal(visesHelt({ kind: 'message', value: msg('a', 'coach', 'x'.repeat(120)) }), true)
  assert.equal(visesHelt({ kind: 'message', value: msg('a', 'coach', 'x'.repeat(121)) }), false)
  assert.equal(visesHelt({ kind: 'message', value: msg('a', 'athlete', 'kort') }), false)
  assert.equal(visesHelt({ kind: 'video', value: { sender_role: 'coach', content: 'kort' } }), false)
})

test('atlet: coachens korte svar er læst efter indlæsning uden tryk, ulæst-tallet bliver 0', async () => {
  const rows = [msg('a1', 'athlete', 'Hej coach, jeg er ny.', { read_by_coach: true }), msg('c22', 'coach', KORT)]
  const { db, factory } = athleteFactory(rows)
  const c = factory()
  await c.refresh(); await settle()
  assert.equal(db.updates.length, 1)
  assert.deepEqual(db.updates[0].patch.read_at !== undefined, true)
  assert.deepEqual(Object.keys(db.updates[0].patch), ['read_at'])
  assert.deepEqual(db.updates[0].filters, [['athlete_id', 'athlete'], ['id', 'c22'], ['sender_role', 'coach']])
  const summary = unreadSummary(c.snapshot())
  assert.equal(summary.messages, 0)
  assert.ok(summary.readMessageIds.includes('c22'))
  c.dispose()
})

test('atlet: én skrivning, ikke ved hvert gentegn eller ny hentning', async () => {
  const rows = [msg('c22', 'coach', KORT)]
  const { db, factory } = athleteFactory(rows)
  const c = factory()
  await c.refresh(); await settle()
  rows[0].read_at = null // en ældre hentning uden read_at må ikke give en ny skrivning
  await c.refresh(); await c.refresh({ quiet: true }); await settle()
  assert.equal(db.updates.length, 1)
  c.dispose()
})

test('atlet: lang coachbesked er afkortet og kræver stadig tryk', async () => {
  const rows = [msg('c22', 'coach', LANG)]
  const { db, factory } = athleteFactory(rows)
  const c = factory()
  await c.refresh(); await settle()
  assert.equal(db.updates.length, 0)
  assert.equal(unreadSummary(c.snapshot()).messages, 1)
  c.dispose()
})

test('coach: coachens side er uændret, ingen read_at og ingen ekstra skrivning fra 2669', async () => {
  const rows = [msg('c22', 'coach', KORT, { read_by_coach: true })]
  const { db, factory } = athleteFactory(rows, 'coach')
  const c = factory()
  await c.refresh(); await settle()
  assert.equal(db.updates.length, 0)
  assert.equal(rows[0].read_at, null)
  c.dispose()
})

test('fejlet læsemarkering prøves ikke igen af sig selv', async () => {
  let calls = 0
  const rows = [msg('c22', 'coach', KORT)]
  const controller = createConversation({ enabled: true, storage: () => null, adapters: {
    scope: () => ({ role: 'athlete', ownerId: 'owner', athleteId: 'athlete' }),
    load: async () => ({ messages: rows.map(row => ({ ...row })), analyses: [] }),
    seen: async () => { calls++; throw Error('Kunne ikke markere som læst.') }, send: async () => {} } })
  laesFuldTekst(controller)
  await controller.refresh(); await settle()
  await controller.refresh(); await settle()
  assert.equal(calls, 1)
  assert.equal(unreadSummary(controller.snapshot()).messages, 1)
  controller.dispose()
})

test('fabrikken alene skriver intet; en skrivebeskyttet visning med samme fabrik giver ingen kvittering', async () => {
  const rows = [msg('c22', 'coach', KORT)]
  const { db, bare } = athleteFactory(rows)
  const c = bare()
  await c.refresh(); await settle()
  assert.equal(db.updates.length, 0)
  assert.equal(rows[0].read_at, null)
  c.dispose()
})

test('ConversationEntry giver kun atletens levende samtale indpakningen', async () => {
  const { readFile } = await import('node:fs/promises')
  const src = await readFile(new URL('./ConversationEntry.mjs', import.meta.url), 'utf8')
  assert.match(src, /role === 'athlete' \? medFuldTekstLaesning\(factory\) : factory/)
  assert.match(src, /h\(Conversation, \{.*createController: samtaleFactory/)
  assert.doesNotMatch(src.slice(src.indexOf('export function createEntryFactory'), src.indexOf('export default')), /FuldTekst/)
})
