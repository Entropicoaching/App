// ORDRE 3626: coachen opretter en atlet. Dobbeltklik giver én atlet; en fejlende oprettelse giver én dansk besked og frigiver knappen; næste forsøg lykkes.
// Mock, syntetiske atleter, 390x844, lys og mørk (MOERK=1). Højst 3 skærmbilleder.
// Kør: E2E_VITE_PORT=5626 E2E_MOCK_PORT=8926 VITE_SUPABASE_URL=http://127.0.0.1:8926 node e2e/opret-atlet-dobbelt-3626.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOERK = process.env.MOERK === '1'
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser(); const fejl = []
  const antal = navn => mock.table('athletes').filter(a => a.name === navn).length
  const skaerm = (page, navn) => page.screenshot({ path: join(OUT_DIR, `opret-atlet-3626-${navn}-${MOERK ? 'moerk' : 'lys'}.png`) })
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: MOERK ? 'dark' : 'light' })
    const coach = await ctx.newPage(); coach.setDefaultTimeout(60000); coach.on('pageerror', e => fejl.push(e.message))
    await coach.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await coach.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 300000 })
    await coach.locator('#athlete-auth-email').fill(COACH_USER.email)
    await coach.locator('#athlete-auth-password').fill(COACH_USER.password)
    await coach.getByRole('button', { name: 'Log ind' }).click()
    const aabn = async navn => {
      await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 180000 })
      await coach.getByPlaceholder('For- og efternavn').fill(navn)
    }

    // 1. Dobbeltklik: én atlet.
    await aabn('Atlet Dobbelt')
    // 3664: tre klik i samme opgave (som to render-udgaver af handlerne); et enkelt dblclick fanges af disabled-knappen og var groen uden 3595.
    await coach.getByRole('button', { name: 'Opret nu', exact: true }).evaluate(b => { b.click(); b.click(); b.click() })
    await coach.getByText(/Atlet Dobbelt er oprettet/).first().waitFor()
    await coach.waitForTimeout(800)
    krav(antal('Atlet Dobbelt') === 1, `dobbeltklik gav ${antal('Atlet Dobbelt')} atleter`)
    await skaerm(coach, '1-dobbeltklik')

    // 2. Fejlende mock: én dansk besked, modalen står, knappen er fri, ingen atlet.
    await coach.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 300000 })
    await aabn('Atlet Fejl')
    await fetch(`http://127.0.0.1:${MOCK_PORT}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pathPrefix: '/rest/v1/athletes', method: 'POST', mode: '500', times: 1 }) })
    const knap = coach.getByRole('button', { name: 'Opret nu', exact: true })
    await knap.click()
    const besked = coach.getByText(/Kunne ikke oprette atlet/)
    await besked.first().waitFor()
    krav(await besked.count() === 1, `forventede én fejlbesked, fandt ${await besked.count()}`)
    krav(/Kunne ikke oprette atlet: .*[a-zæøå]/i.test(await besked.first().innerText()), 'fejlbeskeden er ikke dansk tekst')
    await knap.waitFor()
    krav(await knap.isEnabled(), 'Opret nu er ikke frigivet efter fejl')
    krav(antal('Atlet Fejl') === 0, 'atleten blev oprettet trods fejl')
    await skaerm(coach, '2-fejl')

    // 3. Igen: lykkes, præcis én atlet.
    await knap.click()
    await coach.getByText(/Atlet Fejl er oprettet/).first().waitFor()
    await coach.waitForTimeout(800)
    krav(antal('Atlet Fejl') === 1, `genforsøg gav ${antal('Atlet Fejl')} atleter`)
    krav(await coach.evaluate(() => document.documentElement.scrollWidth <= 391), 'vandret scroll ved 390 px')
    krav(!fejl.length, `browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
  } catch (e) {
    const pages = browser.contexts().flatMap(c => c.pages()); if (pages[0]) console.error('SIDE:', (await pages[0].locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400))
    throw e
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main().then(() => { console.log('GRØN', MOERK ? 'mørk' : 'lys'); process.exit(0) }, e => { console.error('FEJL:', e.message); process.exit(1) })
