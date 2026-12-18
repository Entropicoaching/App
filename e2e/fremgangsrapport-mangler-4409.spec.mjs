// ORDRE 4409: tabellen fremgangsrapport_v1 findes ikke i prod endnu. Coachens atletkort og atletens Hjem og Fremgang
// maa hverken vise fejltekst, tom skaerm eller sidefejl. "Maanedsrapport" og "Dine rapporter" maa vaere skjult eller tomme.
// Koer: E2E_VITE_PORT=5409 E2E_MOCK_PORT=8409 VITE_SUPABASE_URL=http://127.0.0.1:8409 E2E_HIDE_TABLES=fremgangsrapport_v1 node e2e/fremgangsrapport-mangler-4409.spec.mjs
import { ATHLETE_ID, ATHLETE_USER, COACH_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
if (!(process.env.E2E_HIDE_TABLES || '').includes('fremgangsrapport_v1')) { console.error('Saet E2E_HIDE_TABLES=fremgangsrapport_v1'); process.exit(2) }
const FEJLTEKST = /(fejl|kunne ikke|error|undefined|\[object|relation .* does not exist|PGRST|42P01)/i

async function logInd(browser, user, height) {
  const ctx = await browser.newContext({ viewport: { width: 390, height }, hasTouch: true })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}
const synligTekst = page => page.evaluate(() => document.body.innerText)

const vite = await startVite(); const browser = await launchBrowser()
try {
  const s = buildSeed(); delete s.tables.fremgangsrapport_v1
  const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
  try {
    const c = await logInd(browser, COACH_USER, 1800)
    try {
      await c.page.getByText('Atleter', { exact: false }).first().waitFor({ state: 'visible', timeout: 30000 })
      const knap = c.page.locator(`[data-4408-rapport-knap="${ATHLETE_ID}"]`).first()
      await c.page.waitForTimeout(5000)
      console.log("INFO Maanedsrapport-knap findes:", await knap.count())
      if (await knap.count()) {
        await knap.click().catch(() => {})
        await c.page.waitForTimeout(2500)
      }
      const t = await synligTekst(c.page)
      kraev(t.trim().length > 200, `coachens skaerm er ikke tom (${t.trim().length} tegn)`)
      kraev(!FEJLTEKST.test(t.replace(/Opdigtet/g, '')), `ingen fejltekst hos coachen: ${(t.match(FEJLTEKST) || [])[0] || ''}`)
      kraev(c.sidefejl.length === 0, `ingen sidefejl hos coachen ${c.sidefejl.join(' | ')}`)
    } finally { await c.ctx.close() }
    const a = await logInd(browser, ATHLETE_USER, 844)
    try {
      await a.page.waitForTimeout(6000)
      let t = await synligTekst(a.page)
      kraev(t.trim().length > 100, `atletens Hjem er ikke tom (${t.trim().length} tegn)`)
      kraev(!FEJLTEKST.test(t), `ingen fejltekst paa Hjem: ${(t.match(FEJLTEKST) || [])[0] || ''}`)
      await a.page.getByText('Fremgang', { exact: true }).last().click()
      await a.page.waitForTimeout(4000)
      t = await synligTekst(a.page)
      kraev(t.trim().length > 100, `Fremgang er ikke tom (${t.trim().length} tegn)`)
      kraev(!FEJLTEKST.test(t), `ingen fejltekst under Fremgang: ${(t.match(FEJLTEKST) || [])[0] || ''}`)
      kraev(await a.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelaens rulning')
      kraev(a.sidefejl.length === 0, `ingen sidefejl hos atleten ${a.sidefejl.join(' | ')}`)
    } finally { await a.ctx.close() }
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: fremgangsrapport mangler 4409')
