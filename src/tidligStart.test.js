import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETE_COLUMNS } from './atletKolonner.mjs'
import { startTidligeKald, tagTidligtSvar, tidligeKaldForRolle, tidligNoegle, laesSessionFraLager, TIDLIG_MAX_ALDER_MS } from './tidligStart.js'

function fakeStorage(entries) {
  const map = new Map(Object.entries(entries))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    get length() { return map.size },
    key: (i) => Array.from(map.keys())[i] ?? null,
  }
}
const nu = 1_800_000_000_000
const lager = (extra = {}) => fakeStorage({
  'sb-proj-auth-token': JSON.stringify({ access_token: 'tok', expires_at: nu / 1000 + 3000, user: { id: 'u-1' }, ...extra }),
})

// Den egentlige vagt: adresserne skal være dem postgrest-js laver for skærmenes egne kald.
async function adresseFor(bygKald) {
  let url = null
  const rest = new PostgrestClient('http://x/rest/v1', { schema: 'public', fetch: async (u) => { url = String(u); return new Response('[]') } })
  await bygKald(rest)
  return url.replace('http://x', '')
}

test('coachens tidlige adresser er præcis dem Dashboard laver', async () => {
  const forventet = [
    await adresseFor((r) => r.from('exercise_library').select('*').order('category').order('name')),
    await adresseFor((r) => r.from('profiles').select('last_backup_at').eq('id', 'u-1').maybeSingle()),
    await adresseFor((r) => r.from('athletes').select(ATHLETE_COLUMNS).order('name')),
  ]
  assert.deepEqual(tidligeKaldForRolle('coach', 'u-1'), forventet)
})

test('atletens tidlige adresse er præcis den athlete/laesninger.js laver', async () => {
  const forventet = await adresseFor((r) => r.from('athletes').select(ATHLETE_COLUMNS).eq('user_id', 'u-1').maybeSingle())
  assert.deepEqual(tidligeKaldForRolle('athlete', 'u-1'), [forventet])
})

test('ukendt rolle eller intet bruger-id giver ingen kald', () => {
  assert.deepEqual(tidligeKaldForRolle(null, 'u-1'), [])
  assert.deepEqual(tidligeKaldForRolle('coach', null), [])
})

test('session læses fra lageret; udløbende token og korrupt lager giver ingen', () => {
  assert.deepEqual(laesSessionFraLager(lager(), nu / 1000), { brugerId: 'u-1', token: 'tok' })
  assert.equal(laesSessionFraLager(lager({ expires_at: nu / 1000 + 10 }), nu / 1000), null)
  assert.equal(laesSessionFraLager(fakeStorage({ 'sb-proj-auth-token': '{ikke json' }), nu / 1000), null)
  assert.equal(laesSessionFraLager(fakeStorage({}), nu / 1000), null)
})

test('start sender kaldene med samme token; skærmen overtager svaret én gang', async () => {
  const sendt = []
  const win = { localStorage: lager() }
  const hent = async (url, init) => { sendt.push([url, init.headers.Authorization, init.headers['Accept-Profile']]); return { ok: true, id: sendt.length } }
  startTidligeKald(win, hent, 'http://sb', 'nogle', 'coach', nu)
  assert.equal(sendt.length, 3)
  assert.ok(sendt.every((s) => s[1] === 'Bearer tok' && s[2] === 'public'))
  const url = sendt[2][0]
  const svar = await tagTidligtSvar(win, url, 'Bearer tok', nu + 500)
  assert.equal(svar.id, 3)
  assert.equal(tagTidligtSvar(win, url, 'Bearer tok', nu + 600), null)
})

test('andet token, for gammelt svar og fejlsvar giver et almindeligt kald', async () => {
  const win = { localStorage: lager() }
  startTidligeKald(win, async () => ({ ok: true }), 'http://sb', 'nogle', 'athlete', nu)
  const url = 'http://sb' + tidligeKaldForRolle('athlete', 'u-1')[0]
  assert.equal(tagTidligtSvar(win, url, 'Bearer andet', nu), null)
  assert.equal(tagTidligtSvar(win, url, 'Bearer tok', nu + TIDLIG_MAX_ALDER_MS + 1), null)
  const win2 = { localStorage: lager() }
  startTidligeKald(win2, async () => ({ ok: false }), 'http://sb', 'nogle', 'athlete', nu)
  assert.equal(await tagTidligtSvar(win2, url, 'Bearer tok', nu), null)
  const win3 = { localStorage: lager() }
  startTidligeKald(win3, async () => { throw new Error('net') }, 'http://sb', 'nogle', 'athlete', nu)
  assert.equal(await tagTidligtSvar(win3, url, 'Bearer tok', nu), null)
})

test('uden Supabase-adresse, uden session eller uden lager sker intet', () => {
  const win = { localStorage: lager() }
  startTidligeKald(win, () => assert.fail('intet kald'), '', 'nogle', 'coach', nu)
  startTidligeKald({ localStorage: fakeStorage({}) }, () => assert.fail('intet kald'), 'http://sb', 'nogle', 'coach', nu)
  assert.equal(tagTidligtSvar(null, 'u', 'a', nu), null)
  assert.equal(tagTidligtSvar({}, 'u', 'a', nu), null)
  assert.equal(tidligNoegle('u', 'a'), 'a u')
})
