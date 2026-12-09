// Ordre 3594: coachens videosvar (createMarkerReplySender) faar klient-id, saa et svar, der landede men svarede for sent,
// ikke bliver til to raekker ved Send igen. Rigtig PostgrestClient mod generalproevens messages i PGlite; kun syntetiske personer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { PostgrestClient } from '@supabase/postgrest-js'
import { createRehearsalDb, PEOPLE, ATHLETES } from '../../scripts/generalproeve/proeveDb.mjs'
import { runGuardedWrite } from '../athleteWriteGuard.js'
import { createMarkerReplySender } from '../videoMarkerReplies.mjs'

globalThis.localStorage = { getItem: key => (key === 'vc-svar1' ? '1' : null) }
const marker = { id: 'm1', start: 3.5 }

async function opsaet() {
  const { db, rest, count } = await createRehearsalDb({ PGlite })
  await db.exec(`create policy proeve_messages_all on public.messages for all to authenticated using (true) with check (true);
    grant select, insert, update on public.messages to authenticated;`)
  let timeoutEfterSkrivning = false
  const fetch = async (input, init = {}) => {
    const url = new URL(String(input))
    const headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]))
    const svar = await rest.handle({ method: init.method ?? 'GET', table: url.pathname.split('/').at(-1), params: url.searchParams,
      body: init.body ? JSON.parse(init.body) : undefined, headers })
    if (timeoutEfterSkrivning) { timeoutEfterSkrivning = false; throw new DOMException('The operation was aborted.', 'AbortError') }
    return new Response(svar.body === undefined ? null : JSON.stringify(svar.body),
      { status: svar.status, headers: { 'content-type': 'application/json', ...(svar.headers ?? {}) } })
  }
  const client = new PostgrestClient('http://proeve.local/rest/v1', { headers: { Authorization: `Bearer tok-${PEOPLE.athlete.id}` }, fetch })
  // Som i appen bygges fabrikken paa ny hver render.
  const sender = () => createMarkerReplySender({ athleteId: ATHLETES.mine, analysisId: 'a-3594', insert: p => client.from('messages').insert(p) })
  return { sender, rader: () => count('messages'), timeout: () => { timeoutEfterSkrivning = true } }
}
const proev = async (sender, text) => {
  let ok = false
  const gik = await runGuardedWrite(async () => { ok = await sender(marker, text); return { error: ok ? null : Error('x') } }, () => {})
  return gik && ok
}

test('3594 PGlite: timeout efter skrivning plus Send igen giver ét videosvar, og næste bevidste svar er en ny række', { timeout: 120000 }, async () => {
  const { sender, rader, timeout } = await opsaet()
  timeout()
  assert.equal(await proev(sender(), 'Syntetisk svar'), false, 'første tryk ser fejlet ud')
  assert.equal(await rader(), 1, 'men rækken landede')
  assert.equal(await proev(sender(), 'Syntetisk svar'), true, '23505 på id tæller som sendt')
  assert.equal(await rader(), 1, 'genforsøget giver ingen dublet')
  assert.equal(await proev(sender(), 'Syntetisk svar'), true, 'bevidst nyt svar efter bekræftelse')
  assert.equal(await rader(), 2)
})

test('3594: en anden 23505 end id tæller ikke som sendt', async () => {
  const fremmed = { code: '23505', message: 'duplicate key value violates unique constraint "andet_idx"', details: 'Key (athlete_id)=(x) already exists.' }
  const send = createMarkerReplySender({ athleteId: 'ath1', analysisId: 'a1', insert: async () => ({ error: fremmed }) })
  await assert.rejects(() => send(marker, 'y'))
})
