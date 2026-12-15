// Ordre 4219: u8-push laver selv sine nøgler ved første kald og gemmer dem i Vault (her en syntetisk RPC i hukommelsen).
// Miljøet vinder, den private nøgle forlader aldrig funktionen, og ingen nøgle logges. Intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHandler } from '../../../supabase/functions-udkast/u8-push/handler.mjs'
import { gyldige, lavNoegler, noeglerKilde, STANDARD_SUBJECT } from '../../../supabase/functions-udkast/u8-push/noegler.mjs'
import { importVapid, vapidAuthorization, b64urlDecode } from '../../../supabase/functions-udkast/u8-push/webPush.mjs'
import { validPublicKey } from './pushModel.mjs'

const BASE = 'https://prove-4219.supabase.test'
const env = (extra = {}) => name => ({ SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: 'service-syntetisk', ...extra })[name]
const call = (handler, body, headers = {}) => handler(new Request('https://f.test/u8-push', { method: 'POST', body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', ...headers } }))

// Vault bag RPC'en u8_push_noegler, som migrationen 20261215130000: ét sæt; første gemte vinder. Andre stier svarer tomme lister.
function vault({ fejl } = {}) {
  const v = { gemt: null, rpc: [], rest: [] }
  v.fetch = async (url, init = {}) => {
    const u = new URL(url)
    assert.equal(u.origin, BASE)
    assert.equal(init.headers.apikey, 'service-syntetisk')
    if (u.pathname === '/rest/v1/rpc/u8_push_noegler') {
      const { p_nye } = JSON.parse(init.body)
      v.rpc.push(p_nye)
      if (fejl) return new Response(JSON.stringify({ code: 'PGRST202' }), { status: fejl })
      if (!v.gemt && p_nye) v.gemt = p_nye
      return new Response(JSON.stringify(v.gemt), { status: 200 })
    }
    v.rest.push(`${init.method ?? 'GET'} ${u.pathname}`)
    return new Response(init.method === 'POST' ? '[]' : '[]', { status: 200 })
  }
  return v
}

// Fanger console, så prøven kan se, at ingen nøgle skrives i loggen.
function fangLog() {
  const linjer = [], gamle = {}
  for (const k of ['log', 'info', 'warn', 'error', 'debug']) { gamle[k] = console[k]; console[k] = (...a) => linjer.push(a.map(String).join(' ')) }
  return { linjer, slut: () => Object.assign(console, gamle) }
}

test('4219: lavNoegler giver et VAPID-par der virker, og en cron-hemmelighed på 32 bytes', async () => {
  const n = await lavNoegler({ url: `${BASE}/functions/v1/u8-push` })
  assert.ok(gyldige(n))
  assert.equal(b64urlDecode(n.publicKey).length, 65)
  assert.equal(b64urlDecode(n.privateKey).length, 32)
  assert.equal(b64urlDecode(n.cronSecret).length, 32)
  const vapid = await importVapid({ publicKey: n.publicKey, privateKey: n.privateKey })
  const auth = await vapidAuthorization({ endpoint: 'https://push.example.test/x', vapid, subject: STANDARD_SUBJECT, nowSeconds: 1800000000 })
  const [, jwt] = auth.match(/^vapid t=([^,]+), k=/)
  const [h, c, s] = jwt.split('.')
  const pub = await crypto.subtle.importKey('raw', b64urlDecode(n.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64urlDecode(s), new TextEncoder().encode(`${h}.${c}`)))
  const andet = await lavNoegler({ url: `${BASE}/functions/v1/u8-push` })
  assert.notEqual(andet.publicKey, n.publicKey)
  assert.notEqual(andet.cronSecret, n.cronSecret)
})

test('4219: første public-key-kald uden miljønøgler laver sættet og gemmer det i Vault; kun den offentlige nøgle kommer ud', async () => {
  const v = vault(), log = fangLog()
  try {
    const handler = createHandler({ env: env(), fetch: v.fetch, sendEnabled: true })
    const svar = await (await call(handler, { action: 'public-key' })).text()
    assert.ok(v.gemt && gyldige(v.gemt))
    assert.equal(v.gemt.url, `${BASE}/functions/v1/u8-push`)
    assert.deepEqual(JSON.parse(svar), { publicKey: v.gemt.publicKey })
    assert.ok(validPublicKey(v.gemt.publicKey))
    assert.ok(!svar.includes(v.gemt.privateKey) && !svar.includes(v.gemt.cronSecret))
    // Først læses, så gemmes. Et nyt kald på samme instans går ikke til databasen igen.
    assert.deepEqual(v.rpc.map(n => n === null ? null : 'nyt'), [null, 'nyt'])
    await call(handler, { action: 'public-key' })
    assert.equal(v.rpc.length, 2)
    // En anden instans (ny kold start) får det gemte sæt og laver ikke et nyt.
    const igen = createHandler({ env: env(), fetch: v.fetch, sendEnabled: true })
    assert.deepEqual(await (await call(igen, { action: 'public-key' })).json(), { publicKey: v.gemt.publicKey })
    assert.deepEqual(v.rpc.slice(2), [null])
    for (const l of log.linjer) for (const hemmelig of [v.gemt.privateKey, v.gemt.cronSecret]) assert.ok(!l.includes(hemmelig))
  } finally { log.slut() }
})

test('4219: send godtager cron-hemmeligheden fra Vault og laver aldrig nøgler; forkert eller ingen hemmelighed giver 401', async () => {
  const v = vault()
  await call(createHandler({ env: env(), fetch: v.fetch, sendEnabled: true }), { action: 'public-key' })
  const handler = createHandler({ env: env(), fetch: v.fetch, now: () => new Date('2026-12-15T12:00:00Z'), sendEnabled: true })
  assert.equal((await call(handler, { action: 'send' })).status, 401)
  assert.equal((await call(handler, { action: 'send' }, { 'x-u8-cron': v.gemt.cronSecret.slice(1) + 'x' })).status, 401)
  const svar = await call(handler, { action: 'send' }, { 'x-u8-cron': v.gemt.cronSecret })
  assert.equal(svar.status, 200)
  const tekst = await svar.text()
  assert.ok(!tekst.includes(v.gemt.privateKey) && !tekst.includes(v.gemt.cronSecret))
  assert.ok(v.rest.length > 0, 'afsendelsen nåede databasen')

  // Tom Vault: send laver ikke nøgler (kun appens kald gør), og uden hemmelighed er der intet at godtage.
  const tom = vault()
  const h2 = createHandler({ env: env(), fetch: tom.fetch, sendEnabled: true })
  assert.equal((await call(h2, { action: 'send' }, { 'x-u8-cron': 'x'.repeat(43) })).status, 401)
  assert.deepEqual([tom.gemt, tom.rpc], [null, [null]])
})

test('4219: miljøets nøgler vinder, og Vault røres ikke; uden migration eller uden SUPABASE_URL svarer funktionen null', async () => {
  const n = await lavNoegler({ url: `${BASE}/functions/v1/u8-push` })
  const v = vault()
  const miljoe = env({ VAPID_PUBLIC_KEY: n.publicKey, VAPID_PRIVATE_KEY: n.privateKey, U8_CRON_SECRET: n.cronSecret, VAPID_SUBJECT: 'mailto:coach@example.test' })
  assert.deepEqual(await (await call(createHandler({ env: miljoe, fetch: v.fetch, sendEnabled: true }), { action: 'public-key' })).json(), { publicKey: n.publicKey })
  assert.deepEqual(await noeglerKilde({ env: miljoe, fetch: v.fetch })(), { publicKey: n.publicKey, privateKey: n.privateKey, cronSecret: n.cronSecret, subject: 'mailto:coach@example.test' })
  assert.deepEqual(v.rpc, [])

  for (const status of [404, 500]) {
    const uden = vault({ fejl: status })
    assert.deepEqual(await (await call(createHandler({ env: env(), fetch: uden.fetch, sendEnabled: true }), { action: 'public-key' })).json(), { publicKey: null })
    assert.equal(uden.gemt, null)
  }
  const ingen = vault()
  assert.deepEqual(await (await call(createHandler({ env: env({ SUPABASE_URL: undefined }), fetch: ingen.fetch, sendEnabled: true }), { action: 'public-key' })).json(), { publicKey: null })
  assert.deepEqual(ingen.rpc, [])
  // Slukket afsendelse laver heller ikke nøgler.
  const slukket = vault()
  assert.deepEqual(await (await call(createHandler({ env: env(), fetch: slukket.fetch, sendEnabled: false }), { action: 'public-key' })).json(), { publicKey: null })
  assert.deepEqual(slukket.rpc, [])
})

test('4219: appen har ingen VAPID-nøgle som konstant; den henter den fra u8-push', () => {
  const rod = new URL('../../', import.meta.url)
  const filer = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? filer(join(dir, e.name))
    : /\.(m?js|jsx|ts)$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : [])
  const fund = filer(rod.pathname.replace(/^\/([A-Za-z]:)/, '$1')).filter(f => /['"`]B[A-Za-z0-9_-]{86}['"`]/.test(readFileSync(f, 'utf8')))
  assert.deepEqual(fund, [])
  for (const f of ['../u8/pushData.mjs', '../coach/coachPushData.mjs'])
    assert.match(readFileSync(new URL(f, import.meta.url), 'utf8'), /invoke\?\.\('u8-push', \{ body: \{ action: 'public-key' \} \}\)/)
})

test('4219: den samlede fil indeholder selvopsætningen', () => {
  const bundle = readFileSync(new URL('../../../supabase/functions-udkast/u8-push/u8-push.bundle.js', import.meta.url), 'utf8')
  assert.match(bundle, /rpc\/u8_push_noegler/)
  assert.match(bundle, /const par = await crypto\.subtle\.generateKey\(\{\s+name: "ECDSA",\s+namedCurve: "P-256"\s+\}/)
  assert.match(bundle, /const noegler = noeglerKilde\(\{/)
})
