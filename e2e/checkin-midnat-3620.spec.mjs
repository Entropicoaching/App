// ORDRE 3620: atleten har Hjem og check-in åben, uret går over midnat (søndag 23:58 til mandag 00:01 dansk tid)
// uden genindlæsning, og atleten sender. Rækken hører til rigtig dag og uge, og der er én række pr. uge.
// Mock, 390x844, lys og mørk, kun syntetiske data. Mocken har ingen unik nøgle; én række pr. uge bevises med rækketal.
// Egen kørsel: E2E_VITE_PORT=5620 E2E_MOCK_PORT=8620 VITE_SUPABASE_URL=http://127.0.0.1:8620 node e2e/checkin-midnat-3620.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const SOENDAG_2358 = new Date('2026-12-06T22:58:00Z') // 23:58 dansk tid, søndag 6. dec., ugen fra 30. nov.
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
  const seed = buildSeed()
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    // Varm Vite op, så første test ikke rammer den kolde start (tom side, 3584).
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
      // Uret går i takt med væggen, men starter 23:58 søndag og kan spoles over midnat.
      await page.clock.install({ time: SOENDAG_2358 })
      await page.goto(APP_URL)
      mock.setClock(await page.evaluate(() => new Date().toISOString()))
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()

      let nu2
      const foer = rows(mock).length
      const card = await openCheckIn(page)
      await card.getByLabel('Søvn (timer pr. nat)').fill('7')
      await card.getByLabel('Energi', { exact: true }).selectOption('4')
      await card.getByLabel('Stress').selectOption('2')
      await card.getByLabel('Smerte').selectOption('1')
      await card.getByRole('button', { name: 'Gem kladde', exact: true }).click()
      await card.getByText(/Kladde gemt på denne enhed/).first().waitFor({ state: 'attached' })
      if (first) await page.screenshot({ path: join(OUT_DIR, 'checkin-midnat-3620-01-23-58.png'), fullPage: true })

      // Over midnat uden genindlæsning (til 00:02 mandag dansk tid).
      await page.clock.fastForward('04:00')
      const nu = await page.evaluate(() => new Date().toISOString())
      assert.ok(nu >= '2026-12-06T23:00:00' && nu < '2026-12-07T00:30:00', `uret er over midnat (${nu})`)
      await page.waitForTimeout(500)
      const stadigAaben = await page.locator('[data-home-checkin]').count()
      assert.equal(stadigAaben, 1, 'check-in-kortet står stadig på siden efter midnat')
      // Ugen skifter: den gamle uges kladde ligger urørt på telefonen, den nye uge starter tom (nyt kort uden gammel tilstand).
      const nogler = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('entropi2:checkin:v1:')))
      assert.ok(nogler.some(k => k.includes('2026-11-30')), `kladden for ugen fra 30. nov. er bevaret (${nogler})`)
      const kortet = await openCheckIn(page)
      assert.equal(await kortet.getByLabel('Energi', { exact: true }).inputValue(), '4', 'svarene står stadig i formen efter midnat')
      assert.equal(rows(mock).length, foer, 'intet sendt over midnat uden at atleten trykker Send')
      if (first) await page.screenshot({ path: join(OUT_DIR, 'checkin-midnat-3620-02-efter-midnat.png'), fullPage: true })

      mock.setClock(nu2 = await page.evaluate(() => new Date().toISOString()))
      const kort = page.locator('[data-home-checkin]')
      await kort.getByRole('button', { name: 'Send til coach', exact: true }).click()
      await until(() => rows(mock).length === foer + 1)
      const ny = rows(mock).at(-1)
      console.log(`${scheme}: række week_start=${ny.week_start} sent_at=${ny.sent_at} energi=${ny.energy}`)
      assert.equal(new Date(`${ny.week_start}T00:00:00Z`).getUTCDay(), 1, 'week_start er en mandag')
      assert.equal(ny.week_start, '2026-12-07', 'efter midnat hører rækken til den nye uge')
      assert.ok(ny.sent_at >= '2026-12-06T23:00:00' && ny.sent_at < '2026-12-07T00:30:00', `mockens sent_at følger sidens ur (${ny.sent_at})`)
      assert.ok(Math.abs(Date.parse(ny.sent_at) - Date.parse(nu2)) < 20000, 'sent_at ligger tæt på sidens ur')
      const sendt = await page.locator('[data-home-checkin]').getByText(/Sendt til din coach/).first().innerText()
      console.log(`${scheme}: ${sendt}`)
      assert.match(sendt, /7\.? dec|7\/12|7\. december|mandag|man/i, `Sendt-teksten viser mandag 7. dec. (${sendt})`)
      assert.equal(ny.energy, 4, 'atletens svar fra før midnat er med')
      assert.equal(rows(mock).filter(r => r.week_start === ny.week_start).length, 1, 'én række pr. uge')
      await page.waitForTimeout(800)
      assert.equal(rows(mock).filter(r => r.week_start === '2026-11-30').length, 0, 'ingen række for den gamle uge')
      assert.equal(rows(mock).length, foer + 1, 'præcis én ny række')
      if (first) await page.screenshot({ path: join(OUT_DIR, 'checkin-midnat-3620-03-sendt.png'), fullPage: true })
      await ctx.close()
      // Mocken nulstilles til næste farvetilstand, så begge kørsler starter uden rækker.
      mock.table('weekly_checkin_v1').splice(0)
    }
    assert.deepEqual(fejl, [], 'ingen sidefejl')
    console.log('GRØN: check-in åben over midnat gemmer i den nye uge, én række pr. uge, lys og mørk.')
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
