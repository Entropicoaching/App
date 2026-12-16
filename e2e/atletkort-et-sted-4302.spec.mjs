// ORDRE 4302: coachens atletkort (Flere tal) viser kostdage, kcal-snit, ugens vægt og check-in højst én gang i folden ved 390 px.
// Mock med opdigtet atlet, vejninger og fem loggede kostdage lagt direkte i mocken; uret styres i prøven.
// Koersel: E2E_VITE_PORT=5602 E2E_MOCK_PORT=8602 VITE_SUPABASE_URL=http://127.0.0.1:8602 node e2e/atletkort-et-sted-4302.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, ATHLETE_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const flad = t => t.replace(/\s+/g, ' ').trim()
const kl9 = dag => new Date(`${dag}T09:00:00+01:00`)
const NU = kl9('2026-12-15')
// Opdigtede vejninger: ugen før 82,4 kg hver dag, denne uge seks vejninger (12. dec. springes over).
const UGEN_FOER = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'].map(d => [d, 82.4])
const VEJNINGER = [['2026-12-09', 82.0], ['2026-12-10', 81.8], ['2026-12-11', 81.6], ['2026-12-13', 81.4], ['2026-12-14', 81.2], ['2026-12-15', 81.0]]
// Fem loggede kostdage, snit 11.750 / 5 = 2.350 kcal.
const MAALTIDER = [['2026-12-09', 2000], ['2026-12-10', 1500], ['2026-12-10', 1000], ['2026-12-11', 2400], ['2026-12-13', 2500], ['2026-12-15', 2350]]
const KOSTLINJE = 'Kost: 5 af 7 dage logget, snit 2.350 kcal'

// Tæller synlige blade i folden, hvis tekst matcher.
const taelSynlige = (kort, kilde) => kort.evaluate((root, src) => {
  const re = new RegExp(src, 'i')
  return [...root.querySelectorAll('*')].filter(el => el.offsetParent !== null &&
    [...el.childNodes].some(n => n.nodeType === 3 && re.test(n.textContent || ''))).length
}, kilde)

async function main() {
  const vite = await startVite(), browser = await launchBrowser()
  const seed = buildSeed({ now: kl9('2026-12-09') })
  seed.tables.weight_logs = [...UGEN_FOER, ...VEJNINGER].map(([dag, kg], i) => ({ id: `vejning-4302-${i}`, athlete_id: ATHLETE_ID,
    weight: kg, logged_at: dag, created_at: `${dag}T07:00:00.000Z` }))
  kostPakkeTilAtlet(seed.tables, { now: kl9('2026-12-09') })
  seed.tables.meal_logs = [...(seed.tables.meal_logs ?? []), ...MAALTIDER.map(([dag, kcal], i) => ({ id: `00000000-0000-4000-8000-00000004302${i}`,
    athlete_id: ATHLETE_ID, date: dag, meal: 'Opdigtet måltid', kcal, protein: 40, carb: 200, fat: 60, created_at: `${dag}T12:00:00.000Z` }))]
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  mock.setClock?.(NU.toISOString())
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await page.clock.setFixedTime(NU)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-coach-idag]').first().waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(1000)
    await page.locator('summary[aria-label="Flere tal for Testatlet"]').first().click()
    const fold = page.locator('[data-u11-flere]').first()
    const kort = fold.locator('[data-coach-athlete-workspace]').first()
    await kort.waitFor({ timeout: 20000 })
    await page.locator('[data-coach-kost-uge]').first().waitFor({ timeout: 15000 })
    await page.waitForTimeout(800)
    const tekst = flad(await fold.innerText())
    console.log('FOLD', tekst)
    const taelling = {
      kostdage: await taelSynlige(fold, '(\\d) ?(af|/) ?7 (dage|kostdage)|kostdage'),
      kcalSnit: await taelSynlige(fold, '2\\.350 kcal'),
      ugensVaegt: await taelSynlige(fold, 'kg lavere end ugen før|Vægttrend'),
      checkIn: await taelSynlige(fold, 'check-?in'),
    }
    console.log('TAELLING', JSON.stringify(taelling))
    krav(tekst.includes(KOSTLINJE), `folden skal vise "${KOSTLINJE}": ${tekst}`)
    krav(tekst.includes('Vægttrend: 0,9 kg lavere end ugen før'), `folden skal vise vægtlinjen: ${tekst}`)
    const vIdx = tekst.indexOf('Vægttrend:'), kIdx = tekst.indexOf(KOSTLINJE)
    krav(kIdx > vIdx, `kostlinjen skal stå under vægtlinjen: ${tekst}`)
    for (const [navn, n] of Object.entries(taelling)) krav(n <= 1, `${navn} står ${n} gange i atletkortets fold: ${tekst}`)
    const scroll = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
    krav(scroll[0] <= scroll[1], `vandret scroll ${scroll}`)
    krav(!fejl.length, `browserfejl ${fejl.join(' | ')}`)
    await kort.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(OUT_DIR, 'efter-atletkort-390.png') })
    await ctx.close()
    console.log('atletkort-et-sted-4302: PASS')
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await mock.close?.().catch?.(() => {}); await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
}
main()
