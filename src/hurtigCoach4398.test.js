// ORDRE 4398 (Marc 17. dec.: "appen er nogle gange lang tid om at loade"): coachens start (Dashboard, som bygget ser den efter
// vite-lazy-faner.mjs) må ikke statisk hente atletens profil og faner, kalender, bibliotek, videogennemgangen, kostgeneratoren,
// samtalen eller kostmotoren. Forsiden (CoachScreen, menuen, overlays) er stadig med fra start.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { laesKildeMedLazyFaner } from '../scripts/vite-lazy-faner.mjs'

const SRC = import.meta.dirname
const norm = p => p.split('\\').join('/')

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

const coachStart = statiske(join(SRC, 'Dashboard.jsx'))
const henter = slut => coachStart.some(f => f.endsWith(slut))

test('4398: coachens start henter ikke profilens hoved og faner, kalender, bibliotek, gammel forside eller dialogerne', () => {
  for (const fil of ['dashboard/ProfilHoved.jsx', 'dashboard/HubTab.jsx', 'dashboard/OpvarmningTab.jsx', 'dashboard/KostTab.jsx',
    'dashboard/StaevneTab.jsx', 'dashboard/NoterTab.jsx', 'dashboard/BeskederTab.jsx', 'dashboard/CoachFourWeeks.jsx',
    'dashboard/KalenderView.jsx', 'dashboard/BibliotekView.jsx', 'dashboard/ProgramOverblikView.mjs', 'dashboard/ForsideView.jsx',
    'dashboard/VideoReviewModal.jsx', 'dashboard/StaevneResultatModal.jsx', 'dashboard/NyAtletModal.jsx', 'dashboard/ExFormRow.jsx']) {
    assert.equal(henter(fil), false, `coachens start henter ${fil}`)
  }
})

test('4398: coachens start henter ikke samtalen, kostgeneratoren eller kostmotoren', () => {
  for (const fil of ['conversation/ConversationEntry.mjs', 'conversation/ConversationView.mjs', 'kostplan/coach/ClaudeWeek.mjs',
    'kostplan/coach/KostFaneUge.mjs', 'kostplan/foedevarer/naeringsdata.data.mjs', 'kostplan/husstand/opskrifter.mjs',
    'kostplan/planAdapter.mjs', 'kostplan/praeferencer/KostPraeferencer.mjs']) {
    assert.equal(henter(fil), false, `coachens start henter ${fil}`)
  }
})

test('4398: forsidens egne dele er stadig med ved start (CoachScreen, menuen, overlays, atletrækkerne)', () => {
  for (const fil of ['coach/CoachScreen.mjs', 'coach/AthleteOverview.mjs', 'dashboard/Sidebar.jsx', 'dashboard/MobilNav.jsx',
    'dashboard/Overlays.jsx', 'praeferencer/praefKlient.mjs', 'coachNutritionRead.mjs']) {
    assert.equal(henter(fil), true, `coachens start mangler ${fil}`)
  }
})

test('4398: allergierne i den lille fil er de samme som før, og praeferencer.mjs eksporterer dem stadig', async () => {
  const stor = await import('./entropi2/kostplan/faelles/praeferencer.mjs')
  const lille = await import('./entropi2/kostplan/faelles/allergier.mjs')
  for (const navn of ['ALLERGENER', 'ALLERGI_NAVN', 'ALLERGI_NOEGLER', 'norm']) assert.equal(stor[navn], lille[navn], navn)
  assert.equal(lille.ALLERGI_NOEGLER.length, 11)
  assert.equal(lille.norm('  Mælk '), 'mælk')
  const { husstandTekst } = await import('./entropi2/kostplan/praeferencer/praefKlient.mjs')
  assert.equal(typeof husstandTekst, 'function')
})

test('4398: kostlæsningen henter planadapteren, når planen læses (samme kald og svar som før)', async () => {
  const { readCoachPlanBasis } = await import('./entropi2/coachNutritionRead.mjs')
  assert.equal(await readCoachPlanBasis({}, null), null)
  const kilde = readFileSync(join(SRC, 'entropi2/coachNutritionRead.mjs'), 'utf-8')
  assert.ok(kilde.includes("import('./kostplan/planAdapter.mjs')"))
})

test('4398: coachens rolleopslag og mobilitetsvalg sendes tidligt med præcis de adresser App.jsx og coachMobility.mjs laver', async () => {
  const { PostgrestClient } = await import('@supabase/postgrest-js')
  const { tidligeEkstraAdresser, startTidligeEkstraKald, tagTidligtSvar } = await import('./tidligStart.js')
  const adresseFor = async byg => {
    let adresse = null
    const rest = new PostgrestClient('http://x/rest/v1', { schema: 'public', fetch: async u => { adresse = String(u); return new Response('[]') } })
    await byg(rest)
    return adresse.replace('http://x', '')
  }
  const rolle = await adresseFor(r => r.from('profiles').select('role').eq('id', 'u-1').maybeSingle())
  // Samme kald som withMobilityTable laver for coachens atletliste (en liste giver intet filter).
  const { withMobilityTable } = await import('./athlete/coachMobility.mjs')
  const mobilitet = await adresseFor(r => withMobilityTable({ from: t => r.from(t) }, [{ id: 'a-1' }]))
  assert.deepEqual(tidligeEkstraAdresser('coach', 'u-1'), [rolle, mobilitet])
  // Kun coachen: atletens Hjem blev målt langsommere med et ekstra tidligt kald.
  assert.deepEqual(tidligeEkstraAdresser('athlete', 'u-1'), [])
  assert.deepEqual(tidligeEkstraAdresser(null, 'u-1'), [])
  assert.deepEqual(tidligeEkstraAdresser('coach', null), [])
  const nu = 1_800_000_000_000
  const lager = { getItem: k => k === 'sb-proj-auth-token' ? JSON.stringify({ access_token: 'tok', expires_at: nu / 1000 + 3600, user: { id: 'u-1' } }) : null,
    key: i => (i === 0 ? 'sb-proj-auth-token' : null), length: 1 }
  const sendt = []
  const win = { localStorage: lager }
  startTidligeEkstraKald(win, async (url, init) => { sendt.push([url, init.headers.Authorization]); return { ok: true, nr: sendt.length } }, 'http://sb', 'nogle', 'coach', nu)
  assert.deepEqual(sendt, [['http://sb' + rolle, 'Bearer tok'], ['http://sb' + mobilitet, 'Bearer tok']])
  assert.equal((await tagTidligtSvar(win, sendt[0][0], 'Bearer tok', nu + 300)).nr, 1)
  assert.equal(tagTidligtSvar(win, sendt[0][0], 'Bearer tok', nu + 400), null)
  assert.equal((await tagTidligtSvar(win, sendt[1][0], 'Bearer tok', nu + 300)).nr, 2)
  startTidligeEkstraKald({ localStorage: { getItem: () => null, key: () => null, length: 0 } }, () => assert.fail('intet kald uden session'), 'http://sb', 'nogle', 'coach', nu)
})

test('4398: index.html sender de ekstra kald tidligt (vite.config.js kalder startTidligeEkstraKald med den gættede rolle)', () => {
  const kilde = readFileSync(join(SRC, '..', 'vite.config.js'), 'utf-8')
  assert.ok(kilde.includes('startTidligeEkstraKald(window, window.fetch.bind(window)'))
  assert.ok(kilde.includes('__role, Date.now());'))
})
