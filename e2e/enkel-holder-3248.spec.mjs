// ORDRE 3248: "Pas lavet" i enkel visning gemmer præcis én gang: (a) to hurtige tryk, (b) genindlæst 3 s efter trykket,
// (c) Fortryd efter 5 s. Mock, syntetisk atlet 390 px, tæller exercise_logs for passet.
// Egen kørsel: E2E_VITE_PORT=5248 E2E_MOCK_PORT=8248 VITE_SUPABASE_URL=http://127.0.0.1:8248 node e2e/enkel-holder-3248.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const logs = mock => mock.table('exercise_logs').filter(r => r.athlete_id === ATHLETE_ID)
const wait = ms => new Promise(r => setTimeout(r, ms))

async function aabn(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
  return { ctx, page }
}

async function login(page) {
  if (await page.locator('#athlete-auth-email').count()) {
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
  }
  await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
}

const cases = {
  async a(page) {
    const knap = page.locator('[data-enkel-pas-lavet]').first()
    const box = await knap.boundingBox()
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.click(x, y); await page.mouse.click(x, y)
    await wait(14000)
  },
  async b(page) {
    await page.locator('[data-enkel-pas-lavet]').first().click()
    await wait(3000)
    await page.reload(); await login(page)
    await wait(12000)
  },
  async c(page) {
    await page.locator('[data-enkel-pas-lavet]').first().click()
    await wait(5000)
    await page.locator('[data-enkel-fortryd]').click()
    await wait(8000)
  },
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const resultat = []
  try {
    for (const [navn, trin] of Object.entries(cases)) {
      const mock = createMockSupabase(buildSeed()); await mock.listen(MOCK_PORT)
      const { ctx, page } = await aabn(browser)
      try {
        await trin(page)
        const rk = logs(mock)
        const knapTilbage = await page.locator('[data-enkel-pas-lavet]').count()
        const lavet = await page.locator('[data-enkel-lavet]').count()
        const unik = new Set(rk.map(r => `${r.exercise_id}:${r.set_number}`)).size
        // 3255: noten på de gemte rækker (forventet kun 'Pas lavet').
        resultat.push({ tilfaelde: navn, raekker: rk.length, unikke: unik, knapTilbage, lavetVist: lavet, noter: [...new Set(rk.map(r => r.note))] })
      } finally { await ctx.close(); await mock.close?.() }
    }
  } finally { await browser.close(); await vite.stop() }
  console.log('RESULTAT ' + JSON.stringify(resultat))
}
main().catch(error => { console.error(error); process.exitCode = 1 })
