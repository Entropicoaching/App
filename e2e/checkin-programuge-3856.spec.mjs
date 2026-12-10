// ORDRE 3856 (Marc 10. dec., dom 3667): check-in følger programugen, også når den ikke starter mandag. Programugen starter
// onsdag 9. dec.; atleten gemmer en kladde søndag 23:58, uret går over midnat til mandag uden genindlæsning, og det er
// stadig samme check-in (samme kladde), og Send giver én række for programugen (week_start er mandagen i den kalenderuge,
// hvor programugen starter, fordi weekly_checkin_v1 kræver mandag). Før: mandag gav nyt tomt kort og en række for 14. dec.
// Mock, 390x844, lys og mørk, kun syntetiske data.
// Egen kørsel: E2E_VITE_PORT=5856 E2E_MOCK_PORT=8856 VITE_SUPABASE_URL=http://127.0.0.1:8856 node e2e/checkin-programuge-3856.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const SOENDAG_2358 = new Date('2026-12-13T22:58:00Z') // 23:58 dansk tid, søndag 13. dec.
const PROGRAMSTART = '2026-12-09' // onsdag
const rows = mock => mock.table('weekly_checkin_v1').filter(r => r.athlete_id === ATHLETE_ID)

async function until(fn, timeout = 10000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
}
async function openCheckIn(page) {
  const mere = page.locator('summary', { hasText: 'Mere i dag' }).first()
  await mere.waitFor({ state: 'visible', timeout: 20000 })
  if (!(await page.locator('[data-home-mere][open]').count())) await mere.click()
  const card = page.locator('[data-home-checkin]')
  if (!(await page.locator('[data-home-checkin][open]').count())) await card.locator(':scope > summary').click()
  await card.getByRole('button', { name: 'Send til coach', exact: true }).waitFor({ state: 'visible' })
  return card
}

async function main() {
  const seed = buildSeed({ now: SOENDAG_2358 })
  seed.tables.weeks[0].start_date = PROGRAMSTART
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    const varm = await browser.newPage(); await varm.goto(APP_URL, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {}); await varm.close()

    for (const scheme of ['light', 'dark']) {
      const first = scheme === 'light'
      const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme })
      await ctx.addInitScript(({ id }) => {
        try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
        localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      }, { id: ATHLETE_ID })
      const page = await ctx.newPage(); page.setDefaultTimeout(15000)
      page.on('pageerror', e => fejl.push(`${scheme}: ${e.message}`))
      await page.clock.install({ time: SOENDAG_2358 })
      await page.goto(APP_URL)
      mock.setClock(await page.evaluate(() => new Date().toISOString()))
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()

      const foer = rows(mock).length
      const card = await openCheckIn(page)
      await card.getByLabel('Søvn (timer pr. nat)').fill('7')
      await card.getByLabel('Energi', { exact: true }).selectOption('4')
      await card.getByRole('button', { name: 'Gem kladde', exact: true }).click()
      await card.getByText(/Kladde gemt på denne enhed/).first().waitFor({ state: 'attached' })
      if (first) await page.screenshot({ path: join(OUT_DIR, 'checkin-programuge-3856-01-soendag.png'), fullPage: true })

      await page.clock.fastForward('04:00')
      const nu = await page.evaluate(() => new Date().toISOString())
      assert.ok(nu >= '2026-12-13T23:00:00' && nu < '2026-12-14T00:30:00', `uret er over midnat (${nu})`)
      await page.waitForTimeout(500)
      const kortet = await openCheckIn(page)
      assert.equal(await kortet.getByLabel('Energi', { exact: true }).inputValue(), '4', 'mandag er samme programuge: kladden står i formen')
      const nogler = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('entropi2:checkin:v1:')))
      assert.ok(nogler.every(k => k.endsWith(':2026-12-07')), `kun programugens nøgle, ingen ny for 14. dec. (${nogler})`)
      if (first) await page.screenshot({ path: join(OUT_DIR, 'checkin-programuge-3856-02-mandag.png'), fullPage: true })

      mock.setClock(nu)
      await kortet.getByRole('button', { name: 'Send til coach', exact: true }).click()
      await until(() => rows(mock).length === foer + 1)
      const ny = rows(mock).at(-1)
      console.log(`${scheme}: række week_start=${ny.week_start} sent_at=${ny.sent_at} energi=${ny.energy}`)
      assert.equal(ny.week_start, '2026-12-07', 'rækken hører til programugen fra onsdag 9. dec.')
      assert.equal(ny.energy, 4, 'svaret fra søndag er med')
      await page.waitForTimeout(800)
      assert.equal(rows(mock).filter(r => r.week_start === '2026-12-14').length, 0, 'ingen række for kalenderugen fra 14. dec.')
      assert.equal(rows(mock).length, foer + 1, 'præcis én ny række')
      await page.locator('[data-home-checkin]').getByText(/Sendt til din coach/).first().waitFor({ state: 'attached' })
      if (first) await page.screenshot({ path: join(OUT_DIR, 'checkin-programuge-3856-03-sendt.png'), fullPage: true })
      await ctx.close()
      mock.table('weekly_checkin_v1').splice(0)
    }
    assert.deepEqual(fejl, [], 'ingen sidefejl')
    console.log('GRØN: check-in følger programugen fra onsdag over søndag midnat, én række pr. programuge, lys og mørk.')
    process.exitCode = 0
  } catch (err) {
    console.error('\nFEJL:', err.message)
    process.exitCode = 1
  } finally {
    await browser.close()
    await vite.stop()
    await mock.close()
  }
}

main()
