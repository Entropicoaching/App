// ORDRE 2849: atletens Hjem ved 390 px, og Mere åben. Tæller også, hvad topbjælken og Mere indeholder.
// Egne porte: E2E_VITE_PORT, E2E_MOCK_PORT og VITE_SUPABASE_URL sættes af kalderen.
// Kør: node e2e/atlet-en-menu-2849.skaerm.mjs <billedmappe> <praefiks>
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/2849'
const PREFIX = process.argv[3] || 'efter'
mkdirSync(OUT, { recursive: true })

async function kor(browser, createMockSupabase, MOCK_PORT, APP_URL, tema) {
  const mock = createMockSupabase(buildSeed({ withLogs: true, withAnalyzedVideo: true }))
  await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  try {
    const page = await ctx.newPage()
    page.on('pageerror', err => console.error('[pageerror]', tema, err.message))
    await page.addInitScript(([t]) => {
      try { localStorage.setItem('entropi:tema', t) } catch {}
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {}
    }, [tema])
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Start dagens pas|Start næste pas/ }).first().waitFor({ state: 'visible', timeout: 20000 })
    const skip = page.getByRole('button', { name: /Spring over/ })
    if (await skip.count()) { await skip.first().click(); await page.waitForTimeout(400) }
    await page.waitForTimeout(800)
    const synlige = async navne => {
      const ud = {}
      for (const n of navne) ud[n] = await page.getByRole('button', { name: n, exact: true }).filter({ visible: true }).count()
      return ud
    }
    const navne = ['Mig', 'Konto', 'Skift til coach-visning', 'Se guiden igen', 'Log ud', 'Volumen', 'Mobilitet']
    console.log(tema, 'Hjem lukket', JSON.stringify(await synlige(navne)))
    if (tema === 'lys') await page.screenshot({ path: join(OUT, `${PREFIX}-hjem-lys.png`), fullPage: false })
    await page.locator('[data-entropi2-bundnav] summary').first().click(); await page.waitForTimeout(500)
    console.log(tema, 'Mere åben', JSON.stringify(await synlige(navne)))
    if (tema === 'moerk') await page.screenshot({ path: join(OUT, `${PREFIX}-mere-moerk.png`), fullPage: false })
    if (PREFIX === 'efter') {
      // To tryk: Mere, Mig.
      await page.getByRole('button', { name: 'Mig', exact: true }).first().click(); await page.waitForTimeout(800)
      console.log(tema, 'Mig åbner profil', await page.locator('[data-entropi2-profile]').count())
    }
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
}

async function main() {
  const { createMockSupabase } = await import('./mock-supabase.mjs')
  const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
  const vite = await startVite(); const browser = await launchBrowser()
  try { for (const tema of ['lys', 'moerk']) await kor(browser, createMockSupabase, MOCK_PORT, APP_URL, tema) }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
}
main().catch(err => { console.error(err); process.exit(1) })
