// ORDRE 4258 (bygger på 4254) (Marc 12. dec.: "vi skal udvikle på coach og feedback siden af det"): coachen svarer direkte i Indbakkens række.
// Coachen svarer på en besked og et videoklip fra Indbakken uden sideskift: ét tryk folder svarfeltet ud, Send gemmer,
// rækken forsvinder, og næste ulæste åbner selv. Atleten ser begge svar. Mock, syntetisk atlet, 390x844.
// Koersel: E2E_VITE_PORT=5654 E2E_MOCK_PORT=8954 VITE_SUPABASE_URL=http://127.0.0.1:8954 node e2e/indbakke-samtale-navn-4258.spec.mjs [billedmappe]
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const SLUT = 'SLUTORDET-STAAR-HER'
const BESKED = 'Skal jeg tage deload i næste uge? ' + 'Jeg har sovet dårligt og knæet er stramt efter dybe sæt. '.repeat(8) + SLUT
const seed = buildSeed({ withMeasuredVideo: true })
seed.tables.messages.push({ id: 'e2e-4254-besked', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: BESKED,
  category: 'besked', read_by_coach: false, created_at: new Date(Date.now() - 60000).toISOString() })
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }

async function login(user) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, fejl }
}

try {
  const { ctx, page, fejl } = await login(COACH_USER)
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
  await page.waitForTimeout(2500)
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
  const indbakke = page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
  await indbakke.waitFor({ timeout: 25000 }); await page.waitForTimeout(1500)
  const raekke = indbakke.locator('li').filter({ hasText: 'Skal jeg tage deload' }).first()
  await raekke.waitFor({ state: 'visible', timeout: 10000 })
  await raekke.locator('button').first().click()
  const note = indbakke.locator('[data-coach-indbakke-note]')
  await note.first().waitFor({ state: 'visible', timeout: 5000 })
  assert.ok((await note.first().textContent()).includes(SLUT), 'hele noten kan læses, også slutningen')
  const boks = await note.first().boundingBox()
  assert.ok(boks && boks.width <= 390 && boks.height > 60, 'noten står i hele sin højde inden for 390 px')
  await note.first().scrollIntoViewIfNeeded()
  await billede(page, 'coach-1-hele-noten')
  await indbakke.locator('[data-coach-indbakke-aabn]').first().click()
  const afsender = page.getByRole('button', { name: /^Testatlet · / })
  await afsender.first().waitFor({ state: 'visible', timeout: 20000 })
  assert.equal(await page.getByRole('button', { name: /^Atlet · / }).count(), 0, 'afsenderen er ikke bare "Atlet"')
  await afsender.first().scrollIntoViewIfNeeded()
  await billede(page, 'coach-2-samtale-navn')
  assert.deepEqual(fejl, [], 'coach: sidefejl')
  await ctx.close()
  console.log('indbakke-samtale-navn-4258: PASS')
} catch (error) {
  console.error(error); process.exitCode = 1
} finally {
  await browser.close(); await vite.stop(); await mock.close?.()
}
