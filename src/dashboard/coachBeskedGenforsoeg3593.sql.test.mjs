// Ordre 3593 (efter 3560): coachens besked, der landede, men svarede for sent, må ikke blive til to rækker, når
// coachen trykker Send igen. Prøven kører de tre rigtige coachveje (indbakkeHandlinger.js sendCoachMessage,
// coachTemplateMessages.mjs createCoachTemplateSender og checkinSvar.mjs sendCheckinReply) gennem den rigtige
// PostgrestClient mod generalprøvens messages i PGlite. Kun syntetiske personer.
// messages-politikkerne findes ikke i repoet; som i 3560 lægges en åben prøvepolitik, så kun id-reglen prøves.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { PGlite } from '@electric-sql/pglite'
import { PostgrestClient } from '@supabase/postgrest-js'
import { createRehearsalDb, PEOPLE, ATHLETES } from '../../scripts/generalproeve/proeveDb.mjs'
import { createCoachTemplateSender } from './coachTemplateMessages.mjs'
import { sendCheckinReply } from '../entropi2/checkin/checkinSvar.mjs'

const DB = Symbol.for('COACH-BESKED-3593.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("COACH-BESKED-3593.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavIndbakkeHandlinger
try { ({ lavIndbakkeHandlinger } = await import('./indbakkeHandlinger.js')) } finally { guard.deregister() }

async function opsaet() {
  const { db, rest, count } = await createRehearsalDb({ PGlite })
  await db.exec(`create policy proeve_messages_all on public.messages for all to authenticated using (true) with check (true);
    grant select, insert, update on public.messages to authenticated;`)
  let timeoutEfterSkrivning = false
  // Svaret kommer fra PgRest; er timeout slået til, lander skrivningen, men svaret når aldrig frem (som supabase.js' abort).
  const fetch = async (input, init = {}) => {
    const url = new URL(String(input))
    const headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]))
    const svar = await rest.handle({ method: init.method ?? 'GET', table: url.pathname.split('/').at(-1), params: url.searchParams,
      body: init.body ? JSON.parse(init.body) : undefined, headers })
    if (timeoutEfterSkrivning) { timeoutEfterSkrivning = false; throw new DOMException('The operation was aborted.', 'AbortError') }
    return new Response(svar.body === undefined ? null : JSON.stringify(svar.body),
      { status: svar.status, headers: { 'content-type': 'application/json', ...(svar.headers ?? {}) } })
  }
  const client = new PostgrestClient('http://proeve.local/rest/v1', { headers: { Authorization: `Bearer tok-${PEOPLE.coach.id}` }, fetch })
  return { client, rader: () => count('messages'), timeout: () => { timeoutEfterSkrivning = true } }
}

const lykkes = async fn => { try { return (await fn()) !== false } catch { return false } }

function indbakke(client, input, track = 'besked') {
  globalThis[DB] = client
  const fejl = []
  const h = lavIndbakkeHandlinger({
    athletes: [{ id: ATHLETES.mine }], coachMsgTrack: track, fetchLatestMessages: async () => {}, fetchMessages: async () => {},
    messageInput: input, messageThreadAthleteRef: { current: ATHLETES.mine }, selectedAthlete: { id: ATHLETES.mine },
    sendingMessage: false, session: { user: { id: PEOPLE.coach.id } }, setMessageInput: () => {},
    setMessageSendError: value => { if (value) fejl.push(value) }, setSendingMessage: () => {},
  })
  return { send: options => h.sendCoachMessage(options), fejl }
}

