// ORDRE 4273: atleten vejer sig over en uge (én dag springes over) i Kost; ugens snit og ændring mod ugen før
// står ét sted uden scroll ved 390 px, og coachen ser de samme tal synligt. Mock, opdigtede tal, uret styres i prøven.
// Koersel: E2E_VITE_PORT=5573 E2E_MOCK_PORT=8573 VITE_SUPABASE_URL=http://127.0.0.1:8573 node e2e/vejning-uge-4273.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER, ATHLETE_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const flad = t => t.replace(/\s+/g, ' ').trim()
const kl9 = dag => new Date(`${dag}T09:00:00+01:00`)
// Ugen før (2. til 8. dec.): syv vejninger på 82,4 kg, lagt i mocken.
const UGEN_FOER = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08']
// Denne uge (9. til 15. dec.): atleten vejer seks dage i appen; 12. dec. springes over.
const VEJNINGER = [['2026-12-09', '82,0'], ['2026-12-10', '81,8'], ['2026-12-11', '81,6'], ['2026-12-13', '81,4'], ['2026-12-14', '81,2'], ['2026-12-15', '81,0']]
// Snit = 489 / 6 = 81,5 kg (ikke / 7); ændring 81,5 mod 82,4 = 0,9 kg lavere.
const SNIT = '81,5', AENDRING = '0,9'
// 4279: samme linje med samme ord hos atlet (Kost i dag), Hjem og coach.
const LINJE = `Snit 7 dage: ${SNIT} kg, ${AENDRING} kg lavere end ugen før`
const SIDSTE = kl9('2026-12-15')
// 4297: opdigtede måltider i coachens 7 dage (9. til 15. dec.): fem loggede dage, 2000, 2500 (to måltider), 2400, 2500
// og 2350 kcal giver snit 11.750 / 5 = 2.350 kcal, samme tal som Kost & mål.
const MAALTIDER = [['2026-12-09', 2000], ['2026-12-10', 1500], ['2026-12-10', 1000], ['2026-12-11', 2400], ['2026-12-13', 2500], ['2026-12-15', 2350]]
const KOSTLINJE = 'Kost: 5 af 7 dage logget, snit 2.350 kcal'

async function nyKontekst(browser, nu) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.clock.setFixedTime(nu)
  return { ctx, page, fejl }
}

async function log(page, bruger, ventPaa) {
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator(ventPaa).first().waitFor({ state: 'visible', timeout: 25000 })
  await page.waitForTimeout(1000)
}

async function aabnKost(page) {
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click()
  await page.locator('[data-kost-i-dag-vaegt]').waitFor({ timeout: 20000 })
  await page.waitForFunction(() => !/Henter vægt/.test(document.querySelector('[data-kost-i-dag-vaegt]')?.innerText || ''), null, { timeout: 15000 })
}

