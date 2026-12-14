// KONTROL 4157: skærmbilleder. Brug: node kontrol-skaerm.mjs <rodmappe> <udmappe>
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const [root, ud] = process.argv.slice(2)
process.chdir(root)
const imp = f => import(pathToFileURL(path.join(root, 'e2e', f)).href)
const { createMockSupabase } = await imp('mock-supabase.mjs')
const { buildSeed } = await imp('fixtures.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await imp('harness.mjs')
const vite = await startVite()
const browser = await launchBrowser()
const mock = createMockSupabase(buildSeed())
await mock.listen(MOCK_PORT)
try {
  const nyside = async () => { const c = await browser.newContext({ viewport: { width: 390, height: 844 } }); return c.newPage() }
  let p = await nyside()
  await p.goto(APP_URL + '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')
  await p.waitForTimeout(3000)
  await p.screenshot({ path: path.join(ud, 'a-udloebet-link.png') })
  p = await nyside()
  await p.goto(APP_URL)
  await p.getByText('Glemt adgangskode?').click({ timeout: 15000 })
  await p.locator('#athlete-auth-email').fill('atlet@e2e.test')
  await p.getByRole('button', { name: /Send nulstillingslink/ }).click()
  await p.waitForTimeout(2500)
  await p.screenshot({ path: path.join(ud, 'b-glemt-kode.png') })
  p = await nyside()
  await p.goto(APP_URL + '#type=recovery&error=access_denied&error_code=otp_expired')
  await p.waitForTimeout(12000)
  await p.screenshot({ path: path.join(ud, 'c-udloebet-nulstilling.png') })
} finally {
  await browser.close().catch(() => {})
  await mock.close?.().catch?.(() => {})
  await vite.stop?.().catch?.(() => {})
  try { vite.kill?.() } catch {}
}
process.exit(0)