test('3593 PGlite: indbakkens Send efter timeout giver én række, også med bekræftelse', { timeout: 120000 }, async () => {
  const { client, rader, timeout } = await opsaet()
  timeout()
  const a = indbakke(client, 'Syntetisk coachsvar')
  await a.send()
  assert.equal(a.fejl.length, 1, 'første tryk ser fejlet ud')
  assert.equal(await rader(), 1, 'men rækken landede')
  const b = indbakke(client, 'Syntetisk coachsvar')
  await b.send()
  assert.deepEqual(b.fejl, [], '23505 på id tæller som sendt')
  assert.equal(await rader(), 1, 'genforsøget giver ingen dublet')

  // Gem og næste (confirmed) efter timeout: genforsøget bekræftes uden dublet.
  timeout()
  assert.notEqual(await indbakke(client, 'Syntetisk anden').send({ confirmed: true }), true)
  assert.equal(await rader(), 2)
  assert.equal(await indbakke(client, 'Syntetisk anden').send({ confirmed: true }), true)
  assert.equal(await rader(), 2)

  // Bevidst samme tekst igen efter bekræftelse er en ny besked; rettet tekst efter fejl ligeså.
  await indbakke(client, 'Syntetisk anden').send()
  assert.equal(await rader(), 3)
  timeout()
  await indbakke(client, 'Syntetisk tekst').send()
  await indbakke(client, 'Syntetisk tekst rettet').send()
  assert.equal(await rader(), 5)
})

test('3593 PGlite: skabelonbesked efter timeout giver én række', { timeout: 120000 }, async () => {
  const { client, rader, timeout } = await opsaet()
  const send = createCoachTemplateSender({ enabled: true, database: client,
    getScope: () => ({ enabled: true, coachId: PEOPLE.coach.id, athletes: [{ id: ATHLETES.mine }] }) })
  const besked = { coachId: PEOPLE.coach.id, athleteId: ATHLETES.mine, text: 'Syntetisk skabelon' }
  timeout()
  assert.equal(await lykkes(() => send(besked)), false, 'første tryk ser fejlet ud')
  assert.equal(await rader(), 1)
  assert.equal(await lykkes(() => send(besked)), true, '23505 på id tæller som sendt')
  assert.equal(await rader(), 1)
  assert.equal(await lykkes(() => send(besked)), true, 'bevidst ny besked efter bekræftelse')
  assert.equal(await rader(), 2)
})

test('3593 PGlite: svar på check-in efter timeout giver én række', { timeout: 120000 }, async () => {
  const { client, rader, timeout } = await opsaet()
  const svar = { client, athleteId: ATHLETES.mine, row: { week_start: '2026-12-07' }, text: 'Syntetisk svar' }
  timeout()
  assert.equal(await lykkes(() => sendCheckinReply(svar)), false, 'første tryk ser fejlet ud')
  assert.equal(await rader(), 1)
  assert.equal(await lykkes(() => sendCheckinReply(svar)), true, '23505 på id tæller som sendt')
  assert.equal(await rader(), 1)
  assert.equal(await lykkes(() => sendCheckinReply(svar)), true, 'bevidst nyt svar efter bekræftelse')
  assert.equal(await rader(), 2)
})

test('3593: en anden 23505 end id tæller ikke som sendt', async () => {
  const fremmed = { code: '23505', message: 'duplicate key value violates unique constraint "andet_idx"', details: 'Key (athlete_id)=(x) already exists.' }
  const falsk = { from: () => ({ insert: async () => ({ data: null, error: fremmed }) }) }
  await assert.rejects(sendCheckinReply({ client: falsk, athleteId: 'a', row: { week_start: '2026-12-07' }, text: 'x' }), e => e === fremmed)
  const send = createCoachTemplateSender({ enabled: true, database: falsk, getScope: () => ({ enabled: true, coachId: 'c', athletes: [{ id: 'a' }] }) })
  await assert.rejects(send({ coachId: 'c', athleteId: 'a', text: 'x' }), e => e === fremmed)
  globalThis[DB] = { from: () => { const q = { insert: () => q, then: (r, j) => Promise.resolve({ data: null, error: fremmed }).then(r, j) }; return q } }
  const fejl = []
  await lavIndbakkeHandlinger({ athletes: [], coachMsgTrack: 'besked', fetchLatestMessages: async () => {}, fetchMessages: async () => {},
    messageInput: 'x', messageThreadAthleteRef: { current: 'a' }, selectedAthlete: { id: 'a' }, sendingMessage: false,
    setMessageInput: () => {}, setMessageSendError: v => { if (v) fejl.push(v) }, setSendingMessage: () => {} }).sendCoachMessage()
  assert.equal(fejl.length, 1)
})
