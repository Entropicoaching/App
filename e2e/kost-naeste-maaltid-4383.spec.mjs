// 4383 (overdragelsen 14. til 15. dec., prioritet 1: kost testugen skal virke hver dag; fund i 4379: "kl. 21 viser Kost i dag
// stadig Næste: Morgenmad, når kun et senere måltid er spist"): Kost i dag vælger næste måltid efter planens rækkefølge og tiden.
// Syntetisk "Atlet N", mandag 21. dec. ved 390 x 844 med dansk tid mod mocken. Planen: Morgenmad, Frokost, Mellemmåltid, Aftensmad.
//   07:00 intet spist: Næste er Morgenmad.
//   13:00 intet spist: Morgenmad er forbi; Næste er ikke Morgenmad.
//   21:00 kun Aftensmad spist: Næste er ikke Morgenmad (og ingen tidligere måltider foreslås efter dagens sidste måltid).
//   21:00 alle spist: kortet siger, at dagen er klaret.
// Kør: E2E_VITE_PORT=5383 E2E_MOCK_PORT=8383 VITE_SUPABASE_URL=http://127.0.0.1:8383 node e2e/kost-naeste-maaltid-4383.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5383'
process.env.E2E_MOCK_PORT ||= '8383'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { join } = await import('node:path')
const { mkdirSync, writeFileSync } = await import('node:fs')
const { ATHLETE_ID, ATHLETE_USER } = await import('./fixtures.mjs')
const { seed: kostSeed } = await import('./kost-testuge-4229.seed.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.argv[2] || join(OUT_DIR, '4383')
mkdirSync(DIR, { recursive: true })

const log = []
let fejl = 0
const noter = t => { log.push(t); console.log(t) }
const kraev = (ok, tekst) => { noter((ok ? 'OK   ' : 'FEJL ') + tekst); if (!ok) fejl++ }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()
const MANDAG = '2026-12-21'
const MAALTIDER = ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad']
// Dansk vintertid er UTC+1: 07:00 = 06:00Z.
const kl = time => new Date(`${MANDAG}T${String(time - 1).padStart(2, '0')}:00:00Z`)

function seed() {
  const s = kostSeed(MANDAG, new Date('2026-12-20T18:00:00Z')), t = s.tables
  for (const a of t.athletes) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet N' })
  t.athletes = t.athletes.filter(a => a.id === ATHLETE_ID)
  // Aftensmad som dagens sidste måltid (samme varer som Frokost).
  for (const v of t.kostplan_v1_versions) {
    v.meals.push({ ...structuredClone(v.meals[1]), name: 'Aftensmad' })
    v.calculation_basis = { opskrift_ids: [...v.calculation_basis.opskrift_ids, null] }
  }
  return s
}

async function side(browser, mock, now) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
  await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const page = await ctx.newPage(); page.setDefaultTimeout(20000)
  const sidefejl = []
  page.on('pageerror', e => sidefejl.push(e.message))
  await page.clock.install({ time: now })
  mock.setClock(now.toISOString())
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}
async function flyt(page, mock, now) {
  mock.setClock(now.toISOString())
  await page.clock.setSystemTime(now)
  await page.reload({ timeout: 90000 })
}
async function atletKost(page) {
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 30000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  await page.waitForTimeout(1200)
  return kost
}
// Næste-knappen: tekst uden pil, eller null uden knap.
async function naeste(kost) {
  const knap = kost.locator('[data-kost-naeste]')
  return await knap.count() ? flad(await knap.locator('span').first().innerText()).replace(/ ›$/, '') : null
}
// Ugens måltidskort for i dag: rettens navn pr. måltid (samme navn som Næste-knappen).
async function spist(page, i) {
  const ugen = page.locator('section[data-uge-overblik]')
  await ugen.waitFor({ timeout: 15000 })
  await ugen.locator('[data-maaltid-kort]').nth(i).click()
  await ugen.locator('[data-maaltid-dybde]').waitFor()
  await ugen.getByRole('button', { name: `${MAALTIDER[i]}: Spist som planlagt` }).click()
  await ugen.locator('[data-maaltid-dybde]').getByRole('status').filter({ hasText: 'Spist' }).waitFor({ timeout: 10000 }).catch(() => {})
  await ugen.locator('[data-tilbage]').click()
  await page.waitForTimeout(600)
}

