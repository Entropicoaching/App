// ORDRE 2725: atleten paa ferie bliver ikke bedt om vaegt og dagsform ("Mangler i dag"), og coachens ugerapport kalder ikke ferien tabt ("0 af N planlagt") (mock, 390x844, lys, fast ur).
// Egen koersel: E2E_VITE_PORT=5325 E2E_MOCK_PORT=8925 VITE_SUPABASE_URL=http://127.0.0.1:8925 node e2e/ny-klient-ferie-mangler-2725.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const DAG0 = new Date('2026-12-01T08:00:00Z')
const SLUT = '2026-12-08'
const DAG1 = new Date('2026-12-09T08:00:00Z')
const flad = t => t.replace(/\s+/g, ' ')
const dump = process.env.DUMP

async function aabn(browser, bruger, ur, vent) {
  const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
  const page = await ctx.newPage(); page.setDefaultTimeout(12000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  await page.clock.setFixedTime(ur)
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await vent(page)
  await page.waitForTimeout(1500)
  return { ctx, page, fejl }
}
const tekst = async page => flad(await page.locator('body').innerText())

async function main() {
  const seed = buildSeed({ now: DAG0 })
  Object.assign(seed.tables.athletes.find(x => x.id === ATHLETE_ID), { status: 'ferie', vacation_until: SLUT })
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const brud = []; const maal = {}
  const tjek = (ok, txt) => { if (!ok) brud.push(txt) }
  try {
    let { ctx, page, fejl } = await aabn(browser, ATHLETE_USER, DAG0, p => p.locator('body').getByText(/ferie/i).first().waitFor({ timeout: 30000 }))
    maal.atletHjem = await tekst(page)
    await page.screenshot({ path: join(OUT_DIR, '2725-atlet-hjem-ferie.png') })
    tjek(fejl.length === 0, `atlet pageerror: ${fejl.join(' | ')}`)
    await ctx.close()
    ;({ ctx, page, fejl } = await aabn(browser, COACH_USER, DAG0, p => p.locator('[data-coach-idag]').first().waitFor({ timeout: 30000 })))
    await page.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await page.waitForTimeout(1000)
    maal.coach = await tekst(page)
    await page.screenshot({ path: join(OUT_DIR, '2725-coach-ugerapport-ferie.png') })
    tjek(fejl.length === 0, `coach pageerror: ${fejl.join(' | ')}`)
    await ctx.close()
    tjek(/Du er på ferie til 8\. dec\./.test(maal.atletHjem), 'atletens Hjem viser ikke ferie til 8. dec.')
    tjek(!/Mangler i dag/.test(maal.atletHjem), 'atletens Hjem siger "Mangler i dag" under ferie')
    tjek(!/0 af \d+/.test(maal.atletHjem), 'atletens Hjem viser "0 af N" under ferie')
    tjek(!/NaN|undefined|\[object|null/.test(maal.atletHjem + maal.coach), 'NaN/undefined/null i teksten')
    tjek(/Ferie til 8\/12/.test(maal.coach), 'coachens forside viser ikke "Ferie til 8/12"')
    tjek(!/Pas påbegyndt: 0 af/.test(maal.coach), 'coachens ugerapport siger "Pas påbegyndt: 0 af N planlagt" under ferie')
    tjek(/På ferie til 8\/12/.test(maal.coach), 'coachens ugerapport viser ikke "På ferie til 8/12"')
  } finally {
    console.log(JSON.stringify(maal, null, 1)); console.log('BRUD', JSON.stringify(brud)); if (brud.length) process.exitCode = 1; else console.log('ny-klient-ferie-mangler-2725: OK')
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
