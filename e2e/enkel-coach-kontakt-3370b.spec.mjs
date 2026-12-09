// ORDRE 3370b: coachen slår enkel visning til og fra pr. atlet i profilen (1280 px); atleten følger coachens valg (390 px). Mock.
// Egen kørsel: E2E_VITE_PORT=5370 E2E_MOCK_PORT=8370 VITE_SUPABASE_URL=http://127.0.0.1:8370 node e2e/enkel-coach-kontakt-3370b.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER, SESSION_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const UD = process.env.UD || 'plan3370b'
mkdirSync(UD, { recursive: true })

async function coachVaelger(browser, valg, billede) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const ud = {}
  try {
    const page = await ctx.newPage(); page.setDefaultTimeout(12000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-coach-idag]').waitFor({ timeout: 25000 })
    await page.getByRole('button', { name: /Åbn programmet for Atlet W/ }).first().click()
    const gruppe = page.locator('[data-coach-enkel-visning]')
    await gruppe.waitFor({ state: 'visible' })
    ud.foer = await gruppe.getAttribute('data-coach-enkel-visning')
    await gruppe.getByRole('button', { name: valg, exact: true }).click()
    await gruppe.getByRole('status').waitFor({ state: 'visible' })
    ud.efter = await gruppe.getAttribute('data-coach-enkel-visning')
    ud.trykket = await gruppe.getByRole('button', { name: valg, exact: true }).getAttribute('aria-pressed')
    ud.bredde = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    if (billede) await gruppe.screenshot({ path: join(UD, billede) })
    ud.fejl = fejl
  } finally { await ctx.close() }
  return ud
}

async function atletSer(browser, egetValg, billede) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const ud = {}
  try {
    await ctx.addInitScript(({ id, eget }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      if (eget) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID, eget: egetValg })
    const page = await ctx.newPage(); page.setDefaultTimeout(12000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
    // Listen hentes lazy; fuld visning giver ingen pasliste inden for 8 s.
    ud.enkel = await page.locator(`[data-enkel-pas="${SESSION_ID}"]`).waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)
    ud.bredde = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    if (billede) await page.screenshot({ path: join(UD, billede) })
    ud.fejl = fejl
  } finally { await ctx.close() }
  return ud
}

async function main() {
  const mock = createMockSupabase(kostSeed()); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const r = {}
  try {
    r.atletFoer = await atletSer(browser, false)
    r.coachTil = await coachVaelger(browser, 'Til', 'coach-1280-til.png')
    r.atletTil = await atletSer(browser, false, 'atlet-390-coach-til.png')
    r.coachFra = await coachVaelger(browser, 'Fra')
    r.atletFra = await atletSer(browser, true)
    r.coachAtlet = await coachVaelger(browser, 'Atletens valg')
    r.atletEget = await atletSer(browser, true)
  } finally { await browser.close(); await vite.stop(); await mock.close?.() }
  writeFileSync(join(UD, 'maal.json'), JSON.stringify(r, null, 1))
  console.log(JSON.stringify(r))
  for (const [navn, v] of Object.entries(r)) {
    assert.deepEqual(v.fejl, [], `${navn}: sidefejl`)
    assert.ok(v.bredde[0] <= v.bredde[1], `${navn}: vandret scroll`)
  }
  assert.equal(r.atletFoer.enkel, false, 'uden valg: fuld visning')
  assert.deepEqual([r.coachTil.foer, r.coachTil.efter, r.coachTil.trykket], ['atlet', 'til', 'true'])
  assert.equal(r.atletTil.enkel, true, 'coachen slog til: atleten ser enkel visning uden eget valg')
  assert.equal(r.coachFra.efter, 'fra')
  assert.equal(r.atletFra.enkel, false, 'coachen slog fra: vinder over atletens eget valg')
  assert.equal(r.coachAtlet.efter, 'atlet')
  assert.equal(r.atletEget.enkel, true, 'atletens valg igen: telefonens valg gælder')
  console.log('enkel-coach-kontakt-3370b: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
