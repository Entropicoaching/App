import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Ordre 3183 (fund F6 i 3181): PostgREST-kæden for profiles.last_seen blev hverken awaitet eller fik .then,
// så requesten blev aldrig sendt, og coachens "sidst set" stod stille. Kæden skal slutte med .then(...).
// Prøven læser kilden, fordi fetchAthlete kræver hele værtens tilstand; en falsk klient viser her, at
// en kæde uden .then aldrig udføres, og at .then med to argumenter aldrig kaster videre.
const kilde = readFileSync(new URL('./laesninger.js', import.meta.url), 'utf8')

test('last_seen-kæden i laesninger.js afsluttes med .then, så requesten sendes', () => {
  const linjer = kilde.split('\n')
  const i = linjer.findIndex(l => l.includes("from('profiles').update({ last_seen"))
  assert.ok(i >= 0, 'kæden findes')
  const kaede = linjer[i] + linjer[i + 1] + linjer[i + 2]
  assert.match(kaede, /\.eq\('id', session\.user\.id\)\s*\.then\(/)
  // 3210: efter fletning med 3197 logges afvisningen (fejl => logFrontendError) i stedet for at blive sluget.
  assert.match(kaede, /,\s*(?:\(\) => \{\}|fejl => )/, 'afvisning fanges, så en netfejl ikke vælter indlæsningen')
})

test('falsk PostgREST-kæde: uden .then udføres intet, med .then udføres skrivningen og fejl logges', async () => {
  const udfoert = []
  const klient = { from: table => { const q = { update: p => { q.p = p; return q }, eq: () => q,
    then: (ok, nej) => { udfoert.push([table, q.p]); return Promise.resolve({ error: { message: 'RLS' } }).then(ok, nej) } }; return q } }
  klient.from('profiles').update({ last_seen: 'x' }).eq('id', 'syn')
  assert.deepEqual(udfoert, [], 'kæden uden .then sendes aldrig (sådan var fejlen)')
  const logget = []
  klient.from('profiles').update({ last_seen: 'x' }).eq('id', 'syn')
    .then(svar => { if (svar?.error) logget.push(svar.error) }, () => {})
  await new Promise(r => setTimeout(r, 0))
  assert.equal(udfoert.length, 1)
  assert.equal(logget.length, 1)
})
