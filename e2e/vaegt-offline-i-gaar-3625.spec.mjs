// ORDRE 3625: atleten vejer sig offline før midnat og åbner appen online næste dag. Vejningen skal stå på i går, uden dublet og uden fejlbesked; coachen ser den.
// Mock, syntetiske data, 390 px lys og moerk.
// Koersel: E2E_VITE_PORT=5625 E2E_MOCK_PORT=8625 VITE_SUPABASE_URL=http://127.0.0.1:8625 node e2e/vaegt-offline-i-gaar-3625.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER, ATHLETE_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const flad = t => t.replace(/\s+/g, ' ').trim()
const AFTEN = new Date('2026-12-08T22:30:00+01:00')
const MORGEN = new Date('2026-12-09T09:00:00+01:00')
const IGAAR = '2026-12-08'
const IDAG = '2026-12-09'

async function nyKontekst(browser, tema, nu) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(40000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.clock.setFixedTime(nu)
  return { ctx, page, fejl }
}

async function log(page, bruger, ventPaa) {
  await page.goto(APP_URL, { timeout: 240000, waitUntil: 'domcontentloaded' })
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator(ventPaa).first().waitFor({ state: 'visible', timeout: 60000 })
  await page.waitForTimeout(1500)
}

async function main() {
  const vite = await startVite(), browser = await launchBrowser()
  const maal = []
  try {
    for (const tema of ['lys', 'moerk']) {
      const seed = buildSeed({ now: AFTEN })
      seed.tables.weight_logs = []
      kostPakkeTilAtlet(seed.tables, { now: AFTEN })
      Object.assign(seed.tables.athletes[0], { goal: 'cut', kcal_target: 2600, protein_target: 180 })
      const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
      try {
        // Aften 8. dec.: atleten er logget ind, mister nettet og vejer sig.
        const k = await nyKontekst(browser, tema, AFTEN)
        await log(k.page, ATHLETE_USER, '[data-u5-today]')
        await k.ctx.setOffline(true)
        await k.page.getByLabel('Din kropsvægt i kg').fill('81,4')
        await k.page.getByRole('button', { name: /^Gem/ }).first().click()
        await k.page.waitForFunction(() => Object.keys(localStorage).some(n => n.startsWith('entropi_offline_weight:')), null, { timeout: 60000 }).catch(() => {})
        const lokal = await k.page.evaluate(() => Object.entries(localStorage).filter(([n]) => n.startsWith('entropi_offline_weight:')).map(([, v]) => v))
        console.log(`OFFLINE ${tema}: lokal=${JSON.stringify(lokal)} raekker=${mock.table('weight_logs').length}`)
        krav(mock.table('weight_logs').length === 0, `${tema}: intet må nå mocken offline`)
        krav(lokal.length === 1 && lokal[0].includes(IGAAR) && lokal[0].includes('81,4'), `${tema}: vægten skal ligge lokalt med i går: ${JSON.stringify(lokal)}`)

        // Morgen 9. dec.: samme telefon, nettet er tilbage, appen åbnes igen.
        await k.ctx.setOffline(false)
        await k.page.clock.setFixedTime(MORGEN)
        await k.page.goto(APP_URL, { timeout: 240000, waitUntil: 'domcontentloaded' })
        await k.page.locator('[data-u5-today]').first().waitFor({ state: 'visible', timeout: 60000 })
        await k.page.waitForTimeout(6000)
        const raekker = mock.table('weight_logs')
        console.log(`MORGEN ${tema}: ${JSON.stringify(raekker.map(r => [r.logged_at, r.weight]))}`)
        krav(raekker.length === 1, `${tema}: præcis én række (ingen dublet): ${raekker.length}`)
        krav(String(raekker[0].logged_at).slice(0, 10) === IGAAR && Math.abs(Number(raekker[0].weight) - 81.4) < 0.01, `${tema}: vejningen skal stå på i går: ${JSON.stringify(raekker)}`)
        krav(raekker.every(r => String(r.logged_at).slice(0, 10) !== IDAG), `${tema}: intet må stå på i dag`)
        const side = flad(await k.page.locator('body').innerText())
        krav(!/ikke gemt endnu|kunne ikke|fejl/i.test(side), `${tema}: ingen fejlbesked må vises: ${side.slice(0, 300)}`)
        const lokalEfter = await k.page.evaluate(() => Object.keys(localStorage).filter(n => n.startsWith('entropi_offline_weight:')))
        krav(lokalEfter.length === 0, `${tema}: den lokale kopi skal være glemt: ${lokalEfter}`)
        // Feltet forudfyldes af appen med seneste vejning ("Samme som sidst"); i dag står stadig uden vejning.
        const hjem = flad(await k.page.locator('[data-u5-today]').first().innerText())
        krav(/Mangler i dag: vægt/.test(hjem), `${tema}: i dag mangler stadig en vejning (gårsdagens må ikke tælle som i dag): ${hjem.slice(0, 200)}`)
        krav(!k.fejl.length, `${tema}: browserfejl ${k.fejl.join(' | ')}`)
        if (tema === 'lys') await k.page.screenshot({ path: join(OUT_DIR, 'vaegt-offline-3625-lys-390.png') })
        await k.ctx.close()
        maal.push({ tema, raekker: raekker.map(r => [r.logged_at, r.weight]) })

        // Coachen ser vejningen.
        const c = await nyKontekst(browser, tema, MORGEN)
        await log(c.page, COACH_USER, '[data-coach-idag]')
        await c.page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).click({ timeout: 15000 })
        await c.page.waitForTimeout(3000)
        await c.page.getByRole('button', { name: /Kost & mål/ }).first().click({ timeout: 15000 })
        await c.page.waitForTimeout(5000)
        const tekst = flad(await c.page.locator('body').innerText())
        console.log(`COACH ${tema}: ${tekst.slice(0, 300)}`)
        krav(/Seneste vejning 81,4 kg · 2026-12-08/.test(tekst), `${tema}: coachen skal se 81,4 kg fra i går: ${tekst}`)
        const scroll = await c.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
        krav(scroll[0] <= scroll[1], `${tema}: vandret scroll ${scroll}`)
        krav(!c.fejl.length, `${tema}: coach browserfejl ${c.fejl.join(' | ')}`)
        if (tema === 'moerk') await c.page.screenshot({ path: join(OUT_DIR, 'vaegt-offline-coach-3625-moerk-390.png') })
        await c.ctx.close()
      } finally { await mock.close?.().catch?.(() => {}) }
    }
    console.log('vaegt-offline-i-gaar-3625: PASS', JSON.stringify(maal))
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
}
main()
