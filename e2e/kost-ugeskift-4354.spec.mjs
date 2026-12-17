// 4354 (overdragelsen 14. til 15. dec., prioritet 1: "Kost testugen: vejning, kcal, Ugen, indkøb skal virke hver dag"; Marcs
// kostuge 14. til 20. dec. slutter søndag). 4333 gik syv dage inde i én uge; her prøves selve ugeskiftet som atlet ved 390 x 844
// mod mocken med syntetisk "Atlet W" og dansk tid: søndag 20:00 i en sendt uge, derefter mandag 07:00
//   (a) uden ny uge sendt: Kost i dag siger klart, at den nye kostuge er på vej, og viser ikke sidste uges søndag eller en tom uge,
//   (b) med ny uge sendt (lørdag): Kost i dag, Ugen og Indkøb følger den nye uge fra mandag.
// Hver gang: dagens vægt kan logges og står ét sted (én række, toppen viser den).
// Kør: E2E_VITE_PORT=5454 E2E_MOCK_PORT=8454 VITE_SUPABASE_URL=http://127.0.0.1:8454 node e2e/kost-ugeskift-4354.spec.mjs [billedmappe]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { seed, sendUge, plus } from './kost-testuge-4229.seed.mjs'

const MANDAG = '2026-12-14', SOENDAG = plus(MANDAG, 6), NY_MANDAG = plus(MANDAG, 7)
// Dansk vintertid er UTC+1: søndag 20:00 og mandag 07:00 i København.
const SOENDAG_AFTEN = SOENDAG + 'T19:00:00Z', MANDAG_MORGEN = NY_MANDAG + 'T06:00:00Z'
const SKAERM = process.argv[2] || join(OUT_DIR, '4354')
mkdirSync(SKAERM, { recursive: true })

const vite = await startVite(), browser = await launchBrowser(), log = [], domme = []
let ok = true
const noter = t => { log.push(t); console.log(t) }
const kcalAf = t => { const m = /(\d[\d.]*) af ([\d.]+) kcal/.exec(t ?? ''); return m ? { spist: Number(m[1].replace(/\./g, '')), maal: Number(m[2].replace(/\./g, '')) } : null }