const mock = createMockSupabase(seed())
await mock.listen(MOCK_PORT)
const vite = await startVite()
const browser = await launchBrowser()
try {
  const { ctx, page, sidefejl } = await side(browser, mock, kl(7))
  try {
    // 07:00 intet spist: Næste er Morgenmad.
    let kost = await atletKost(page)
    const n07 = await naeste(kost)
    noter('07:00 Næste: ' + n07)
    const morgen = n07
    kraev(!!n07 && /^Næste: /.test(n07), `07:00 intet spist: Næste-knappen står (${n07})`)
    const kort = await page.locator('section[data-uge-overblik] [data-maaltid-kort]').allInnerTexts().catch(() => [])
    noter('Ugens kort: ' + kort.map(flad).join(' | '))
    // Ugen folder måltidet, som Næste-knappen viser, til én linje; de andre kort nævner deres ret.
    const ret = morgen?.replace(/^Næste: /, '').replace(/(\.{3}|…)$/, '')
    kraev(kort.length === 4 && /^Morgenmad ›$/.test(flad(kort[0])) && !!ret && !kort.slice(1).some(k => flad(k).includes(ret)),
      `07:00 intet spist: Næste er Morgenmad (${morgen}; ${kort.map(flad).join(' | ')})`)

    // 13:00 intet spist: Morgenmad er forbi.
    await flyt(page, mock, kl(13))
    kost = await atletKost(page)
    const n13 = await naeste(kost)
    noter('13:00 Næste: ' + n13)
    kraev(!!n13 && n13 !== morgen, `13:00 intet spist: Næste er ikke Morgenmad (${n13})`)

    // 21:00 kun Aftensmad spist.
    await flyt(page, mock, kl(21))
    kost = await atletKost(page)
    await spist(page, 3)
    const logs = mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === MANDAG)
    kraev(logs.length === 1, `21:00: kun Aftensmad i meal_logs (${logs.length})`)
    await flyt(page, mock, kl(21))
    kost = await atletKost(page)
    const n21 = await naeste(kost)
    const tekst21 = flad(await kost.innerText().catch(() => ''))
    noter('21:00 kun Aftensmad spist, Næste: ' + n21 + ' | ' + tekst21.slice(0, 300))
    kraev(n21 !== morgen, `21:00 kun Aftensmad spist: Næste er ikke Morgenmad (${n21})`)
    kraev(n21 === null, `21:00 kun Aftensmad spist: ingen tidligere måltider foreslås efter dagens sidste (${n21})`)
    kraev(!/Alle dagens måltider fra planen er spist/.test(tekst21), '21:00 kun Aftensmad spist: kortet siger ikke, at alt er spist')
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(DIR, '1-atlet-kl21-kun-aftensmad-390.png') })

    // 21:00 alle spist: dagen er klaret.
    for (const i of [0, 1, 2]) await spist(page, i)
    await flyt(page, mock, kl(21))
    kost = await atletKost(page)
    const nAlle = await naeste(kost)
    const tekstAlle = flad(await kost.innerText().catch(() => ''))
    noter('21:00 alle spist, Næste: ' + nAlle + ' | ' + tekstAlle.slice(0, 300))
    kraev(nAlle === null && await kost.locator('[data-kost-alt-spist]').count() === 1, `21:00 alle spist: "Alle dagens måltider fra planen er spist." (${nAlle})`)
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen vandret rulning')
    kraev(sidefejl.length === 0, 'ingen sidefejl ' + sidefejl.join(' | '))
  } finally { await ctx.close() }
} catch (error) {
  noter('STOP: ' + String(error?.message ?? error).split('\n').slice(0, 3).join(' ')); fejl++
} finally {
  writeFileSync(join(DIR, 'kost-naeste-maaltid-4383.txt'), log.join('\n') + '\n')
  await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop?.()
}
if (fejl) { console.error(`kost-naeste-maaltid-4383: FAIL (${fejl})`); process.exit(1) }
console.log('kost-naeste-maaltid-4383: PASS')
