// ORDRE 4401 (Marc 17. dec.: "appen er nogle gange lang tid om at loade"): atletens start, anden runde. Atletens skærm
// (AthleteView, som bygget ser den efter vite-lazy-faner.mjs) må ikke statisk hente Supabase-lagringen, edge-funktionerne,
// samtalens controller eller programblokkens loglæsning. Rolleopslaget, programmet, mobilitetsvalget og kostpakken sendes
// tidligt fra index.html med præcis de adresser, appen selv laver, og Entropi 2's CSS forhåndshentes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { laesKildeMedLazyFaner } from '../scripts/vite-lazy-faner.mjs'

const SRC = import.meta.dirname
const norm = p => p.split('\\').join('/')
const laes = f => readFileSync(join(SRC, f), 'utf-8')

// Samme gennemgang som vite.config.js (statiskeModuler): kun statiske relative importer, aldrig import().
function statiske(rod) {
  const set = new Set()
  const kandidater = fra => [fra, fra + '.js', fra + '.jsx', fra + '.mjs', join(fra, 'index.js'), join(fra, 'index.jsx')]
  const besoeg = fil => {
    if (set.has(fil)) return
    set.add(fil)
    if (!/\.(jsx?|mjs)$/.test(fil)) return
    const kilde = laesKildeMedLazyFaner(fil, readFileSync(fil, 'utf-8'))
    const re = /(?:^|[\n;])\s*(?:import|export)\s[^'"`;]*?from\s*['"](\.[^'"]+)['"]|(?:^|[\n;])\s*import\s*['"](\.[^'"]+)['"]/g
    let m
    while ((m = re.exec(kilde))) {
      const fundet = kandidater(resolve(dirname(fil), m[1] || m[2])).find(k => existsSync(k) && statSync(k).isFile())
      if (fundet) besoeg(fundet)
    }
  }
  besoeg(rod)
  return [...set].map(norm)
}

const atletStart = [...new Set([...statiske(join(SRC, 'main.jsx')), ...statiske(join(SRC, 'AthleteView.jsx'))])]
const henter = slut => atletStart.some(f => f.endsWith(slut))

const nu = 1_800_000_000_000
const lager = { getItem: k => k === 'sb-proj-auth-token' ? JSON.stringify({ access_token: 'tok', expires_at: nu / 1000 + 3600, user: { id: 'u-1' } }) : null,
  key: i => (i === 0 ? 'sb-proj-auth-token' : null), length: 1 }

async function adresseFor(byg) {
  const { PostgrestClient } = await import('@supabase/postgrest-js')
  let adresse = null
  const rest = new PostgrestClient('http://x/rest/v1', { schema: 'public', fetch: async u => { adresse = String(u); return new Response('[]') } })
  await byg(rest)
  return adresse.replace('http://x', '')
}

test('4401: atletens start henter ikke samtalens controller eller programblokkens loglæsning', () => {
  assert.ok(henter('/entropi2/home/HomeSession.mjs'), 'Hjem er stadig med fra start')
  assert.ok(henter('/athlete/laesninger.js'), 'atletens læsninger er stadig med fra start')
  assert.equal(henter('/entropi2/conversation/conversationController.mjs'), false)
  assert.equal(henter('/athlete/programBlockOverview.mjs'), false)
  // Controlleren er sat, før den dovne Conversation tegnes (begge hentes i samme factory).
  const omskrevet = laesKildeMedLazyFaner(join(SRC, 'AthleteView.jsx'), laes('AthleteView.jsx'))
  assert.match(omskrevet, /const Conversation = lazyDel\(\(\) => samtaleControllerKlar\(\)\.then\(\(\) => import\('\.\/entropi2\/conversation\/Conversation\.mjs'\)\)/)
  assert.match(omskrevet, /then\(m => \{ createConversation = m\.createConversation \}\)/)
})

test('4401: Supabase-lagringen og edge-funktionerne hentes først ved første kald', () => {
  const kilde = laes('supabase.js')
  assert.doesNotMatch(kilde, /^import .*@supabase\/storage-js/m)
  assert.doesNotMatch(kilde, /^import .*@supabase\/functions-js/m)
  assert.match(kilde, /import\('@supabase\/storage-js'\)/)
  assert.match(kilde, /import\('@supabase\/functions-js'\)/)
  // Alle lagerkald i appen er asynkrone metoder på storage.from(spand); de skal alle findes på den dovne klient.
  for (const metode of ['upload', 'createSignedUrl']) assert.ok(kilde.includes(`'${metode}'`), metode)
})

test('4401: programblokkens loglæsning giver samme svar via import()', async () => {
  const kilde = laes('athlete/laesninger.js')
  assert.doesNotMatch(kilde, /^import .*programBlockOverview/m)
  assert.match(kilde, /await import\('\.\/programBlockOverview\.mjs'\)/)
})

test('4401: atletens tidlige kald er præcis dem App.jsx, laesninger.js og coachMobility.mjs laver', async () => {
  const { tidligeAtletAdresser, TIDLIG_KOSTPAKKE_DAGE } = await import('./tidligStart.js')
  const uger = await adresseFor(r => r.from('weeks').select('*, sessions(*, exercises(*))').eq('athlete_id', 'a-1').order('week_number', { ascending: true }))
  const { withMobilityTable } = await import('./athlete/coachMobility.mjs')
  const mobilitet = await adresseFor(r => withMobilityTable({ from: t => r.from(t) }, { id: 'a-1' }))
  const kostFra = new Date(nu - 42 * 86400000).toISOString().slice(0, 10)
  const kost = await adresseFor(r => r.from('kostplan_v1_plans').select('id').eq('athlete_id', 'a-1').eq('status', 'godkendt').gte('valid_from', kostFra).limit(1))
  assert.deepEqual(tidligeAtletAdresser('a-1', nu), [uger, mobilitet, kost])
  // Samme kald og samme 42 dage som laesninger.js (fetchProgram og laesKostPakke).
  const laesninger = laes('athlete/laesninger.js')
  assert.equal(TIDLIG_KOSTPAKKE_DAGE, Number(laesninger.match(/export const KOST_PAKKE_DAGE = (\d+)/)[1]))
  assert.ok(laesninger.includes("new Date(now.getTime() - KOST_PAKKE_DAGE * 86400000).toISOString().slice(0, 10)"))
  assert.ok(laesninger.includes(".from('kostplan_v1_plans').select('id')") && laesninger.includes(".eq('athlete_id', athleteId).eq('status', 'godkendt').gte('valid_from', kostPakkeFra(now)).limit(1)"))
  assert.match(laesninger, /\.from\('weeks'\)\s*\.select\('\*, sessions\(\*, exercises\(\*\)\)'\)\s*\.eq\('athlete_id', athleteId\)\s*\.order\('week_number', \{ ascending: true \}\)\),/)
})

