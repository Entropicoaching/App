// 3604: atleten uden plan kopierer i gaar (ét maaltid fejler), retter et maaltid mens Kost genindlaeser, og sletter med tabt svar.
// Mock, egne porte (VITE_SUPABASE_URL), syntetiske data, 390 px lys og moerk. Koer: node e2e/kost-kopi-og-gem-3604.spec.mjs
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID, kostPakkeTilAtlet } from './fixtures.mjs'
import { launchBrowser, chromium, APP_URL, MOCK_PORT, OUT_DIR, VITE_PORT, ROOT } from './harness.mjs'

// Egen vite-start med lang ventetid: maskinen er presset, og harnessens 30 s er for kort.
async function startVite() {
  const child = spawn(process.execPath, [join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--mode', 'e2e', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' })
  const slut = Date.now() + 240000
  for (;;) {
    try { await fetch(APP_URL, { signal: AbortSignal.timeout(60000) }); break } catch { if (Date.now() > slut) { child.kill(); throw new Error('vite svarede ikke') } await new Promise(r => setTimeout(r, 1000)) }
  }
  return { child, async stop() { child.kill(); await new Promise(resolve => child.once('exit', resolve)) } }
}

const MOBILE = { width: 390, height: 844 }
const uuid = n => `36040000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
const GAAR = ['Syntetisk morgenmad', 'Syntetisk frokost', 'Syntetisk aftensmad']

export function seed(now = new Date()) {
  const s = buildSeed({ now })
  const t = s.tables
  kostPakkeTilAtlet(t, { now })
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)
  const gaar = plus(today, -1)
  t.meal_logs = (t.meal_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID || r.date < gaar)
  GAAR.forEach((meal, i) => t.meal_logs.push({ id: uuid(i + 1), athlete_id: ATHLETE_ID, date: gaar, meal, kcal: 400 + i * 150, protein: 25 + i * 5, carb: 50, fat: 12, created_at: `${gaar}T0${7 + i * 5}:00:00Z` }))
  return { ...s, today, gaar }
}

export async function runKopiOgGem(page, mock, today, outDir = OUT_DIR, tema = 'moerk') {
  const log = []
  await page.addInitScript(() => { try { localStorage.clear() } catch { /* ignoreret */ } })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 20000 })
  await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
  const idag = () => mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === today)
  const sum = k => Math.round(idag().reduce((n, r) => n + (Number(r[k]) || 0), 0))
  const tallene = t => (t.replace(/(\d)\.(\d{3})/g, '$1$2').match(/\d+(?:,\d+)?/g) || []).map(x => Number(x.replace(',', '.')))
  const passer = async trin => {
    const slut = Date.now() + 15000
    let t = ''
    for (;;) {
      t = await kost.locator('[data-kost-i-dag-tal]').textContent()
      const n = tallene(t)
      if (n[0] === sum('kcal') && n[1] === sum('protein')) return
      if (Date.now() > slut) throw new Error(`${trin}: dagslinjen "${t}" passer ikke til databasen (${sum('kcal')} kcal, ${sum('protein')} g protein)`)
      await page.waitForTimeout(250)
    }
  }
  const ingenDubletter = trin => {
    const navne = idag().map(r => r.meal)
    if (new Set(navne).size !== navne.length) throw new Error(`${trin}: dublet i meal_logs: ${navne.join(', ')}`)
  }
  const bredde = async () => {
    const b = await page.evaluate(() => document.documentElement.scrollWidth)
    if (b > MOBILE.width + 1) throw new Error(`Vandret scroll på 390 px: ${b}px`)
  }

  // 1) Kopi af i gaar, andet maaltid fejler (500). Intet dubleres, intet tabes, beskeden siger det sete.
  let posts = 0
  await page.route('**/rest/v1/meal_logs*', route => {
    if (route.request().method() !== 'POST') return route.fallback()
    return ++posts === 2 ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Synthetic e2e-fejl","code":"E2E_FAULT"}' }) : route.fallback()
  })
  const alt = kost.getByRole('button', { name: /^Alt fra i går \(3\)$/ })
  await alt.waitFor({ timeout: 15000 })
  if (idag().length !== 0) throw new Error('Intet i dag ved start')
  await alt.click()
  await page.waitForTimeout(2500)
  const efterFejl = idag().length
  log.push({ trin: 'kopi-fejl', raekker: efterFejl, tekst: (await kost.innerText()).slice(0, 600) })
  await page.screenshot({ path: join(outDir, `3604-kopi-fejl-${tema}.png`), fullPage: true })
  await passer('efter delvis kopi')
  ingenDubletter('efter delvis kopi')
  if (efterFejl !== 1) throw new Error(`Skulle have 1 gemt række efter fejlen, fandt ${efterFejl}`)
  await kost.getByText('1 af 3 måltider fra i går blev gemt. Tryk Prøv igen for resten.').waitFor({ timeout: 10000 })
  if (await kost.getByText(/3 måltider fra i går blev ikke gemt/).count()) throw new Error('Beskeden siger, at alt fejlede, selvom ét er gemt')
  await bredde()
  await page.unroute('**/rest/v1/meal_logs*')
  await kost.getByRole('button', { name: 'Prøv igen', exact: true }).click()
  await kost.getByText('3 måltider fra i går gemt.').waitFor({ timeout: 20000 })
  if (idag().length !== 3) throw new Error(`Skulle have 3 rækker efter Prøv igen, fandt ${idag().length}`)
  if (GAAR.some(n => idag().filter(r => r.meal === n).length !== 1)) throw new Error('Hvert måltid skulle stå præcis én gang')
  await passer('efter Prøv igen')

  // 2) Ret et maaltid, mens Kost genindlaeser: et maaltid ligger i telefonens koe, 'online' sender det og faar Kost til at laese dagen igen midt i rettelsen.
  const logSoeg = async (navn, vent) => {
    await kost.getByRole('searchbox').fill(navn)
    await kost.getByRole('group', { name: 'Forslag' }).getByRole('button').first().click()
    await kost.getByRole('button', { name: /^Log /, exact: false }).last().click()
    await page.waitForFunction(t => document.body.innerText.includes(t), vent, { timeout: 20000 })
  }
  await logSoeg('banan', 'gemt.')
  const efterBanan = idag().length
  let skyrAfvist = false
  await page.route('**/rest/v1/meal_logs*', route => {
    if (route.request().method() === 'POST' && !skyrAfvist) { skyrAfvist = true; return route.abort('connectionreset') }
    return route.fallback()
  })
  await logSoeg('skyr naturel', 'gemt på telefonen')
  if (idag().length !== efterBanan) throw new Error('Skyr skulle kun ligge på telefonen')
  await page.unroute('**/rest/v1/meal_logs*')
  const bananKcalFoer = idag().find(r => r.meal.toLowerCase().includes('banan'))?.kcal
  await kost.getByRole('button', { name: /^Ret mængde: .*banan/i }).first().click()
  const felt = kost.getByRole('textbox', { name: /^Ny mængde .*banan/i })
  await felt.fill('300')
  await page.route('**/rest/v1/meal_logs*', async route => {
    if (route.request().method() === 'PATCH') await new Promise(r => setTimeout(r, 2500))
    return route.fallback()
  })
  await kost.getByRole('button', { name: /^Gem .*banan/i }).click()
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page.waitForTimeout(6000)
  await page.unroute('**/rest/v1/meal_logs*')
  log.push({ trin: 'ret-under-genindlaes', tekst: (await kost.innerText()).slice(0, 700), rader: idag().map(r => `${r.meal}:${r.kcal}`) })
  await page.screenshot({ path: join(outDir, `3604-ret-genindlaes-${tema}.png`), fullPage: true })
  const bananNu = idag().find(r => r.meal.toLowerCase().includes('banan'))?.kcal
  if (!(bananNu > bananKcalFoer)) throw new Error(`Banan skulle være rettet op (${bananKcalFoer} -> ${bananNu})`)
  if (idag().filter(r => r.meal.toLowerCase().includes('skyr')).length !== 1) throw new Error('Skyr fra telefonen skulle stå præcis én gang')
  ingenDubletter('efter ret under genindlæsning')
  await passer('efter ret under genindlæsning')
  await bredde()

  // 3) Slet med tabt svar: databasen sletter, men svaret naar aldrig appen. Raekken skal ikke staa som "ikke fjernet".
  const maal = idag().find(r => r.meal === GAAR[0])
  await page.route('**/rest/v1/meal_logs*', async route => {
    if (route.request().method() !== 'DELETE') return route.fallback()
    await route.fetch()
    return route.abort('connectionreset')
  })
  const foerSlet = idag().length
  await kost.getByRole('button', { name: `Fjern måltid: ${maal.meal}` }).click()
  await page.waitForTimeout(5000)
  await page.unroute('**/rest/v1/meal_logs*')
  log.push({ trin: 'slet-tabt-svar', tekst: (await kost.innerText()).slice(0, 700), raekker: idag().length })
  await page.screenshot({ path: join(outDir, `3604-slet-tabt-svar-${tema}.png`), fullPage: true })
  if (idag().length !== foerSlet - 1) throw new Error('Rækken skulle være slettet i databasen')
  await passer('efter slet med tabt svar')
  if (await kost.getByText(/blev ikke fjernet/).count()) throw new Error('Beskeden siger "ikke fjernet", men rækken er væk')
  await bredde()
  return { tema, log }
}

async function main() {
  const s = seed()
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  let fejl = null
  try {
    for (const tema of ['lys', 'moerk']) {
      const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
      await mock.listen(MOCK_PORT)
      const page = await browser.newPage({ viewport: MOBILE }); page.setDefaultTimeout(90000); page.setDefaultNavigationTimeout(240000)
      const errors = []
      page.on('pageerror', err => errors.push(err.message))
      try {
        const r = await runKopiOgGem(page, mock, s.today, OUT_DIR, tema)
        if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
        console.log(JSON.stringify(r))
      } finally { await page.close(); await mock.close?.() }
    }
  } catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
  if (fejl) throw fejl
}

if (import.meta.url === `file:///${process.argv[1].split(String.fromCharCode(92)).join("/")}`) main().catch(err => { console.error(err); process.exitCode = 1 })
