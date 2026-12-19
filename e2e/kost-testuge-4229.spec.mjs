// 4229: kostens testuge, mandag til søndag som atlet i mocken ved 390 x 844. Hver dag: vejning, et planmåltid,
// ret gram, kcal og protein mod mål, Ugen (i morgen og et måltid med opskrift), indkøbsliste fra i dag.
// Uret i browseren og i mocken flyttes én dag ad gangen; samme mock hele ugen, så loggen bygges op som hos en rigtig atlet.
// Kør: E2E_VITE_PORT=5429 E2E_MOCK_PORT=8429 VITE_SUPABASE_URL=http://127.0.0.1:8429 node e2e/kost-testuge-4229.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed, plus, sendUge } from './kost-testuge-4229.seed.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const DAGE = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag']
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4229')
mkdirSync(SKAERM, { recursive: true })
// 4239: skærmbillede af Ugen, hvor kortene og summen viser de samme tal.
const SKAERM_4239 = process.env.E2E_SKAERM_4239 || join(ROOT, 'plan', '4239')
mkdirSync(SKAERM_4239, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }
const s = seed(MANDAG)
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let ok = true
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } }
let tryk = 0
const tryk1 = async loc => { tryk++; await loc.click({ timeout: 15000 }) }
const skriv = async (loc, v) => { tryk++; await loc.fill(String(v), { timeout: 15000 }) }
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  const page = await ctx.newPage()
  page.on('pageerror', e => fejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') fejl.push('console: ' + m.text()) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  const status = () => kost.locator('[data-kost-i-dag-tal]').innerText()
  for (let d = 0; d < 7; d++) {
    const dag = plus(MANDAG, d), tid = dag + 'T07:00:00Z'
    mock.setClock(tid)
    if (d === 0) {
      await page.clock.install({ time: new Date(tid) })
      await page.goto(APP_URL)
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
    } else {
      await page.clock.setSystemTime(new Date(tid))
      await page.reload()
    }
    tryk = 0
    noter(`\n== ${DAGE[d]} ${dag} ==`)
    await tryk1(page.getByRole('button', { name: 'Kost', exact: true }).first())
    await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
    const foer = await status()
    noter('start: ' + foer.replace(/\n/g, ' '))
    tjek(/I dag 0 af /.test(foer), `${DAGE[d]}: dagen starter på 0 kcal`)
    // 4241: vægt og planmåltider ligger bag knappen "Log mad eller vægt i dag"; åbnes hver dag, hvis loggen er lukket.
    const lag = page.getByRole('button', { name: 'Log mad eller vægt i dag' })
    if (await lag.count()) await tryk1(lag)
    // 1. Vejning.
    const kg = (82.4 - d * 0.1).toFixed(1)
    let t0 = tryk
    await skriv(page.getByLabel('Vægt i kg'), kg)
    await tryk1(kost.getByRole('button', { name: 'Gem vægt' }))
    const kgDansk = Number(kg).toLocaleString('da-DK', { maximumFractionDigits: 1 })
    // 4336 (Marc 15. dec. 21:10, hver oplysning ét sted): tallet står i toppen ("82,3 kg i dag"); beskeden siger kun "Vægt gemt.".
    await kost.getByText('Vægt gemt.', { exact: true }).waitFor({ timeout: 10000 }).catch(() => {})
    const vaegtTekst = await kost.locator('[data-kost-i-dag-vaegt]').innerText().catch(() => '')
    const topTekst = await kost.locator('[data-kost-vaegt-top]').innerText().catch(() => '')
    noter(`vejning (${tryk - t0} tryk): ` + topTekst + ' | ' + vaegtTekst.replace(/\n/g, ' '))
    tjek(topTekst === `${kgDansk} kg i dag` && vaegtTekst.includes('Vægt gemt.') && !vaegtTekst.includes(`${kgDansk} kg.`) && !vaegtTekst.includes('Vægt: '),`${DAGE[d]}: "${kgDansk} kg i dag" med komma i toppen, "Vægt gemt." uden tallet igen`)
    tjek(!vaegtTekst.includes(kg), `${DAGE[d]}: intet punktum-tal ${kg} på Kost`)
    const raekker = mock.table('weight_logs').filter(r => r.athlete_id === ATHLETE_ID && String(r.logged_at).startsWith(dag))
    tjek(raekker.length === 1 && Number(raekker[0].weight) === Number(kg), `${DAGE[d]}: én vejning i weight_logs med dagens dato (${JSON.stringify(raekker)})`)
    // 2. Et planmåltid.
    t0 = tryk
    // 4241: i det kompakte kort har måltidet Spist i Ugens måltid; tilbage til dagen bagefter.
    const ugenTop = page.locator('section[data-uge-overblik]')
    await tryk1(ugenTop.locator('[data-maaltid-kort]').first())
    await tryk1(ugenTop.getByRole('button', { name: 'Morgenmad: Spist som planlagt' }))
    await tryk1(ugenTop.locator('[data-tilbage]'))
    await kost.getByRole('button', { name: 'Ret mængde: Morgenmad' }).waitFor({ timeout: 10000 })
    const efterSpist = await status()
    noter(`morgenmad spist (${tryk - t0} tryk): ` + efterSpist.replace(/\n/g, ' '))
    tjek(/I dag 478 af /.test(efterSpist), `${DAGE[d]}: 478 kcal efter morgenmad`)
    // 3. Ret gram: 308 g til 154 g giver halvdelen.
    t0 = tryk
    // Som på telefonen: tryk Ret, skriv det nye tal direkte (feltet har fokus, det gamle tal er markeret), Enter gemmer.
    await tryk1(kost.getByRole('button', { name: 'Ret mængde: Morgenmad' }))
    await kost.getByLabel('Ny mængde Morgenmad').waitFor({ timeout: 10000 })
    tryk++; await page.keyboard.type('154')
    tjek(await kost.getByLabel('Ny mængde Morgenmad').inputValue() === '154', `${DAGE[d]}: det nye tal erstatter det gamle uden ekstra tryk (fik ${await kost.getByLabel('Ny mængde Morgenmad').inputValue()})`)
    await page.keyboard.press('Enter')
    await kost.getByRole('button', { name: 'Ret mængde: Morgenmad' }).filter({ hasText: '154 g' }).waitFor({ timeout: 10000 }).catch(() => {})
    const efterRet = await status()
    noter(`gram rettet (${tryk - t0} tryk): ` + efterRet.replace(/\n/g, ' '))
    tjek(/I dag 239 af /.test(efterRet), `${DAGE[d]}: 239 kcal efter 154 g`)
    // 4. Resten som planlagt, kcal og protein mod mål.
    t0 = tryk
    await tryk1(kost.getByRole('button', { name: /^Alt som planlagt/ }))
    await page.waitForTimeout(1500)
    const efterAlt = await status()
    noter(`resten spist (${tryk - t0} tryk): ` + efterAlt.replace(/\n/g, ' '))
    tjek(/I dag 751 af 990 kcal/.test(efterAlt), `${DAGE[d]}: 751 af 990 kcal efter resten`)
    const dagens = mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === dag)
    tjek(dagens.length === 3, `${DAGE[d]}: tre måltider i meal_logs på dagens dato (fandt ${dagens.length})`)
    // 5. Ugen: i dag og i morgen, et måltid med opskrift.
    const ugen = page.locator('section[data-uge-overblik]')
    t0 = tryk
    await ugen.waitFor({ timeout: 15000 })
    const iDag = ugen.locator('[data-uge-dag][aria-current="date"]')
    tjek(await iDag.count() === 1 && /i dag/.test(await iDag.getAttribute('aria-label')), `${DAGE[d]}: Ugen fremhæver i dag`)
    // 4241: Ugens egen sum skjules for i dag; tallet står i Kost i dag.
    const spistSum = (await status()).replace(/\n/g, ' ')
    noter('Ugen i dag: ' + spistSum)
    tjek(/751/.test(spistSum), `${DAGE[d]}: Ugen viser 751 kcal spist i dag`)
    // 4239: kortene for i dag viser det spiste (Morgenmad med 154 g er 239 kcal, ikke planens 478), og de spiste korts kcal er summen.
    const kortKcal = await ugen.locator('[data-maaltid-kort]').evaluateAll(ns => ns.map(n => ({ spist: !!n.querySelector('[data-spist]'),
      kcal: Number(n.querySelector('[data-kort-kcal]').textContent.replace(/\D/g, '')), tekst: n.innerText.replace(/\n/g, ' ') })))
    noter('Ugen kort i dag: ' + kortKcal.map(k => k.tekst).join(' | '))
    tjek(kortKcal.length === 3 && kortKcal.every(k => k.spist), `${DAGE[d]}: tre spiste kort i dag`)
    tjek(kortKcal.some(k => k.kcal === 239), `${DAGE[d]}: Morgenmad-kortet viser 239 kcal for de rettede gram`)
    tjek(kortKcal.reduce((n, k) => n + k.kcal, 0) === 751, `${DAGE[d]}: kortene summer til 751 kcal som dagens sum (fik ${kortKcal.reduce((n, k) => n + k.kcal, 0)})`)
    if (d === 0) { await ugen.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(SKAERM_4239, 'ugen-kort-og-sum-390.png'), fullPage: false }) }
    if (d < 6) {
      await tryk1(ugen.locator('[data-uge-dag]').nth(d + 1))
      const kort = await ugen.locator('[data-maaltid-kort]').allInnerTexts()
      noter(`i morgen (${tryk - t0} tryk): ` + kort.map(k => k.replace(/\n/g, ' ')).join(' | '))
      tjek(kort.length === 3, `${DAGE[d]}: i morgen har tre måltider`)
    }
    t0 = tryk
    await tryk1(ugen.locator('[data-maaltid-kort]').first())
    const dybde = ugen.locator('[data-maaltid-dybde]')
    await dybde.waitFor({ timeout: 5000 })
    const opskrift = await dybde.innerText()
    tjek(/Kog havregryn/.test(opskrift), `${DAGE[d]}: opskriften står i måltidet`)
    noter(`opskrift (${tryk - t0} tryk): ` + opskrift.split('\n').filter(Boolean).slice(0, 2).join(' · '))
    await tryk1(dybde.locator('[data-tilbage]'))
    // 6. Indkøbsliste fra i dag.
    t0 = tryk
    // Laget huskes åbent på enheden; står det åbent fra i går, er indkøb allerede synligt.
    const lagKnap = page.locator('button[aria-controls^="kost-detaljer-"]')
    if (await lagKnap.getAttribute('aria-expanded') !== 'true') await tryk1(lagKnap)
    else noter('Uge og indkøb står allerede åbent fra i går')
    // 4233: indkøb er en knap efter behov; et tryk åbner listen.
    if (await page.locator('[data-indkoeb-knap] button').count()) await tryk1(page.locator('[data-indkoeb-knap] button').first())
    const indkoeb = page.locator('section[aria-label="Indkøb fra kostplanen"]').first()
    await indkoeb.locator('[data-shopping-complete="true"]').waitFor({ timeout: 20000 })
    const dage = await indkoeb.locator('input[aria-label^="Indkøb "]').evaluateAll(ns => ns.map(n => n.getAttribute('aria-label').replace('Indkøb ', '') + (n.checked ? ' valgt' : '')))
    noter(`indkøb (${tryk - t0} tryk): ` + dage.join(', '))
    tjek(dage.length === 7 - d, `${DAGE[d]}: indkøb tilbyder ${7 - d} dage fra i dag til søndag (fik ${dage.length})`)
    tjek(dage.length > 0 && dage.every(x => x.endsWith(' valgt')), `${DAGE[d]}: alle dage fra i dag valgt`)
    noter(await indkoeb.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).innerText())
    if (d === 2) await page.screenshot({ path: join(SKAERM, 'onsdag-indkoeb-390.png') })
    // Kostloggen længere nede skal kende dagens vægt.
    tjek(await page.getByText(/Ingen vejninger endnu/).count() === 0, `${DAGE[d]}: "Ingen vejninger endnu" står ikke, når dagens vægt er gemt`)
    noter(`tryk i alt ${DAGE[d]}: ${tryk}`)
    if (d === 0 || d === 6) {
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: join(SKAERM, `dag${d + 1}-kost-390.png`) })
    }
  }
  // Søndag aften sender coachen næste uge: indkøb skifter til næste uges 7 dage (3953).
  const nyUge = { kostplan_v1_plans: [], kostplan_v1_versions: [], kostplan_v1_approvals: [] }
  sendUge(nyUge, plus(MANDAG, 7), 1)
  for (const [navn, raekker] of Object.entries(nyUge)) mock.table(navn).push(...raekker)
  const aften = plus(MANDAG, 6) + 'T19:00:00Z'
  mock.setClock(aften); await page.clock.setSystemTime(new Date(aften)); await page.reload()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  await page.locator('[data-indkoeb-knap] button, section[aria-label="Indkøb fra kostplanen"]').first().waitFor({ timeout: 20000 })
  if (await page.locator('[data-indkoeb-knap] button').count()) await page.locator('[data-indkoeb-knap] button').first().click({ timeout: 15000 })
  const indkoebAften = page.locator('section[aria-label="Indkøb fra kostplanen"]').first()
  await indkoebAften.locator('[data-shopping-complete="true"]').waitFor({ timeout: 20000 })
  const naesteDage = await indkoebAften.locator('input[aria-label^="Indkøb "]').evaluateAll(ns => ns.map(n => n.getAttribute('aria-label').replace('Indkøb ', '')))
  noter('\nsøndag aften med næste uge sendt, indkøb: ' + naesteDage.join(', '))
  tjek(naesteDage.length === 7 && /^mandag/.test(naesteDage[0]) && /^søndag/.test(naesteDage[6]), 'søndag aften: indkøb er næste uges 7 dage')
  noter('scrollWidth: ' + await page.evaluate(() => document.documentElement.scrollWidth))
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} catch (e) {
  ok = false; noter('STOP: ' + e.message.split('\n').slice(0, 6).join(' '))
} finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, 'testuge.txt'), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
process.exit(ok ? 0 : 1)
