// ORDRE 3504: atleten logger to sæt uden net, fortryder det ene, og går online; serveren skal have præcis ét sæt.
// Samme med langsomt net (svar efter SLOW_NET_MS). 390 px, lys og mørk, syntetiske data, kun mock.
// Kør: E2E_VITE_PORT=5504 E2E_MOCK_PORT=8904 VITE_SUPABASE_URL=http://127.0.0.1:8904 node e2e/saet-offline-fortryd-3504.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const mockUrl = `http://127.0.0.1:${MOCK_PORT}`
const alle = async () => (await (await fetch(`${mockUrl}/__e2e/table?name=exercise_logs`)).json()).filter(r => r.exercise_id === EXERCISE_ID)
const raekker = async () => (await alle()).filter(r => !r.skipped)
const venteTil = async (pred, ms = 30000) => { for (let t = 0; t < ms; t += 250) { if (pred(await raekker())) return true; await new Promise(r => setTimeout(r, 250)) } return false }
let mock

async function koer(tema, net) {
  const tag = `${tema}-${net}`
  const s = buildSeed({ withLogs: true }); s.tables.exercise_logs = []
  mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: tema === 'lys' ? 'light' : 'dark' })
  const page = await ctx.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  const sider = []
  if (net === 'langsomt') {
    // Skrivninger af sæt svarer først efter SLOW_NET_MS (8 s) og lidt til: appen viser sættet lokalt og venter.
    await page.route(/\/rest\/v1\/exercise_logs/, async route => {
      if (route.request().method() !== 'GET') await new Promise(r => setTimeout(r, 9000))
      await route.continue().catch(() => {})
    })
  }
  page.on('pageerror', e => sider.push(e.message))
  try {
    await page.goto(APP_URL, { timeout: 120000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
    const saet = n => page.getByText(`Sæt ${n} af 4`, { exact: true })
    await saet(1).waitFor({ state: 'visible', timeout: 15000 })
    // Entropi 2 tilbyder ikke sæt 2, før sæt 1 er bekræftet: uden net bliver sæt 1 stående som "Venter på net".
    // Derfor logges sæt 1 med net, og fortrydelsen (Fortryd spring over, appens eneste fortryd af et gemt sæt) sker uden net.
    await page.locator('[data-field="weight"]').fill('82,5')
    await page.locator('form.registration-card button.approve').tap()
    await saet(2).waitFor({ state: 'visible', timeout: 40000 })
    kraev(await venteTil(r => r.length === 1, 40000), `${tag}: sæt 1 er på serveren`)
    await page.waitForTimeout(700) // setTapGuard
    // 'offline-kø': hele springet og fortrydelsen sker uden net (køpost erstattes af sletning). 'offline': springet er
    // bekræftet, fortrydelsen sker uden net og skal afvises ærligt, og et nyt tryk med net sletter rækken.
    if (net === 'offline-koe') await ctx.setOffline(true)
    await page.getByRole('button', { name: 'Spring sættet over', exact: true }).click()
    const fortryd = page.getByRole('button', { name: /Fortryd spring over/ })
    if (net === 'offline-koe') {
      // Et spring i køen bekræftes ikke og kan ikke fortrydes endnu: appen siger det og viser ingen Fortryd.
      await page.getByText(/Spring over venter på net/).first().waitFor({ state: 'visible', timeout: 15000 })
      kraev(await fortryd.count() === 0, `${tag}: ingen Fortryd på et spring, der venter i køen`)
      kraev((await alle()).length === 1, `${tag}: intet spring nåede serveren uden net`)
      await page.screenshot({ path: join(OUT_DIR, `saet-3504-${tag}-390.png`) })
      await ctx.setOffline(false)
    }
    await fortryd.waitFor({ state: 'visible', timeout: 40000 })
    await page.waitForTimeout(net === 'langsomt' ? 10000 : 1000)
    if (net === 'offline') await ctx.setOffline(true)
    await page.waitForTimeout(700)
    await fortryd.click()
    if (net === 'offline') {
      await page.waitForTimeout(2500)
      kraev((await alle()).some(r => r.skipped && r.set_number === 2), `${tag}: serveren ændres ikke, mens netværket er af`)
      kraev(await page.getByText(/kunne ikke bekræftes|Tjek din forbindelse|ikke bekræftet/).first().isVisible(), `${tag}: atleten ser, at fortrydelsen ikke gik igennem`)
      kraev(await fortryd.isEnabled(), `${tag}: Fortryd-knappen er låst op igen`)
      await page.screenshot({ path: join(OUT_DIR, `saet-3504-${tag}-390.png`) })
      await ctx.setOffline(false)
      await page.waitForTimeout(1500); await fortryd.click()
    }
    const slettet = await (async () => { for (let t0 = 0; t0 < 60000; t0 += 500) { if (!(await alle()).some(r => r.skipped)) return true; await page.waitForTimeout(500) } return false })()
    await page.waitForTimeout(net === 'langsomt' ? 12000 : 4000) // tid til at et genafspillet spring over ville dukke op
    const endelig = await alle()
    kraev(slettet && endelig.length === 1 && endelig[0].set_number === 1 && !endelig[0].skipped, `${tag}: serveren har præcis ét sæt, sæt 1, intet sprunget (${JSON.stringify(endelig.map(r => [r.set_number, r.skipped]))})`)
    kraev(endelig[0]?.weight === 82.5, `${tag}: sæt 1 har vægten 82,5`)
    kraev(await saet(2).isVisible({ timeout: 20000 }), `${tag}: sæt 2 står åbent igen i appen`)
    kraev((await page.evaluate(() => document.documentElement.scrollWidth)) <= 391, `${tag}: ingen vandret rul ved 390 px`)
    kraev(sider.length === 0, `${tag}: ingen pageerror (${sider.join('|')})`)
    if (net === 'langsomt' && tema === 'moerk') await page.screenshot({ path: join(OUT_DIR, `saet-3504-${tag}-390.png`) })
  } catch (err) {
    console.error(`FEJL ${tag}:`, err.message); fejl++
    await page.screenshot({ path: join(OUT_DIR, `saet-3504-${tag}-fejl.png`) }).catch(() => {})
  } finally {
    await ctx.close()
    await mock.close()
  }
}
try {
  for (const tema of ['lys', 'moerk']) for (const net of ['offline', 'offline-koe', 'langsomt']) await koer(tema, net)
} finally {
  await browser.close(); await vite.stop()
}
console.log(fejl ? `${fejl} fejl` : 'alt OK')
process.exit(fejl ? 1 : 0)
