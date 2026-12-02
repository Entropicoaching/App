// ORDRE 2820: atleten henter sit eget delte klip gennem videolageret. Hermetisk: opdigtet Supabase og R2 i hukommelsen.
// Atleten ser ikke video_analyses direkte; workeren spørger may_play_my_video_v1 med atletens eget token.
import test from 'node:test'
import assert from 'node:assert/strict'
import { handleVideolager } from './worker.js'

const ATHLETE = '11111111-1111-4111-8111-111111111111'
const ANALYSIS = '33333333-3333-4333-8333-333333333333'
const KEY = `${ATHLETE}/${ANALYSIS}.mp4`
const MINE = 'token-for-opdigtet-atlet-1234567890'
const OTHER = 'token-for-opdigtet-anden-1234567890'

function setup({ rpc = 'findes', coachRows = false } = {}) {
  const calls = []
  const store = new Map([[KEY, new Uint8Array([1, 2, 3])]])
  const env = { SUPABASE_URL: 'https://supabase.test', SUPABASE_PUBLISHABLE_KEY: 'offentlig', ALLOWED_ORIGINS: 'https://app.test',
    VIDEO: { async head(key) { return store.has(key) ? { size: 3 } : null } } }
  const fetchFn = async (url, init) => {
    const token = init.headers.authorization.replace('Bearer ', '')
    const path = new URL(url).pathname
    calls.push({ path, method: init.method || 'GET', body: init.body })
    const reply = (status, data) => new Response(JSON.stringify(data), { status })
    if (path === '/rest/v1/video_analyses') return reply(200, coachRows ? [{ id: 'r1' }] : [])
    if (path === '/rest/v1/coach_week_videos') return reply(200, [])
    if (path === '/rest/v1/rpc/may_play_my_video_v1') {
      if (rpc === 'mangler') return reply(404, { code: 'PGRST202' })
      return reply(200, token === MINE && JSON.parse(init.body).p_video_path === KEY)
    }
    return reply(404, {})
  }
  const call = token => handleVideolager(new Request('https://videolager.test/download-url', { method: 'POST',
    headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ video_path: KEY }) }), env, { fetchFn })
  return { call, calls }
}

test('ordre 2820: atleten får en kort adresse til sit eget delte klip', async () => {
  const { call, calls } = setup()
  const res = await call(MINE)
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.match(data.url, /\/blob\//)
  const rpc = calls.find(c => c.path === '/rest/v1/rpc/may_play_my_video_v1')
  assert.equal(rpc.method, 'POST')
  assert.deepEqual(JSON.parse(rpc.body), { p_video_path: KEY })
})

test('ordre 2820: en anden atlet nægtes', async () => {
  const { call } = setup()
  assert.equal((await call(OTHER)).status, 404)
})

test('ordre 2820: før migrationen (funktionen mangler) er svaret det samme som i dag', async () => {
  const { call } = setup({ rpc: 'mangler' })
  assert.equal((await call(MINE)).status, 404)
})

test('ordre 2820: coachens vej spørger ikke funktionen', async () => {
  const { call, calls } = setup({ coachRows: true })
  assert.equal((await call(OTHER)).status, 200)
  assert.equal(calls.some(c => c.path.startsWith('/rest/v1/rpc/')), false)
})
