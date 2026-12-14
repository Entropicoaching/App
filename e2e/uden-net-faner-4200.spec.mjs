// 4200: uden net er Program og Kost aldrig hvide. Appen bygges som i produktion (med service worker) og serveres af en
// lille statisk server i prøven. Atleten logger ind én gang med net og ser kun Hjem. Så slukkes nettet, og appen
// koldstartes i en ny fane: Hjem, Program og Kost (og de andre faner i bundmenuen) skal vise indhold, aldrig en hvid
// side. Bagefter bygges en ny udgave; med net igen skal appen skifte til den nye udgave og ikke hænge i gammel cache.
// Tid til første indhold på Hjem måles med og uden net. Kun syntetiske data (mockens atlet).
// Kør: E2E_VITE_PORT=5420 E2E_MOCK_PORT=8920 node e2e/uden-net-faner-4200.spec.mjs
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, extname, normalize } from 'node:path'
import { tmpdir } from 'node:os'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, kostPakkeTilAtlet, ATHLETE_USER } from './fixtures.mjs'
import { launchBrowser, APP_URL, VITE_PORT, MOCK_PORT, OUT_DIR, ROOT } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const HJEM = /Dit overblik|Programmet er ikke tilgængeligt|Dagens pas|Start dagens pas|Åbn dagens pas/
const skud = (page, navn) => page.screenshot({ path: join(OUT_DIR, `4200-${navn}.png`), fullPage: false })
const tekst = async page => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').trim()

function byg(navn) {
  const ud = join(tmpdir(), `entropi-4200-${navn}`)
  const viteJs = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  const r = spawnSync(process.execPath, [viteJs, 'build', '--mode', 'e2e', '--outDir', ud, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: ROOT, encoding: 'utf8', env: { ...process.env, VITE_SUPABASE_URL: `http://127.0.0.1:${MOCK_PORT}` },
  })
  if (r.status !== 0) throw new Error(`bygget fejlede: ${r.stderr || r.stdout}`)
  return ud
}

