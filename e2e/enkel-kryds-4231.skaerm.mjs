// ORDRE 4231: krydset i enkel visning følger loggen (390 px, mock, syntetiske data).
// Atleten krydser sæt 1 af og trykker straks "Ikke lavet": sæt 1 skrives én gang (sprunget over, den sidste handling).
// Derefter Ret, "Fortryd spring over" på sæt 1 i fuld visning og tilbage: boksen for sæt 1 er tom uden genindlæsning.
// Kør: E2E_VITE_PORT=5231 E2E_MOCK_PORT=8231 VITE_SUPABASE_URL=http://127.0.0.1:8231 node e2e/enkel-kryds-4231.skaerm.mjs
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  const s = buildSeed(); s.tables.exercise_logs = []
  const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage()
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  const raekker = n => mock.table('exercise_logs').filter(r => r.exercise_id === EXERCISE_ID && r.set_number === n)
  try {
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Program', exact: true }).first().waitFor({ state: 'visible', timeout: 25000 })
    await page.getByRole('button', { name: 'Program', exact: true }).first().evaluate(el => el.click())
    const pas = page.locator(`[data-enkel-visning] [data-enkel-pas="${SESSION_ID}"]`).first()
    await pas.waitFor({ state: 'visible', timeout: 25000 })
    const boks = n => pas.locator(`[data-enkel-saet="${n}"]`).first()
    const vis = async () => { await pas.evaluate(el => el.scrollIntoView({ block: 'start' })); await page.evaluate(() => window.scrollBy(0, -80)); await page.waitForTimeout(300) }

    await boks(1).click()
    kraev(await boks(1).getAttribute('data-tilstand') === 'venter', 'sæt 1 er krydset (venter)')
    await pas.locator('[data-enkel-ikke-lavet]').click()
    await page.waitForTimeout(11500)
    kraev(await boks(1).getAttribute('data-tilstand') === 'sprunget', 'den sidste handling vises: sæt 1 sprunget over')
    kraev(raekker(1).length === 1 && raekker(1)[0].skipped === true, `sæt 1 skrevet én gang (${raekker(1).length} række)`)
    await vis()
    await page.screenshot({ path: join(OUT_DIR, '4231-efter-ikke-lavet.png'), fullPage: false })

    await pas.locator('[data-enkel-ret]').click()
    await page.locator('[data-enkel-ret-visning]').waitFor({ state: 'visible', timeout: 15000 })
    const fortryd = page.getByRole('button', { name: /^Fortryd spring over.*sæt 1$/ }).first()
    await fortryd.waitFor({ state: 'visible', timeout: 15000 })
    await fortryd.click()
    for (let i = 0; i < 40 && raekker(1).length > 0; i++) await page.waitForTimeout(250)
    kraev(raekker(1).length === 0, 'sæt 1 er slettet i loggen via Ret')
    await page.waitForTimeout(800)
    await page.locator('[data-enkel-tilbage]').click()
    await pas.waitFor({ state: 'visible', timeout: 15000 })
    kraev(await boks(1).getAttribute('data-tilstand') === 'tom', 'sæt 1 er tomt igen uden genindlæsning')
    kraev(await boks(2).getAttribute('data-tilstand') === 'sprunget', 'sæt 2 står stadig som sprunget over')
    await vis()
    await page.screenshot({ path: join(OUT_DIR, '4231-efter-boks-tom.png'), fullPage: false })
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: enkel visning, krydset følger loggen 4231')