async function main() {
  const vite = await startVite(), browser = await launchBrowser()
  const seed = buildSeed({ now: kl9('2026-12-09') })
  seed.tables.weight_logs = UGEN_FOER.map((dag, i) => ({ id: `vejning-4273-${i}`, athlete_id: ATHLETE_ID, weight: 82.4, logged_at: dag, created_at: `${dag}T07:00:00.000Z` }))
  kostPakkeTilAtlet(seed.tables, { now: kl9('2026-12-09') })
  seed.tables.meal_logs = [...(seed.tables.meal_logs ?? []), ...MAALTIDER.map(([dag, kcal], i) => ({ id: `00000000-0000-4000-8000-00000004297${i}`,
    athlete_id: ATHLETE_ID, date: dag, meal: 'Opdigtet måltid', kcal, protein: 40, carb: 200, fat: 60, created_at: `${dag}T12:00:00.000Z` }))]
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  try {
    // Atleten vejer sig hver morgen i Kost i dag; uret flyttes dag for dag.
    for (const [dag, kg] of VEJNINGER) {
      mock.setClock?.(kl9(dag).toISOString())
      const k = await nyKontekst(browser, kl9(dag))
      await log(k.page, ATHLETE_USER, '[data-u5-today]')
      await aabnKost(k.page)
      await k.page.getByLabel('Vægt i kg').fill(kg)
      await k.page.getByRole('button', { name: /^Gem vægt/ }).click()
      // 4336: står tallet i toppen, siger beskeden kun "Vægt gemt.".
      await k.page.getByText(/^Vægt gemt[.:]/).waitFor({ timeout: 15000 })
      krav(!k.fejl.length, `${dag}: browserfejl ${k.fejl.join(' | ')}`)
      await k.ctx.close()
    }
    const raekker = mock.table('weight_logs').filter(r => String(r.logged_at) >= '2026-12-09')
    console.log('UGEN', JSON.stringify(raekker.map(r => [String(r.logged_at).slice(0, 10), r.weight])))
    krav(raekker.length === 6, `seks vejninger denne uge, fandt ${raekker.length}`)
    krav(!raekker.some(r => String(r.logged_at).startsWith('2026-12-12')), '12. dec. skal være sprunget over')

    // Sidste dag: Kost viser snit og ændring ét sted, uden scroll.
    let k = await nyKontekst(browser, SIDSTE)
    await log(k.page, ATHLETE_USER, '[data-u5-today]')
    // 4279: Hjem viser samme linje i vægtkortet, samme beregning som Kost og coach.
    const hjem = k.page.locator('[data-hjem-uge-vaegt]')
    await hjem.waitFor({ timeout: 15000 })
    const hjemTekst = flad(await hjem.innerText())
    console.log('HJEM', hjemTekst)
    krav(hjemTekst === LINJE, `Hjem skal vise "${LINJE}": ${hjemTekst}`)
    krav(await hjem.isVisible(), 'Hjems ugelinje skal være synlig')
    await k.page.screenshot({ path: join(OUT_DIR, 'vejning-uge-4279-hjem-390.png') })
    await aabnKost(k.page)
    await k.page.evaluate(() => window.scrollTo(0, 0))
    const blok = k.page.locator('[data-kost-i-dag-vaegt] p').first()
    const blokTekst = flad(await blok.innerText())
    console.log('ATLET', blokTekst)
    krav(blokTekst.includes(`${SNIT} kg`), `atleten skal se ugens snit ${SNIT} kg (manglende dag tæller ikke): ${blokTekst}`)
    krav(blokTekst.includes(LINJE), `atleten skal se "${LINJE}" samme sted: ${blokTekst}`)
    const boks = await blok.boundingBox()
    krav(boks && boks.y >= 0 && boks.y + boks.height <= 844, `snit og ændring skal ses uden scroll ved 390 px: ${JSON.stringify(boks)}`)
    // Samme tal står kun ét synligt sted på Kost.
    const synligeSnit = await k.page.evaluate(snit => [...document.querySelectorAll('body *')]
      .filter(el => el.children.length === 0 && el.offsetParent !== null && (el.textContent || '').includes(`${snit} kg`)).length, SNIT)
    krav(synligeSnit === 1, `snittet ${SNIT} kg skal stå ét synligt sted på Kost, står ${synligeSnit} steder`)
    const scroll = await k.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
    krav(scroll[0] <= scroll[1], `vandret scroll ${scroll}`)
    krav(!k.fejl.length, `atlet browserfejl ${k.fejl.join(' | ')}`)
    await k.page.screenshot({ path: join(OUT_DIR, 'vejning-uge-4273-atlet-390.png') })
    await k.ctx.close()

    // Coachen ser de samme tal synligt, ikke under en fold.
    k = await nyKontekst(browser, SIDSTE)
    await log(k.page, COACH_USER, '[data-coach-idag]')
    await k.page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).click()
    await k.page.getByRole('button', { name: /Kost & mål/ }).first().click()
    const region = k.page.getByRole('region', { name: 'Kostmål og vægtgrundlag' })
    await region.waitFor({ timeout: 20000 })
    await k.page.waitForFunction(() => !/Indlæser vægtgrundlag/.test(document.querySelector('[data-entropi2-kost-maal]')?.innerText || ''), null, { timeout: 15000 })
    const coachTekst = flad(await region.innerText())
    console.log('COACH', coachTekst.slice(0, 400))
    const coachSnit = region.getByText(new RegExp(`${SNIT} kg · 6 vejedage`))
    krav(await coachSnit.count() === 1, `coachen skal se snittet ${SNIT} kg · 6 vejedage én gang: ${coachTekst}`)
    krav(await coachSnit.isVisible(), `coachens snit ${SNIT} kg må ikke ligge under en lukket fold`)
    krav(coachTekst.includes(`${AENDRING} kg lavere end ugen før`), `coachen skal se ændringen med samme ord som atleten: ${coachTekst}`)
    krav(coachTekst.includes('gns. 2.350 kcal'), `Kost & mål skal vise samme kostsnit som atletkortet: ${coachTekst}`)
    krav(!new RegExp(`[−-]${AENDRING} kg`).test(coachTekst), `coachen må ikke se fortegnstallet −${AENDRING} kg: ${coachTekst}`)
    krav(!k.fejl.length, `coach browserfejl ${k.fejl.join(' | ')}`)
    await coachSnit.scrollIntoViewIfNeeded()
    await k.page.screenshot({ path: join(OUT_DIR, 'vejning-uge-4273-coach-390.png') })
    await k.ctx.close()

    // 4285: coachens atletkort (Flere tal) viser aldrig et fortegnstal for vægten; findes linjen, er det Kosts ord.
    k = await nyKontekst(browser, SIDSTE)
    await log(k.page, COACH_USER, '[data-coach-idag]')
    await k.page.locator('summary[aria-label="Flere tal for Testatlet"]').first().click()
    const kort = k.page.locator('[data-u11-flere] [data-coach-athlete-workspace]').first()
    await kort.waitFor({ timeout: 20000 })
    const kortTekst = flad(await kort.innerText())
    console.log('ATLETKORT', kortTekst.slice(0, 300))
    krav(!/Vægttrend[: ]*[+−-]\d|ugesnit/.test(kortTekst), `atletkortet må ikke vise fortegnstal eller "ugesnit": ${kortTekst}`)
    // 4291: forsiden læser nu vejningerne selv, så linjen skal stå i kortet med Kosts ord.
    krav(kortTekst.includes(`Vægttrend: ${AENDRING} kg lavere end ugen før`), `atletkortet skal vise vægtlinjen med Kosts ord: ${kortTekst}`)
    const kortScroll = await k.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
    krav(kortScroll[0] <= kortScroll[1], `vandret scroll på coachens forside ${kortScroll}`)
    krav(!k.fejl.length, `atletkort browserfejl ${k.fejl.join(' | ')}`)
    // 4297: ugens kost står lige under vægtlinjen, fra de rigtige måltidslogs.
    await k.page.locator('[data-coach-kost-uge]').first().waitFor({ timeout: 15000 })
    const kortTekst2 = flad(await kort.innerText())
    console.log('ATLETKORT KOST', kortTekst2.slice(0, 300))
    krav(kortTekst2.includes(KOSTLINJE), `atletkortet skal vise "${KOSTLINJE}": ${kortTekst2}`)
    const vIdx = kortTekst2.indexOf('Vægttrend:'), kIdx = kortTekst2.indexOf(KOSTLINJE)
    krav(vIdx >= 0 && kIdx > vIdx, `kostlinjen skal stå under vægtlinjen: ${kortTekst2}`)
    krav(await k.page.locator('[data-coach-kost-uge]').first().isVisible(), 'kostlinjen skal være synlig i den åbne fold')
    await kort.scrollIntoViewIfNeeded()
    await k.page.screenshot({ path: join(OUT_DIR, 'vejning-uge-4291-atletkort-390.png') })
    await k.page.locator('[data-coach-kost-uge]').first().scrollIntoViewIfNeeded()
    await k.page.screenshot({ path: join(OUT_DIR, 'atletkort-kost-390.png') })
    await k.ctx.close()
    console.log('vejning-uge-4273: PASS')
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await mock.close?.().catch?.(() => {}); await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
}
main()
