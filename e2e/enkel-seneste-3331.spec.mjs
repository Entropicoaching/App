// ORDRE 3331: ser atleten i Enkel visning coachens seneste besked som tekst, også når den er læst? Mock, syntetisk atlet 390 px, lys og mørk.
// Egen kørsel: E2E_VITE_PORT=5331 E2E_MOCK_PORT=8331 VITE_SUPABASE_URL=http://127.0.0.1:8331 node e2e/enkel-seneste-3331.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const TEKST = 'Hej, husk at hvile knæet i dag'

async function koer(browser, tema) {
  const seed = buildSeed({ now: FAST })
  seed.tables.messages.push({ id: '30000000-0000-4000-8000-000000003331', athlete_id: ATHLETE_ID, sender_role: 'coach',
    content: TEKST, read_at: '2026-12-02T07:30:00Z', created_at: '2026-12-02T07:00:00Z' })
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  try {
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
    const linje = page.locator('[data-enkel-seneste="besked"]')
    await linje.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
    const synlig = await linje.count(), tekst = synlig ? await linje.first().textContent() : ''
    const ulaest = await page.locator('[data-ny-besked]').count()
    if (process.env.E2E_SKAERM) await page.screenshot({ path: `${process.env.E2E_SKAERM}-${tema}.png` })
    if (synlig) { await linje.first().click(); await page.locator('[placeholder="Skriv en besked"]').waitFor({ state: 'visible' }) }
    return { tema, synlig, tekst, ulaest, aabnet: synlig > 0, fejl }
  } finally { await ctx.close(); await mock.close?.() }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser(); const res = []
  try { for (const tema of ['light', 'dark']) res.push(await koer(browser, tema)) } finally { await browser.close(); await vite.stop() }
  console.log('RESULTAT ' + JSON.stringify(res))
  for (const r of res) {
    assert.ok(r.synlig > 0, `${r.tema}: læst besked står som tekst`)
    assert.match(r.tekst, new RegExp(TEKST))
    assert.equal(r.ulaest, 0, `${r.tema}: ingen ulæst-linje for læst besked`)
    assert.ok(r.aabnet, `${r.tema}: ét tryk åbner samtalen`)
    assert.deepEqual(r.fejl, [])
  }
  console.log('enkel-seneste-3331: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
