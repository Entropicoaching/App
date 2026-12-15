// ORDRE 4190 · coachens push-kontakt under Indstillinger på forsiden. Skærmbilleder ved 390 og 1280 px.
// E2E_TILSTAND=fra (standard): tabellerne findes, kontakten er fra; et tryk uden udrullet u8-push giver forklaring og slår intet til.
// E2E_TILSTAND=til: kontakten er slået til fra en anden enhed; valgene vises. E2E_TILSTAND=mangler (med E2E_HIDE_TABLES=coach_push_v1,coach_push_enheder_v1): tabellerne findes ikke.
// Kørsel: E2E_VITE_PORT=5690 E2E_MOCK_PORT=8690 VITE_SUPABASE_URL=http://127.0.0.1:8690 [E2E_BREDDE=1280] [E2E_TILSTAND=til] node e2e/coach-push-4190.skaerm.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'

const DESKTOP = process.env.E2E_BREDDE === '1280'
const TILSTAND = process.env.E2E_TILSTAND || 'fra'
const LABEL = `${TILSTAND}-${DESKTOP ? 1280 : 390}`
const OUT = process.env.E2E_4190_OUT || join(ROOT, 'plan', '4190')

// 'mangler': mocken opretter ukendte tabeller tomme, så de skjules med E2E_HIDE_TABLES=coach_push_v1,coach_push_enheder_v1 på kommandolinjen.
function seed() {
  const data = buildSeed(), t = data.tables
  if (TILSTAND !== 'mangler') {
    t.coach_push_v1 = TILSTAND === 'til' ? [{ coach_id: COACH_USER.id, aktiv: true, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00:00', stille_til: '07:00:00' }] : []
    t.coach_push_enheder_v1 = TILSTAND === 'til' ? [{ coach_id: COACH_USER.id, endpoint: 'https://push.example.test/marcs-pc', p256dh: 'B' + 'a'.repeat(86), auth: 'c'.repeat(22) }] : []
  }
  return data
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: DESKTOP ? { width: 1280, height: 900 } : { width: 390, height: 844 }, colorScheme: 'dark' })
    // Som en telefon, der har sagt ja til notifikationer; headless Chromium siger ellers nej, og kortet viser den forklaring.
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'granted' }) } catch { /* uden Notification */ } })
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(m.text()) })
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const fold = page.locator('[data-coach-fold="indstillinger"]')
    await fold.waitFor({ state: 'attached', timeout: 30000 })
    assert.equal(await fold.evaluate(el => el.open), false, 'Indstillinger er lukket som standard')
    // Folden ligger nederst, efter Mere.
    const orden = await page.evaluate(() => ({ mere: document.querySelector('[data-coach-fold="mere"]')?.getBoundingClientRect().top, ind: document.querySelector('[data-coach-fold="indstillinger"]')?.getBoundingClientRect().top }))
    if (orden.mere != null) assert.ok(orden.mere < orden.ind, JSON.stringify(orden))
    await fold.locator('summary').click()
    const kort = page.locator('[data-coach-push]')
    await kort.waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForFunction(() => document.querySelector('[data-coach-push]')?.getAttribute('data-coach-push') !== 'loading', null, { timeout: 15000 })
    await kort.scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    const tilstand = await kort.getAttribute('data-coach-push')
    const kontakt = page.locator('[data-coach-push-kontakt]')
    if (TILSTAND === 'mangler') {
      assert.equal(tilstand, 'missing')
      assert.equal(await kontakt.getAttribute('aria-checked'), 'false')
      assert.equal(await kontakt.isDisabled(), true)
      await expectText(kort, /Push er ikke klar endnu/)
    } else if (TILSTAND === 'til') {
      assert.equal(tilstand, 'on')
      assert.equal(await kontakt.getAttribute('aria-checked'), 'true')
      await expectText(kort, /Denne enhed er ikke tilmeldt \(1 anden enhed er tilmeldt\)/)
      assert.equal(await page.locator('[data-coach-push-valg]').count(), 6)
      await expectText(kort, /Intet push mellem 22\.00 og 07\.00/)
    } else {
      assert.equal(tilstand, 'off')
      assert.equal(await kontakt.getAttribute('aria-checked'), 'false')
      await expectText(kort, /Slå til, og du får ét samlet push/)
    }
    await page.screenshot({ path: join(OUT, `k-${LABEL}.png`), fullPage: false })
    if (TILSTAND === 'fra') {
      // Et tryk uden udrullet u8-push (mocken svarer 404): forklaring, kontakten forbliver fra, og intet er skrevet.
      await kontakt.click()
      await page.locator('[data-coach-push-besked]').waitFor({ state: 'visible', timeout: 15000 })
      await expectText(kort, /u8-push er ikke udrullet endnu/)
      await page.locator('[data-coach-push-besked]').scrollIntoViewIfNeeded()
      await page.waitForTimeout(300)
      assert.equal(await kontakt.getAttribute('aria-checked'), 'false')
      assert.equal(await kort.getAttribute('data-coach-push'), 'off')
      await page.screenshot({ path: join(OUT, `k-${LABEL}-tryk.png`), fullPage: false })
    }
    const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.equal(bred, 0, 'ingen vandret rulning')
    console.log(JSON.stringify({ label: LABEL, tilstand, fejl }))
    assert.deepEqual(fejl, [])
    console.log(`PASS coach-push-4190 ${LABEL}`)
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
async function expectText(locator, re) {
  const text = await locator.innerText()
  assert.match(text.replace(/\s+/g, ' '), re)
}
main().catch(err => { console.error(err); process.exit(1) })
