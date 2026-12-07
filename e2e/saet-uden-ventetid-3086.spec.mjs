// ORDRE 3086: atleten venter ikke på "Gemmer sættet" mellem sæt (390 px, mock med 1,5 s forsinket gemning).
// Sættet står som klaret straks, næste sæt kan trykkes med det samme, to hurtige tryk giver to rækker i
// rækkefølge, og en fejlet gemning ruller sættet tilbage med en synlig besked.
// Kør: E2E_VITE_PORT=5386 E2E_MOCK_PORT=8986 VITE_SUPABASE_URL=http://127.0.0.1:8986 node e2e/saet-uden-ventetid-3086.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const FORSINKELSE = 1500
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const mockUrl = `http://127.0.0.1:${MOCK_PORT}`
const raekker = async () => (await (await fetch(`${mockUrl}/__e2e/table?name=exercise_logs`)).json()).filter(r => !r.skipped)
const s = buildSeed({ withLogs: true }); s.tables.exercise_logs = []
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
const page = await ctx.newPage()
await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
// Hver skrivning af et sæt svarer først efter 1,5 s, som en langsom mobilforbindelse.
await page.route(/\/rest\/v1\/exercise_logs/, async route => {
  if (route.request().method() !== 'GET') await new Promise(r => setTimeout(r, FORSINKELSE))
  await route.continue()
})
const saet = n => page.getByText(`Sæt ${n} af 4`, { exact: true })
const godkend = page.locator('form.registration-card button.approve')
// Tid fra tryk på Godkend til næste sæts knap er synlig og kan trykkes.
async function tryk(naeste) {
  const t0 = Date.now()
  await godkend.tap()
  await saet(naeste).waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForFunction(() => { const b = document.querySelector('form.registration-card button.approve'); return b && !b.disabled }, null, { timeout: 10000 })
  return Date.now() - t0
}
try {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
  await saet(1).waitFor({ state: 'visible' })

  // 1) To hurtige tryk: sæt 1 og straks sæt 2.
  const t1 = await tryk(2)
  const tekst = await page.locator('[data-announce]').textContent()
  const t2 = await tryk(3)
  console.log(`MAALT ventetid sæt 1 til knap klar: ${t1} ms, sæt 2: ${t2} ms`)
  kraev(t1 < 800, `sæt 2 kan trykkes inden for 800 ms (${t1} ms) trods ${FORSINKELSE} ms forsinkelse`)
  kraev(t2 < 800, `sæt 3 kan trykkes inden for 800 ms (${t2} ms)`)
  kraev(!/Vent på svar/.test(tekst || ''), `ingen "Vent på svar" i vejen (${tekst})`)
  await page.screenshot({ path: join(OUT_DIR, 'saet-3086-straks-390.png'), fullPage: false })
  // Begge sæt skal nå serveren, før fejlen sættes op (sæt 2 sendes først, når sæt 1 er gemt).
  for (let i = 0; i < 60 && (await raekker()).length < 2; i++) await page.waitForTimeout(250)
  await page.waitForTimeout(500)
  const efterTo = await raekker()
  const nr = efterTo.map(r => r.set_number)
  kraev(efterTo.length === 2 && nr.includes(1) && nr.includes(2), `præcis to rækker, sæt 1 og 2 (${JSON.stringify(nr)})`)
  const r1 = efterTo.find(r => r.set_number === 1), r2 = efterTo.find(r => r.set_number === 2)
  kraev(r1 && r2 && Date.parse(r1.logged_at) <= Date.parse(r2.logged_at), 'sæt 1 er logget før sæt 2')

  // 2) Fejlet gemning: sæt 3 svarer med fejl og går tilbage til ikke klaret med synlig besked.
  await fetch(`${mockUrl}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pathPrefix: '/rest/v1/exercise_logs', method: 'POST', mode: '500', times: 50 }) })
  await godkend.tap()
  await saet(4).waitFor({ state: 'visible', timeout: 3000 }).then(() => kraev(true, 'sæt 3 står klaret straks'),
    () => kraev(false, 'sæt 3 står klaret straks'))
  await saet(3).waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForFunction(() => !/Gemmer/.test(document.querySelector('[data-announce]')?.textContent || ''), null, { timeout: 15000 })
  const besked = `${await page.locator('[data-announce]').textContent()} ${await page.locator('[role="alert"], .error-status, [data-error]').allTextContents().catch(() => [])}`
  console.log('Besked efter fejl:', besked)
  kraev(/ikke gemt|Prøv igen|Venter på net|ikke bekræftet/.test(besked), 'fejlen er synlig ved sæt 3')
  await page.screenshot({ path: join(OUT_DIR, 'saet-3086-fejl-390.png'), fullPage: false })
  const efterFejl = await raekker()
  kraev(!efterFejl.some(r => r.set_number === 3 && r.exercise_id === r1?.exercise_id && efterFejl.filter(x => x.set_number === 3).length > 1),
    'ingen dublet af sæt 3')
  kraev(new Set(efterFejl.map(r => `${r.exercise_id}_${r.set_number}`)).size === efterFejl.length, 'ingen dubletter i exercise_logs')
} catch (err) {
  console.error('FEJL:', err.message); fejl++
} finally {
  await browser.close(); await vite.stop(); await mock.close()
}
console.log(fejl ? `${fejl} fejl` : 'alt OK')
process.exit(fejl ? 1 : 0)
