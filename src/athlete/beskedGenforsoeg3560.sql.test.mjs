// Ordre 3560 (3181 F7): en besked, der landede, men svarede for sent, må ikke blive til to rækker, når atleten
// trykker Send igen. Prøven kører den rigtige blok fra beskederOgVaegt.jsx (mellem 3560 START og SLUT) gennem
// den rigtige PostgrestClient og runGuardedWrite mod generalprøvens messages i PGlite. Kun syntetiske personer.
// messages-politikkerne findes ikke i repoet; som i ordre 2674 lægges en åben prøvepolitik, så kun id-reglen prøves.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { PostgrestClient } from '@supabase/postgrest-js'
import { createRehearsalDb, PEOPLE, ATHLETES } from '../../scripts/generalproeve/proeveDb.mjs'
import { runGuardedWrite } from '../athleteWriteGuard.js'

const kilde = readFileSync(new URL('./beskederOgVaegt.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n')

function blok() {
  const start = kilde.indexOf('// 3560 START'), slut = kilde.indexOf('// 3560 SLUT')
  assert.ok(start >= 0 && slut > start, 'beskederOgVaegt.jsx mangler blokken 3560 START/SLUT')
  return new Function(`${kilde.slice(start, slut)}\nreturn { indsaetBesked, beskedBekraeftet }`)()
}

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
  const client = new PostgrestClient('http://proeve.local/rest/v1', { headers: { Authorization: `Bearer tok-${PEOPLE.athlete.id}` }, fetch })
  return { client, rader: () => count('messages'), timeout: () => { timeoutEfterSkrivning = true } }
}

const raekke = content => ({ athlete_id: ATHLETES.mine, sender_role: 'athlete', content, category: 'besked' })
const send = (run, fejl) => runGuardedWrite(run, error => fejl.push(error))

test('3560 PGlite: timeout efter skrivning plus Send igen giver én besked, og næste bevidste besked er en ny række', { timeout: 120000 }, async () => {
  const { indsaetBesked, beskedBekraeftet } = blok()
  const { client, rader, timeout } = await opsaet()
  const noegle = `${ATHLETES.mine}:besked`, fejl = []

  timeout()
  assert.equal(await send(() => indsaetBesked(client, noegle, raekke('Syntetisk hej')), fejl), false, 'første tryk ser fejlet ud')
  assert.equal(await rader(), 1, 'men rækken landede')
  assert.equal(await send(() => indsaetBesked(client, noegle, raekke('Syntetisk hej')), fejl), true, '23505 på id tæller som sendt')
  assert.equal(await rader(), 1, 'genforsøget giver ingen dublet')
  beskedBekraeftet(noegle)

  // Samme tekst sendt bevidst igen efter bekræftelse er en ny besked; en rettet tekst efter fejl ligeså.
  assert.equal(await send(() => indsaetBesked(client, noegle, raekke('Syntetisk hej')), fejl), true)
  assert.equal(await rader(), 2)
  timeout()
  assert.equal(await send(() => indsaetBesked(client, noegle, raekke('Syntetisk tekst')), fejl), false)
  assert.equal(await send(() => indsaetBesked(client, noegle, raekke('Syntetisk tekst rettet')), fejl), true)
  assert.equal(await rader(), 4)
})

test('3560: en anden 23505 end id tæller ikke som sendt', async () => {
  const { indsaetBesked } = blok()
  const fremmed = { code: '23505', message: 'duplicate key value violates unique constraint "andet_idx"', details: 'Key (athlete_id)=(x) already exists.' }
  const falsk = { from: () => ({ insert: async () => ({ data: null, error: fremmed }) }) }
  assert.equal((await indsaetBesked(falsk, 'n', raekke('y'))).error, fremmed)
})

test('3560 PGlite: den gamle vej uden id gav to rækker ved samme genforsøg (hullet fra F7)', { timeout: 120000 }, async () => {
  const { client, rader, timeout } = await opsaet()
  const fejl = []
  timeout()
  assert.equal(await send(() => client.from('messages').insert(raekke('Syntetisk hej')), fejl), false)
  assert.equal(await send(() => client.from('messages').insert(raekke('Syntetisk hej')), fejl), true)
  assert.equal(await rader(), 2)
})

test('3560: atletens tre beskedskrivninger går gennem indsaetBesked og bekræfter først efter ok', () => {
  for (const noegle of ['`${athlete.id}:${msgTrack}`', '`${athlete.id}:uge:${ugeNr}`', '`${athlete.id}:kvittering:${analysis.id}`']) {
    assert.ok(kilde.includes(`const noegle = ${noegle}`), noegle)
  }
  assert.equal(kilde.match(/indsaetBesked\(supabase, noegle, \{ athlete_id: athlete\.id, sender_role: 'athlete'/g)?.length, 3)
  assert.equal(kilde.match(/beskedBekraeftet\(noegle\)/g)?.length, 3)
  assert.doesNotMatch(kilde, /\(\) => supabase\.from\('messages'\)\.insert\(\{ athlete_id: athlete\.id/)
})
