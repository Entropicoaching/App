// ORDRE 3643: coachens Fjern atlet. Afvist sletning (mocken sletter nul raekker uden fejl) giver én dansk besked og atleten staar paa listen; derefter en rigtig sletning, hvor atleten forsvinder.
// Mock, syntetiske atleter, 390x844, lys og moerk (MOERK=1). Hoejst 3 skaermbilleder.
// Koer: E2E_VITE_PORT=5643 E2E_MOCK_PORT=8943 VITE_SUPABASE_URL=http://127.0.0.1:8943 node e2e/slet-atlet-afvist-3643.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOERK = process.env.MOERK === '1'
const NAVN = 'Atlet Slet'
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = [{ id: '00000000-0000-4000-8000-000000003643', user_id: null, name: NAVN, coach_id: COACH_USER.id, email: null, status: 'active', hidden: false, snooze_until: null, competition_date: null, onboarding_completed_at: new Date().toISOString() }]
  t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser(); const fejl = []
  const antal = () => mock.table('athletes').filter(a => a.name === NAVN).length
  const skaerm = (page, navn) => page.screenshot({ path: join(OUT_DIR, `slet-atlet-3643-${navn}-${MOERK ? 'moerk' : 'lys'}.png`) })
  const nul = on => fetch(`http://127.0.0.1:${MOCK_PORT}/__e2e/delete-nul`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on }) })
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: MOERK ? 'dark' : 'light' })
    const coach = await ctx.newPage(); coach.setDefaultTimeout(60000); coach.on('pageerror', e => fejl.push(e.message))
    await coach.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await coach.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 300000 })
    await coach.locator('#athlete-auth-email').fill(COACH_USER.email)
    await coach.locator('#athlete-auth-password').fill(COACH_USER.password)
    await coach.getByRole('button', { name: 'Log ind' }).click()
    const aabnFjern = async () => {
      await coach.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).click({ timeout: 180000 })
      await coach.getByRole('button', { name: 'Fjern', exact: true }).click()
      await coach.getByText('Fjern atlet', { exact: true }).waitFor()
    }
    const bekraeft = () => coach.getByText('Fjern atlet', { exact: true }).locator('xpath=..').getByRole('button', { name: 'Fjern', exact: true }).click()

    // 1. Afvist: nul raekker slettet, én dansk besked, atleten er stadig i databasen og paa listen.
    await nul(true)
    await aabnFjern(); await bekraeft()
    const besked = coach.getByText(/Atleten blev ikke slettet/)
    await besked.first().waitFor()
    krav(await besked.count() === 1, `forventede én besked, fandt ${await besked.count()}`)
    krav(/ret til det/.test(await besked.first().innerText()), 'beskeden er ikke den danske afvisningstekst')
    krav(antal() === 1, 'atleten forsvandt trods afvisning')
    await skaerm(coach, '1-afvist')
    // tilbage paa listen: atleten staar der stadig
    await coach.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 300000 })
    await coach.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).waitFor({ timeout: 180000 })
    await skaerm(coach, '2-liste-stadig')

    // 2. Rigtig sletning: atleten forsvinder fra databasen og listen.
    await nul(false)
    await aabnFjern(); await bekraeft()
    await coach.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).waitFor({ state: 'detached' })
    await coach.waitForTimeout(800)
    krav(antal() === 0, 'atleten er ikke slettet i mocken')
    krav(await coach.getByText(/Atleten blev ikke slettet/).count() === 0, 'afvisningsbesked efter vellykket sletning')
    await skaerm(coach, '3-slettet')
    krav(await coach.evaluate(() => document.documentElement.scrollWidth <= 391), 'vandret scroll ved 390 px')
    krav(!fejl.length, `browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
  } catch (e) {
    const pages = browser.contexts().flatMap(c => c.pages()); if (pages[0]) console.error('SIDE:', (await pages[0].locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500))
    throw e
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main().then(() => { console.log('GRØN', MOERK ? 'mørk' : 'lys'); process.exit(0) }, e => { console.error('FEJL:', e.message); process.exit(1) })