async function korsel(navn, nyUge) {
  const fund = []
  const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; fund.push(tekst); noter('FEJL: ' + tekst) } }
  const s = seed(MANDAG, new Date(plus(MANDAG, -1) + 'T18:00:00Z'))
  for (const a of s.tables.athletes) if (a.id === ATHLETE_ID) Object.assign(a, { kcal_target: 990, protein_target: 72 })
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
  await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const fejl = []
  page.on('pageerror', e => fejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') fejl.push('console: ' + m.text()) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  const ugen = page.locator('section[data-uge-overblik]')
  const lagKnap = page.locator('button[aria-controls^="kost-detaljer-"]')
  const tilKost = async () => {
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
    await kost.waitFor({ timeout: 20000 })
    await page.waitForTimeout(1500)
  }
  const vej = async (dag, kg) => {
    const lag = page.getByRole('button', { name: 'Log mad eller vægt i dag' })
    if (await lag.count()) await lag.click()
    const kgDansk = Number(kg).toLocaleString('da-DK', { maximumFractionDigits: 1 })
    await page.getByLabel('Vægt i kg').fill(String(kg))
    await kost.getByRole('button', { name: 'Gem vægt' }).click()
    await kost.getByText(`Vægt gemt: ${kgDansk} kg.`).waitFor({ timeout: 10000 }).catch(() => {})
    if (await page.getByRole('button', { name: 'Luk log for i dag' }).count()) await page.getByRole('button', { name: 'Luk log for i dag' }).click()
    await page.waitForTimeout(500)
    const top = await kost.locator('[data-kost-vaegt-top]').innerText().catch(() => '')
    const rk = mock.table('weight_logs').filter(r => r.athlete_id === ATHLETE_ID && String(r.logged_at).startsWith(dag))
    const alle = mock.table('weight_logs').filter(r => r.athlete_id === ATHLETE_ID)
    noter(`vægt: toppen "${top || 'ingen'}"; rækker med dagens dato ${rk.length}; rækker i alt ${alle.length}`)
    tjek(top === `${kgDansk} kg i dag`, `${navn} ${dag}: toppen viser "${kgDansk} kg i dag" (fik "${top}")`)
    tjek(rk.length === 1 && Number(rk[0].weight) === Number(kg), `${navn} ${dag}: én vejning med dagens dato (fandt ${rk.length})`)
    // Ét sted: vægten står kun i toppen af Kost i dag, ikke også som en anden "kg i dag"-linje.
    const steder = await page.getByText(`${kgDansk} kg i dag`).count()
    tjek(steder === 1, `${navn} ${dag}: dagens vægt står ét sted (fandt ${steder})`)
  }
  const indkoebDage = async () => {
    if (await lagKnap.count() && await lagKnap.getAttribute('aria-expanded') !== 'true') await lagKnap.click()
    if (await page.locator('[data-indkoeb-knap] button').count()) await page.locator('[data-indkoeb-knap] button').first().click()
    const indkoeb = page.locator('section[aria-label="Indkøb fra kostplanen"]').first()
    const fuld = await indkoeb.locator('[data-shopping-complete="true"]').waitFor({ timeout: 15000 }).then(() => true).catch(() => false)
    await page.waitForTimeout(500)
    const dage = fuld ? await indkoeb.locator('input[aria-label^="Indkøb "]').evaluateAll(ns => ns.map(n => n.getAttribute('aria-label').replace('Indkøb ', '') + (n.checked ? ' valgt' : ''))) : []
    const tekst = (await indkoeb.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)
    if (await lagKnap.count() && await lagKnap.getAttribute('aria-expanded') === 'true') await lagKnap.click()
    return { dage, tekst, fuld }
  }

  try {
    noter(`\n######## ${navn} ########`)
    // 1. Søndag 20:00 i den sendte uge 14. til 20. dec.
    mock.setClock(SOENDAG_AFTEN)
    await page.clock.install({ time: new Date(SOENDAG_AFTEN) })
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    noter(`== søndag ${SOENDAG} 20:00 ==`)
    await tilKost()
    const sTal = await kost.locator('[data-kost-i-dag-tal]').innerText().catch(() => '')
    noter(`Kost i dag: ${sTal.replace(/\n/g, ' ')}`)
    tjek(kcalAf(sTal)?.maal === 990, `${navn} søndag: Kost i dag viser søndagens mål 990 kcal (fik "${sTal}")`)
    await vej(SOENDAG, 81.8)
    await ugen.waitFor({ timeout: 15000 })
    const sDag = await ugen.locator('[data-uge-dag][aria-current="date"]').innerText().catch(() => '')
    const sAntal = await ugen.locator('[data-uge-dag]').count()
    noter(`Ugen: i dag "${sDag.replace(/\n/g, ' ')}", ${sAntal} dage`)
    tjek(/\b20\b/.test(sDag) && sAntal === 7, `${navn} søndag: Ugen markerer søndag 20. som i dag i 7 dage (fik "${sDag}", ${sAntal})`)
    const sInd = await indkoebDage()
    noter(`Indkøb: ${sInd.dage.join(', ') || sInd.tekst}`)
    tjek(sInd.dage.length === 1 && /^søndag 20\. dec\. valgt$/.test(sInd.dage[0]), `${navn} søndag: Indkøb har kun søndag 20. dec. (fik ${sInd.dage.join(', ')})`)

    // 2. Mandag 07:00. (b) Coachen sendte den nye uge lørdag; (a) intet sendt.
    if (nyUge) {
      const t = { kostplan_v1_plans: [], kostplan_v1_versions: [], kostplan_v1_approvals: [] }
      sendUge(t, NY_MANDAG, 1)
      for (const [k, rk] of Object.entries(t)) mock.table(k).push(...rk)
    }
    mock.setClock(MANDAG_MORGEN)
    await page.clock.setSystemTime(new Date(MANDAG_MORGEN))
    await page.reload({ timeout: 90000 })
    noter(`== mandag ${NY_MANDAG} 07:00 ==`)
    await tilKost()
    // Beskeden står øverst i Kost over Kost i dag (Entropi2Kost, ordre 2145).
    const banner = page.locator('section[data-ny-kostuge]')
    if (!nyUge) await banner.first().waitFor({ timeout: 10000 }).catch(() => {})
    const bannerTekst = (await banner.first().innerText({ timeout: 1000 }).catch(() => '')).replace(/\s+/g, ' ')
    noter(`besked: ${bannerTekst || 'ingen'}`)
    const mTekst = (await kost.innerText().catch(() => '')).replace(/\s+/g, ' ')
    const mTal = await kost.locator('[data-kost-i-dag-tal]').innerText().catch(() => '')
    noter(`Kost i dag: ${mTal.replace(/\n/g, ' ') || 'intet tal'}; tekst: ${mTekst.slice(0, 300)}`)
    if (nyUge) tjek(!bannerTekst, `${navn} mandag: ingen på vej-besked, når den nye uge er sendt`)
    if (nyUge) tjek(kcalAf(mTal)?.maal === 990 && kcalAf(mTal)?.spist === 0, `${navn} mandag: Kost i dag viser mandagens mål og 0 spist (fik "${mTal}")`)
    else {
      tjek(/Ny kostuge er på vej fra Marc/.test(bannerTekst), `${navn} mandag: Kost siger, at den nye kostuge er på vej`)
      tjek(!/søndag/i.test(mTal), `${navn} mandag: Kost i dag viser ikke sidste uges søndag`)
    }
    await vej(NY_MANDAG, 81.6)
    const ugeSynlig = await ugen.isVisible().catch(() => false)
    const mDag = ugeSynlig ? await ugen.locator('[data-uge-dag][aria-current="date"]').innerText().catch(() => '') : ''
    const mDage = ugeSynlig ? await ugen.locator('[data-uge-dag]').allInnerTexts() : []
    noter(`Ugen: ${ugeSynlig ? `i dag "${mDag.replace(/\n/g, ' ')}"; dage ${mDage.map(x => x.replace(/\n/g, ' ')).join(' | ')}` : 'ikke vist'}`)
    const mInd = await indkoebDage()
    noter(`Indkøb: ${mInd.dage.join(', ') || mInd.tekst || 'intet'}`)
    if (nyUge) {
      tjek(ugeSynlig && /21/.test(mDag) && mDage.length === 7 && mDage.some(x => /27/.test(x)), `${navn} mandag: Ugen viser den nye uge 21. til 27. dec. med mandag som i dag`)
      tjek(mInd.dage.length === 7 && /^mandag 21\. dec\. valgt$/.test(mInd.dage[0] ?? '') && mInd.dage.every(x => x.endsWith(' valgt')),
        `${navn} mandag: Indkøb følger den nye uge fra mandag 21. dec. (fik ${mInd.dage.join(', ')})`)
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: join(SKAERM, 'b-mandag-ny-uge-390.png') })
    } else {
      // Den gamle uge må ikke stå som denne uge, og Indkøb må ikke vise sidste uges dage.
      // Ugen står på kalenderugen 21. til 27. dec. med mandag som i dag; ingen dag fra sidste uge.
      const datoer = mDage.map(x => Number(/(\d+)\s*$/.exec(x)?.[1]))
      tjek(ugeSynlig && /\b21\b/.test(mDag) && datoer.join() === '21,22,23,24,25,26,27',
        `${navn} mandag: Ugen viser kalenderugen 21. til 27. dec. og ikke sidste uge (${mDage.join(' | ')})`)
      // Indkøb følger ingen sendt uge: ingen dage at købe ind til, og bestemt ikke sidste uges.
      tjek(mInd.dage.length === 0, `${navn} mandag: Indkøb har ingen dage, før den nye uge er sendt (${mInd.dage.join(', ')})`)
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: join(SKAERM, 'a-mandag-uden-ny-uge-390.png') })
    }
    const bred = await page.evaluate(() => document.documentElement.scrollWidth)
    tjek(bred <= 390, `${navn}: ingen vandret rulning (bredde ${bred})`)
  } catch (e) { ok = false; fund.push('STOP: ' + String(e?.message ?? e).split('\n')[0]); noter('STOP: ' + String(e?.message ?? e).split('\n').slice(0, 3).join(' ')) }
  tjek(!fejl.length, `${navn}: browserfejl: ` + fejl.join(' | ').slice(0, 400))
  await ctx.close(); await mock.close()
  domme.push(`| ${navn} | ${fund.length ? 'FAIL' : 'PASS'} | ${fund.join(' / ').replace(/\|/g, '/')} |`)
}

try {
  await korsel('(a) uden ny uge', false)
  await korsel('(b) med ny uge', true)
} finally {
  noter(`\n| tilfælde | dom | fund |\n|---|---|---|\n${domme.join('\n')}`)
  noter(`kost-ugeskift-4354: ${domme.filter(l => l.includes('| PASS |')).length} af 2 PASS` + (ok ? ', PASS' : ', FAIL'))
  writeFileSync(join(SKAERM, 'kost-ugeskift-4354.txt'), log.join('\n'))
  await browser.close(); await vite.stop()
  process.exitCode = ok ? 0 : 1
}
