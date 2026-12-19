// 4426 kontrol: atlet på en dag efter den sendte uges slut (uge 14. til 20. dec., i dag 22. dec.) ved 390 px mod mocken.
// Hjem må ikke vise dagens kost, og Kost må ikke vise retter fra den gamle uge. Som modprøve: 16. dec. viser planen.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { seed } from './indkoeb-scroll-4293.seed.mjs'
const SKAERM = process.env.E2E_SKAERM || OUT_DIR
mkdirSync(SKAERM, { recursive: true })
const vite = await startVite(), browser = await launchBrowser(), log = []
let ok = true
const noter = t => { log.push(t); console.log(t) }
async function dag(navn, tid, forventPlan) {
  const s = seed('2026-12-14')
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
  await mock.listen(MOCK_PORT)
  const fejl = []
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  try {
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    page.on('pageerror', e => fejl.push(e.message))
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    mock.setClock(tid); await page.clock.install({ time: new Date(tid) })
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Kost', exact: true }).first().waitFor({ timeout: 30000 })
    await page.waitForTimeout(3000)
    const hjemKost = await page.getByRole('button', { name: /dagens kost/i }).count()
    const hjemTekst = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    noter(`${navn} Hjem: knap 'dagens kost' ${hjemKost}; 'Din kostplan i dag' ${hjemTekst.includes('Din kostplan i dag') ? 'ja' : 'nej'}`)
    await page.screenshot({ path: join(SKAERM, `${navn}-hjem-390.png`), fullPage: true })
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click()
    await page.waitForTimeout(3000)
    const kostTekst = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    // Før 4426 stod banneret over den gamle uges retter ("Næste: ..." og måltiderne); ingen plan betyder tekst og ingen ret.
    const ingenPlan = /Ingen kostplan|Ny kostuge er på vej/.test(kostTekst) && !/Næste:|Morgenmad|Frokost|Aftensmad/.test(kostTekst)
    noter(`${navn} Kost: ingen plan/ny uge-tekst ${ingenPlan ? 'ja' : 'nej'}; uddrag: ${kostTekst.slice(0, 400)}`)
    await page.screenshot({ path: join(SKAERM, `${navn}-kost-390.png`), fullPage: true })
    const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
    noter(`${navn} scrollWidth ${bredde}; browserfejl: ${fejl.join(' | ') || 'ingen'}`)
    if (bredde > 390 || fejl.length) ok = false
    // Hjems knap kræver også et pas i dag, som mockens atlet ikke har; Hjem bedømmes kun på, at der intet kostkort er efter ugen.
    if (forventPlan ? ingenPlan : (!ingenPlan || hjemKost)) { ok = false; noter(`${navn}: FORKERT`) }
  } catch (e) { ok = false; noter(`${navn} FEJL: ` + String(e?.message ?? e).split('\n')[0]) } finally {
    await ctx.close(); await mock.close?.()
  }
}
try {
  await dag('efter-uge', '2026-12-22T11:00:00Z', false)
  await dag('i-ugen', '2026-12-16T11:00:00Z', true)
} finally {
  noter(ok ? 'PASS' : 'FAIL')
  writeFileSync(join(SKAERM, 'kontrol-log.txt'), log.join('\n'))
  await browser.close(); await vite.stop()
}