test('4401: rolleopslaget sendes straks, de tre andre efter atletsvaret; skærmen overtager hvert svar én gang', async () => {
  const { startTidligeKald, startTidligAtletKaede, tidligeAtletAdresser, tagTidligtSvar } = await import('./tidligStart.js')
  const rolle = await adresseFor(r => r.from('profiles').select('role').eq('id', 'u-1').maybeSingle())
  const koer = async raekker => {
    const sendt = []
    const win = { localStorage: lager }
    const hent = async (url, init) => {
      sendt.push([url, init.headers.Authorization])
      return { ok: true, nr: sendt.length, clone: () => ({ json: async () => raekker }) }
    }
    startTidligeKald(win, hent, 'http://sb', 'nogle', 'athlete', nu)
    startTidligAtletKaede(win, hent, 'http://sb', 'nogle', 'athlete', nu)
    assert.deepEqual(sendt.slice(1), [['http://sb' + rolle, 'Bearer tok']], 'rolleopslaget sendes med det samme')
    await new Promise(r => setTimeout(r, 0))
    return { sendt, win }
  }
  const { sendt, win } = await koer([{ id: 'a-1' }])
  assert.deepEqual(sendt.slice(2).map(([u]) => u), tidligeAtletAdresser('a-1', nu).map(a => 'http://sb' + a))
  assert.ok(sendt.every(([, a]) => a === 'Bearer tok'))
  for (const [url] of sendt.slice(1)) {
    assert.ok(await tagTidligtSvar(win, url, 'Bearer tok', nu + 300))
    assert.equal(tagTidligtSvar(win, url, 'Bearer tok', nu + 400), null)
  }
  // Ingen eller flere atletrækker: kun rolleopslaget.
  assert.equal((await koer([])).sendt.length, 2)
  assert.equal((await koer([{ id: 'a-1' }, { id: 'a-2' }])).sendt.length, 2)
  // Coach, ingen session eller intet atletkald: intet.
  const ingen = () => assert.fail('intet kald')
  startTidligAtletKaede({ localStorage: lager, __tidlig: {} }, ingen, 'http://sb', 'nogle', 'coach', nu)
  startTidligAtletKaede({ localStorage: lager, __tidlig: {} }, ingen, 'http://sb', 'nogle', 'athlete', nu)
  startTidligAtletKaede({ localStorage: { getItem: () => null, key: () => null, length: 0 }, __tidlig: {} }, ingen, 'http://sb', 'nogle', 'athlete', nu)
})

test('4401: index.html sender atletens kæde og forhåndshenter Entropi 2-CSS (vite.config.js)', () => {
  const kilde = readFileSync(join(SRC, '..', 'vite.config.js'), 'utf-8')
  assert.ok(kilde.includes('startTidligAtletKaede(window, window.fetch.bind(window)'))
  assert.ok(kilde.includes("__c.rel = 'preload'") && kilde.includes("__c.as = 'style'"))
  for (const css of ['src/entropi2/nutrition/nutrition.css', 'src/entropi2/entropi2.css', 'src/entropi2/atletRo.css']) assert.ok(kilde.includes(`'${css}'`), css)
  // Samme tre filer, som Entropi 2 selv henter.
  const stile = laes('entropi2/styles.mjs')
  for (const css of ['./nutrition/nutrition.css', './entropi2.css', './atletRo.css']) assert.ok(stile.includes(`import('${css}')`), css)
})
