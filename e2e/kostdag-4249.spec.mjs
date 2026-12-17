// 4249 (OVERDRAGELSE-20261214-15: "vejning, kcal, Ugen, indkøb skal virke hver dag"; Marc 15. dec.: "forvent ikke altid brugeren
// sætter sig og læser alt i kronologisk rækkefølge det skal være iniativt"). Én kostdag som atlet med godkendt plan ved 390 x 844:
// vej dig, se dagens kcal, marker et måltid spist i Ugen, ret gram, åbn indkøb fra i dag, og samme kcal i top (Kost i dag),
// kort (Ugens kort), dybde (Ugens måltid) og på Hjem. Hvert trin skrives PASS eller FAIL.
// Kør: E2E_VITE_PORT=5449 E2E_MOCK_PORT=8449 VITE_SUPABASE_URL=http://127.0.0.1:8449 node e2e/kostdag-4249.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'

const DAG = '2026-12-15', TID = DAG + 'T07:00:00Z', FASE = process.env.E2E_FASE || 'efter'
const SKAERM = process.env.E2E_SKAERM || OUT_DIR
mkdirSync(SKAERM, { recursive: true })
const s = seed('2026-12-14')
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = [], log = []
let ok = true
const noter = t => { log.push(t); console.log(t) }
const trin = (navn, betingelse, detalje = '') => { if (!betingelse) ok = false; noter(`| ${navn} | ${betingelse ? 'PASS' : 'FAIL'} | ${detalje.replace(/\n/g, ' ').replace(/\|/g, '/')} |`) }
const kcalAf = t => { const m = /(\d[\d.]*) af [\d.]+ kcal/.exec(t ?? ''); return m ? Number(m[1].replace(/\./g, '')) : null }
const tal = t => Number(String(t ?? '').replace(/\D/g, '')) || 0

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  page.on('pageerror', e => fejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') fejl.push('console: ' + m.text()) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  mock.setClock(TID)
  await page.clock.install({ time: new Date(TID) })
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  noter(`== ${FASE}: kostdag ${DAG} som atlet, 390 x 844 ==\n| trin | dom | set |\n|---|---|---|`)
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  const top = () => kost.locator('[data-kost-i-dag-tal]').innerText()
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  await page.waitForTimeout(1000)

  // 1. Vej dig.
  const lag = page.getByRole('button', { name: 'Log mad eller vægt i dag' })
  if (await lag.count()) await lag.click()
  await page.getByLabel('Vægt i kg').fill('82.3')
  await kost.getByRole('button', { name: 'Gem vægt' }).click()
  // 4336 (Marc 15. dec. 21:10, hver oplysning ét sted): tallet står i toppen; beskeden siger kun "Vægt gemt.".
  await kost.getByText('Vægt gemt.', { exact: true }).waitFor({ timeout: 10000 }).catch(() => {})
  const vaegt = await kost.locator('[data-kost-i-dag-vaegt]').innerText().catch(() => '')
  const vaegtTop = await kost.locator('[data-kost-vaegt-top]').innerText().catch(() => '')
  const vejninger = mock.table('weight_logs').filter(r => r.athlete_id === ATHLETE_ID && String(r.logged_at).startsWith(DAG))
  trin('1 vej dig', vaegtTop === '82,3 kg i dag' && vaegt.includes('Vægt gemt.') && vejninger.length === 1, `${vaegtTop} | ${vaegt.split('\n').join(' ')}; rækker ${vejninger.length}`)
  if (await page.getByRole('button', { name: 'Luk log for i dag' }).count()) await page.getByRole('button', { name: 'Luk log for i dag' }).click()

  // 2. Se dagens kcal.
  const start = await top()
  trin('2 dagens kcal', kcalAf(start) === 0, start)

  // 3. Marker et måltid spist i Ugen (kortet, dybden, Spist som planlagt).
  const ugen = page.locator('section[data-uge-overblik]')
  await ugen.locator('[data-maaltid-kort]').first().click()
  await ugen.locator('[data-maaltid-dybde]').waitFor()
  await ugen.getByRole('button', { name: 'Morgenmad: Spist som planlagt' }).click()
  await ugen.locator('[data-maaltid-dybde]').getByRole('status').filter({ hasText: 'Spist' }).waitFor({ timeout: 10000 }).catch(() => {})
  const dybdeSpist = tal(await ugen.locator('[data-maaltid-dybde] [data-dybde-tal] > div').first().locator('div').first().innerText())
  await ugen.locator('[data-maaltid-dybde] [data-tilbage]').click()
  await page.waitForTimeout(800)
  const topSpist = kcalAf(await top())
  trin('3 spist i Ugen', topSpist === 478 && dybdeSpist === 478, `top ${topSpist}, dybde ${dybdeSpist}`)

  // 4. Ret gram for det spiste måltid (308 g til 154 g).
  const ret = kost.getByRole('button', { name: 'Ret mængde: Morgenmad' })
  let retFundet = await ret.count() > 0
  if (!retFundet && await lag.count()) { await lag.click(); retFundet = await ret.count() > 0 }
  if (retFundet) {
    await ret.click()
    await kost.getByLabel('Ny mængde Morgenmad').waitFor({ timeout: 10000 })
    await page.keyboard.type('154'); await page.keyboard.press('Enter')
    await kost.getByRole('button', { name: 'Ret mængde: Morgenmad' }).filter({ hasText: '154 g' }).waitFor({ timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(800)
  }
  const topRet = kcalAf(await top())
  trin('4 ret gram', retFundet && topRet === 239, `Ret mængde fundet: ${retFundet}, top ${topRet}`)
  if (await page.getByRole('button', { name: 'Luk log for i dag' }).count()) await page.getByRole('button', { name: 'Luk log for i dag' }).click()

  // 5. Samme kcal i top, kort og dybde.
  const kortSpist = await ugen.locator('[data-maaltid-kort]').evaluateAll(ns => ns.filter(n => n.querySelector('[data-spist]'))
    .map(n => Number(n.querySelector('[data-kort-kcal]').textContent.replace(/\D/g, ''))))
  const kortSum = kortSpist.reduce((a, b) => a + b, 0)
  await ugen.locator('[data-maaltid-kort]').first().click()
  const dybde = ugen.locator('[data-maaltid-dybde]')
  await dybde.waitFor()
  const dybdeRet = tal(await dybde.locator('[data-dybde-tal] > div').first().locator('div').first().innerText())
  const dybdeGram = await dybde.locator('[data-ingredienser]').innerText()
  await page.screenshot({ path: join(SKAERM, `${FASE}-dybde-efter-ret-390.png`) })
  await dybde.locator('[data-tilbage]').click()
  await page.waitForTimeout(500)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-top-og-kort-390.png`) })
  trin('5 samme kcal top, kort, dybde', topRet === 239 && kortSpist.length === 1 && kortSum === 239 && dybdeRet === 239,
    `top ${topRet}, kort ${kortSpist.join('+') || 'intet spist kort'}, dybde ${dybdeRet}; dybdens gram: ${dybdeGram.split('\n').slice(0, 2).join(' ')}`)

  // 6. Åbn indkøb fra i dag.
  const lagKnap = page.locator('button[aria-controls^="kost-detaljer-"]')
  if (await lagKnap.count() && await lagKnap.getAttribute('aria-expanded') !== 'true') await lagKnap.click()
  if (await page.locator('[data-indkoeb-knap] button').count()) await page.locator('[data-indkoeb-knap] button').first().click()
  const indkoeb = page.locator('section[aria-label="Indkøb fra kostplanen"]').first()
  await indkoeb.locator('[data-shopping-complete="true"]').waitFor({ timeout: 20000 })
  const dage = await indkoeb.locator('input[aria-label^="Indkøb "]').evaluateAll(ns => ns.map(n => ({ dag: n.getAttribute('aria-label').replace('Indkøb ', ''), valgt: n.checked })))
  await indkoeb.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(SKAERM, `${FASE}-indkoeb-390.png`) })
  trin('6 indkøb fra i dag', dage.length === 6 && /tirsdag/i.test(dage[0].dag) && dage.every(d => d.valgt), dage.map(d => d.dag + (d.valgt ? ' valgt' : '')).join(', '))
  const topTekst = await top(), topIndkoeb = kcalAf(topTekst)
  trin('7 kcal følger med efter indkøb', topIndkoeb === 239, `top ${topIndkoeb}`)

  // 8. Hjem viser samme dagstal.
  await page.getByRole('button', { name: 'Hjem', exact: true }).first().click()
  const hjem = page.locator('[data-hjem-kost-tal]').first()
  await hjem.waitFor({ timeout: 20000 }).catch(() => {})
  const hjemTekst = await hjem.innerText().catch(() => '')
  await page.screenshot({ path: join(SKAERM, `${FASE}-hjem-390.png`) })
  // 4249: Hjem viste planens proteinmål (72), Kost i dag coachens (160); samme dag skal have samme mål begge steder.
  const proteinMaalAf = t => Number(/af ([\d.]+) g protein/.exec(t ?? '')?.[1]?.replace(/\./g, '')) || null
  trin('8 Hjem samme kcal og samme proteinmål', kcalAf(hjemTekst) === 239 && proteinMaalAf(hjemTekst) === proteinMaalAf(topTekst),
    `Hjem: ${hjemTekst || 'intet kosttal'}; Kost: ${topTekst}`)

  const bred = await page.evaluate(() => document.documentElement.scrollWidth)
  trin('9 ingen vandret rulning og ingen browserfejl', bred <= 390 && !fejl.length, `bredde ${bred}; fejl ${fejl.join(' / ').slice(0, 300)}`)
  await ctx.close()
} catch (e) { ok = false; noter('STOP: ' + String(e?.message ?? e).split('\n').slice(0, 4).join(' ')) } finally {
  noter(ok ? 'kostdag-4249: PASS' : 'kostdag-4249: FAIL')
  writeFileSync(join(SKAERM, `kostdag-4249-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
  process.exitCode = ok ? 0 : 1
}