const TYPER = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' }
function server() {
  let rod = null
  const srv = createServer((req, res) => {
    const sti = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    let fil = normalize(join(rod, sti))
    if (!fil.startsWith(rod)) { res.writeHead(403); return res.end() }
    if (!existsSync(fil) || statSync(fil).isDirectory()) {
      if (sti.startsWith('/assets/') || extname(sti)) { res.writeHead(404); return res.end() }
      fil = join(rod, 'index.html')
    }
    res.writeHead(200, { 'Content-Type': TYPER[extname(fil)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
    res.end(readFileSync(fil))
  })
  return { saetRod: r => { rod = normalize(r) }, lyt: () => new Promise(ok => srv.listen(VITE_PORT, '127.0.0.1', ok)), luk: () => new Promise(ok => srv.close(ok)) }
}

async function login(page) {
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByText(HJEM).first().waitFor({ timeout: 60000 })
}

// Tid fra start af indlæsningen til Hjems første indhold, og browserens første malede indhold.
async function maalHjem(page) {
  const t0 = Date.now()
  await page.goto(APP_URL, { timeout: 90000 })
  await page.getByText(HJEM).first().waitFor({ timeout: 45000 })
  const ms = Date.now() - t0
  const fcp = await page.evaluate(() => Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1))
  return { ms, fcp }
}

const styret = page => page.evaluate(async () => {
  const reg = await navigator.serviceWorker.ready
  return { styret: !!navigator.serviceWorker.controller, aktiv: !!reg.active }
})

async function visFane(page, navn) {
  const knap = page.getByRole('button', { name: navn, exact: true }).first()
  if (!(await knap.isVisible().catch(() => false))) return { navn, findes: false }
  await knap.click()
  await page.waitForTimeout(2500)
  // En fane, der stadig henter, får op til 20 s til at vise det sidst hentede eller en besked.
  const henter = /Henter dagens kost|Indlæser…|Henter /
  const tStart = Date.now()
  while (henter.test(await tekst(page)) && Date.now() - tStart < 20000) await page.waitForTimeout(500)
  const t = await tekst(page)
  const nav = await page.locator('nav').last().innerText().catch(() => '')
  const indhold = t.replace(nav.replace(/\s+/g, ' ').trim(), '').trim()
  const efterTopbjaelke = indhold.replace(/^.*?Program fra kl\. \d\d\.\d\d\.\s*/, '')
  return { navn, findes: true, laengde: indhold.length, fejl: /Noget gik galt/.test(t), henter: henter.test(t), start: efterTopbjaelke.slice(0, 110) }
}

async function main() {
  const seed = buildSeed({ now: new Date(), withLogs: true })
  kostPakkeTilAtlet(seed.tables)
  const mock = createMockSupabase(seed)
  await mock.listen(MOCK_PORT)
  const srv = server()
  const fund = []
  const fejl = []
  const maal = {}
  const kraev = (ok, besked) => { fund.push(`${ok ? 'OK ' : 'RØD'} ${besked}`); if (!ok) fejl.push(besked) }
  const browser = await launchBrowser()
  try {
    const a = byg('a')
    srv.saetRod(a)
    await srv.lyt()
    const context = await browser.newContext({ viewport: MOBILE })
    const page = await context.newPage()
    await login(page)
    // Første besøg: service workeren installeres; siden genindlæses én gang, så den styres (som et andet besøg).
    let s = await styret(page)
    if (!s.styret) { await page.reload(); await page.getByText(HJEM).first().waitFor({ timeout: 45000 }); s = await styret(page) }
    kraev(s.styret, 'siden styres af service workeren efter første besøg')
    maal.hjemMedNet = await maalHjem(page)
    await skud(page, 'hjem-med-net')
    await page.close()

    // Koldstart uden net i en ny fane (samme telefon: samme cache og service worker).
    await context.setOffline(true)
    const off = await context.newPage()
    const sideFejl = []
    off.on('pageerror', e => sideFejl.push(e.message))
    if (process.env.E2E_4200_SPOR) {
      const t0 = Date.now()
      off.on('requestfailed', r => console.log('SPOR', Date.now() - t0, 'fejl', r.url().slice(0, 110), r.failure()?.errorText))
      off.on('requestfinished', r => console.log('SPOR', Date.now() - t0, 'ok', r.url().slice(0, 110)))
      off.on('console', m => console.log('SPOR', Date.now() - t0, 'konsol', m.text().slice(0, 160)))
    }
    maal.hjemUdenNet = await maalHjem(off).catch(e => ({ ms: -1, fcp: -1, fejl: e.message.split('\n')[0] }))
    await skud(off, 'hjem-uden-net')
    if (process.env.E2E_4211_SKUD) await off.screenshot({ path: process.env.E2E_4211_SKUD, fullPage: false })
    kraev(maal.hjemUdenNet.ms > 0, `Hjem viser indhold uden net (${maal.hjemUdenNet.ms} ms)`)
    // 4211: en atlet i kælderen skal ikke se et tomt skelet. Koldstart uden net viser Hjem inden for 3 s.
    kraev(maal.hjemUdenNet.ms > 0 && maal.hjemUdenNet.ms < 3000, `4211: Hjem uden net på under 3 s ved koldstart (${maal.hjemUdenNet.ms} ms)`)
    const faner = []
    for (const navn of ['Program', 'Kost', 'Fremgang', 'Beskeder', 'Hjem']) {
      const r = await visFane(off, navn)
      faner.push(r)
      if (!r.findes) { fund.push(`INFO fanen ${navn} findes ikke i bundmenuen`); continue }
      await skud(off, `uden-net-${navn.toLowerCase()}`)
      kraev(r.laengde > 20 && !r.fejl, `${navn} viser indhold uden net (${r.laengde} tegn${r.fejl ? ', "Noget gik galt"' : ''}): ${r.start}`)
      if (r.henter) fund.push(`INFO ${navn} henter stadig efter 20 s uden net`)
    }
    kraev(['Program', 'Kost'].every(n => faner.find(f => f.navn === n)?.findes), 'Program og Kost findes i bundmenuen')
    if (sideFejl.length) fund.push(`INFO sidefejl uden net: ${sideFejl.slice(0, 3).join(' | ')}`)
    await off.close()

    // Ny udgave: serveren får et nyt bygge. Med net skal appen skifte til den nye udgave (ny version.json-id i
    // siden og ny service worker), og uden net derefter skal den nye udgaves faner også virke.
    const b = byg('b')
    const nyId = JSON.parse(readFileSync(join(b, 'version.json'), 'utf8')).buildId
    srv.saetRod(b)
    await context.setOffline(false)
    const ny = await context.newPage()
    await ny.goto(APP_URL, { timeout: 90000 })
    await ny.getByText(HJEM).first().waitFor({ timeout: 45000 })
    const t0 = Date.now()
    let indgang = ''
    const nyIndgang = readFileSync(join(b, 'index.html'), 'utf8').match(/\/assets\/index-[^"']+\.js/)?.[0]
    while (Date.now() - t0 < 30000) {
      indgang = await ny.evaluate(() => [...document.querySelectorAll('script[type=module][src]')].map(x => x.getAttribute('src')).join(','))
      const sw = await ny.evaluate(async () => (await (await caches.open('entropi-app-shell-v1')).match('/'))?.text().catch(() => '') ?? '')
      if (indgang.includes(nyIndgang) && sw.includes(nyIndgang)) break
      await ny.waitForTimeout(1000)
    }
    kraev(indgang.includes(nyIndgang), `med net kører den nye udgave (${nyIndgang}, id ${nyId})`)
    await ny.waitForTimeout(3000)
    await ny.close()
    await context.setOffline(true)
    const off2 = await context.newPage()
    maal.hjemUdenNetNyUdgave = await maalHjem(off2).catch(e => ({ ms: -1, fcp: -1, fejl: e.message.split('\n')[0] }))
    const indgang2 = await off2.evaluate(() => [...document.querySelectorAll('script[type=module][src]')].map(x => x.getAttribute('src')).join(',')).catch(() => '')
    kraev(indgang2.includes(nyIndgang), 'uden net bagefter åbner den nye udgave, ikke den gamle')
    kraev(maal.hjemUdenNetNyUdgave.ms > 0 && maal.hjemUdenNetNyUdgave.ms < 3000, `4211: ny udgave, Hjem uden net på under 3 s (${maal.hjemUdenNetNyUdgave.ms} ms)`)
    for (const navn of ['Program', 'Kost']) {
      const r = await visFane(off2, navn)
      await skud(off2, `ny-udgave-uden-net-${navn.toLowerCase()}`)
      kraev(r.findes && r.laengde > 20 && !r.fejl, `ny udgave: ${navn} viser indhold uden net (${r.laengde ?? 0} tegn)`)
    }
    const gamle = await off2.evaluate(async () => (await (await caches.open('entropi-assets-v1')).keys()).map(r => new URL(r.url).pathname))
    const nyeFiler = new Set(readdirSafe(join(b, 'assets')).map(f => `/assets/${f}`))
    const forældede = gamle.filter(p => !nyeFiler.has(p))
    kraev(forældede.length === 0, `den gamle udgaves filer er ryddet af cachen (${forældede.length} tilbage af ${gamle.length})`)
    await off2.close()

    // Mangler en fanes fil alligevel (fx første besøg afbrudt før install var færdig), vises en dansk besked i
    // stedet for en hvid side, og fanen åbner af sig selv, når nettet er tilbage.
    const off3 = await context.newPage()
    await off3.goto(APP_URL, { timeout: 90000 })
    await off3.getByText(HJEM).first().waitFor({ timeout: 45000 })
    const slettet = await off3.evaluate(async () => {
      const c = await caches.open('entropi-assets-v1')
      const ud = []
      for (const r of await c.keys()) if (/\/assets\/ProgramTab-/.test(new URL(r.url).pathname)) { await c.delete(r); ud.push(r.url) }
      return ud.length
    })
    if (process.env.E2E_4200_SPOR) {
      off3.on('console', m => console.log('SPOR3', m.text().slice(0, 200)))
      off3.on('pageerror', e => console.log('SPOR3 sidefejl', e.message.slice(0, 200)))
      off3.on('framenavigated', f => { if (f === off3.mainFrame()) console.log('SPOR3 navigeret', f.url()) })
    }
    await off3.getByRole('button', { name: 'Program', exact: true }).first().click()
    if (process.env.E2E_4200_SPOR) { await off3.waitForTimeout(6000); console.log('SPOR3 tekst', (await tekst(off3)).slice(0, 400), await off3.evaluate(() => [navigator.onLine, document.getElementById('root')?.innerHTML.length, JSON.stringify(sessionStorage)])) }
    const besked = await off3.getByText('Fanen kan ikke åbnes uden net').first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false)
    await skud(off3, 'fil-mangler-uden-net')
    kraev(slettet > 0 && besked, `mangler fanens fil uden net, står der en dansk besked (${slettet} fil(er) fjernet)`)
    await context.setOffline(false)
    // Kun Programs egen tekst tæller (Hjem har også "Dagens pas"). Appen kan lande på Hjem, når nettet er tilbage
    // (App.jsx, ikke denne ordre); så skal ét tryk på Program åbne fanen, uden beskeden.
    const PROGRAM = /Næste pas ·|Ugens intensitet/
    const programVises = t => off3.getByText(PROGRAM).first().waitFor({ timeout: t }).then(() => true).catch(() => false)
    const afSigSelv = await programVises(30000)
    if (!afSigSelv) await off3.getByRole('button', { name: 'Program', exact: true }).first().click().catch(() => {})
    const aaben = afSigSelv || await programVises(20000)
    const beskedTilbage = await off3.getByText('Fanen kan ikke åbnes uden net').first().isVisible().catch(() => false)
    await skud(off3, 'fil-mangler-net-tilbage')
    kraev(aaben && !beskedTilbage, `når nettet er tilbage, åbner Program (${afSigSelv ? 'af sig selv' : 'ved tryk på Program'})`)
    await off3.close()
    await context.close()
  } finally {
    await browser.close().catch(() => {})
    await srv.luk().catch(() => {})
    await mock.close?.().catch?.(() => {})
  }
  console.log(fund.join('\n'))
  console.log('MAAL ' + JSON.stringify(maal))
  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(join(OUT_DIR, '4200-maal.json'), JSON.stringify({ maal, fund }, null, 2))
  if (fejl.length) { console.log(`uden-net-faner-4200 RØD: ${fejl.length} fejl`); process.exit(1) }
  console.log('uden-net-faner-4200 GRØN')
  process.exit(0)
}

function readdirSafe(dir) {
  try { return readdirSync(dir) } catch { return [] }
}

main().catch(e => { console.error(e); process.exit(1) })
