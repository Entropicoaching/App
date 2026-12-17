// 4333 (overdragelsen 14. til 15. dec., prioritet 1: "Kost testugen (Marc og testperson): vejning, kcal, Ugen, indkøb skal virke
// hver dag"; Marc 15. dec.: kost skal styres fra ét sted). Syv dage i træk som atlet ved 390 x 844 mod mocken, syntetisk "Atlet W".
// Coachen sender kostugen i sin egen visning (Send uge til atleten). Atleten går mandag til søndag med falsk dato i browser og mock.
// Hver dag: vejer ind og ser dagens vægt i toppen, logger to måltider i Ugen, Kost i dag og Hjem viser samme mål og samme rest-kcal,
// og Ugen viser i går som logget. Onsdag morgen laver coachen onsdag igen og aktiverer (samme rækker som planAdapter.activate,
// som 4327); Indkøb viser derefter den nye onsdags varer og resten af ugen. Søndag: Ugen har 7 dage, og Din uge har ugens snit.
// Hver dag skrives PASS eller FAIL; færdigt er 7 af 7.
// Kør: E2E_VITE_PORT=5433 E2E_MOCK_PORT=8433 VITE_SUPABASE_URL=http://127.0.0.1:8433 node e2e/kost-testuge-4333.spec.mjs [billedmappe]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { seed, plus } from './kost-testuge-4229.seed.mjs'
import { fridaFood } from './frida-foedevare-4222.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { OPSKRIFT_A, GRAM } from './kost-se-opskrift-3947.seed.mjs'

const MANDAG = '2026-12-14', ONSDAG = plus(MANDAG, 2)
const DAGE = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag']
const SKAERM = process.argv[2] || join(OUT_DIR, '4333')
mkdirSync(SKAERM, { recursive: true })
const uuid = n => `43330000-0000-4000-8000-${String(n).padStart(12, '0')}`

// Ugen som coachens udkast: 4229's 7 dage uden godkendelser; godkendelserne skrives af coachens tryk på Send.
const s = seed(MANDAG, new Date(plus(MANDAG, -1) + 'T18:00:00Z'))
s.tables.kostplan_v1_approvals = []
// Coachens mål lig planens dag (990 kcal, 72 g protein), ellers låser Send ugen (claudeWeekModel.lockReason, højst 5 % afvigelse).
for (const a of s.tables.athletes) if (a.id === ATHLETE_ID) Object.assign(a, { kcal_target: 990, protein_target: 72 })
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = [], log = []
let ok = true, fejlIDag = []
const noter = t => { log.push(t); console.log(t) }
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; fejlIDag.push(tekst); noter('FEJL: ' + tekst) } }
const kcalAf = t => { const m = /(\d[\d.]*) af ([\d.]+) kcal/.exec(t ?? ''); return m ? { spist: Number(m[1].replace(/\./g, '')), maal: Number(m[2].replace(/\./g, '')) } : null }
const proteinMaalAf = t => Number(/af ([\d.]+) g protein/.exec(t ?? '')?.[1]?.replace(/\./g, '')) || null
const dagsDomme = []

try {
  // 1. Coachen sender ugen søndag aften før mandag.
  const sendt = plus(MANDAG, -1) + 'T18:00:00Z'
  mock.setClock(sendt)
  const cctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' }), c = await cctx.newPage()
  c.setDefaultTimeout(20000); c.on('pageerror', e => fejl.push('coach: ' + e.message))
  await c.clock.install({ time: new Date(sendt) })
  await c.goto(APP_URL, { timeout: 90000 })
  await c.locator('#athlete-auth-email').fill(COACH_USER.email); await c.locator('#athlete-auth-password').fill(COACH_USER.password)
  await c.getByRole('button', { name: 'Log ind' }).click(); await c.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
  await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.locator('[data-claude-week]').first().waitFor({ timeout: 20000 })
  const laas = await c.locator('[data-lock]').first().innerText({ timeout: 3000 }).catch(() => '')
  if (laas) noter('coach: ugen er låst: ' + laas)
  await c.getByRole('button', { name: 'Send uge til atleten' }).click()
  await c.getByText(/^Sendt /).first().waitFor({ timeout: 20000 })
  const godk = mock.table('kostplan_v1_approvals').filter(r => r.athlete_id === ATHLETE_ID).length
  noter(`coach sendte ugen: ${godk} godkendelser`)
  tjek(godk === 7, `coachens Send gav ${godk} godkendelser, ikke 7`)
  await cctx.close()

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  page.on('pageerror', e => fejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') fejl.push('console: ' + m.text()) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  const top = () => kost.locator('[data-kost-i-dag-tal]').innerText()
  const ugen = page.locator('section[data-uge-overblik]')
  const tilKost = async () => {
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
    await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
    await page.waitForTimeout(1000)
  }

  for (let d = 0; d < 7; d++) {
    const dag = plus(MANDAG, d), tid = dag + 'T07:00:00Z'
    fejlIDag = []
    noter(`\n== ${DAGE[d]} ${dag} ==`)
    // Onsdag morgen: coachen laver onsdag igen og aktiverer (ny plan med samme valid_from, version 1, godkendelse 'coach').
    if (dag === ONSDAG) {
      const ny = createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
        { name: 'Morgenmad', portions: GRAM.morgen.map(([n, g], i) => ({ grams: g, food: fridaFood(`syn:m${i}`, n) })) },
        { name: 'Frokost', portions: [['Rugbrød', 120], ['Kyllingebryst', 150], ['Spinat', 100]].map(([n, g]) => ({ grams: g, food: fridaFood(`syn:${n}`, n) })) },
        { name: 'Mellemmåltid', portions: GRAM.snack.map(([n, g], i) => ({ grams: g, food: fridaFood(`syn:s${i}`, n) })) }] })
      mock.table('kostplan_v1_plans').push({ id: uuid(50), athlete_id: ATHLETE_ID, valid_from: ONSDAG, status: 'godkendt' })
      mock.table('kostplan_v1_versions').push({ id: uuid(150), plan_id: uuid(50), version_no: 1, effective_from: ONSDAG, portion_guidance: null,
        basis_as_of: plus(MANDAG, -1), rationale: 'Syntetisk onsdag lavet igen til 4333', calculation_basis: { opskrift_ids: [OPSKRIFT_A, null, null] }, ...structuredClone(ny) })
      mock.table('kostplan_v1_approvals').push({ version_id: uuid(150), plan_id: uuid(50), athlete_id: ATHLETE_ID, approved_at: ONSDAG + 'T06:00:00.000001Z', approval_kind: 'coach' })
      noter('coach: onsdag lavet igen og aktiveret (Frokost nu Rugbrød, Kyllingebryst, Spinat)')
    }
    mock.setClock(tid)
    if (d === 0) {
      await page.clock.install({ time: new Date(tid) })
      await page.goto(APP_URL, { timeout: 90000 })
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
    } else {
      await page.clock.setSystemTime(new Date(tid))
      await page.reload({ timeout: 90000 })
    }
    try {
      await tilKost()
      const start = kcalAf(await top())
      tjek(start?.spist === 0, `${DAGE[d]}: dagen starter på 0 kcal (${JSON.stringify(start)})`)

      // a. Vej dig, og se dagens vægt i toppen.
      const lag = page.getByRole('button', { name: 'Log mad eller vægt i dag' })
      if (await lag.count()) await lag.click()
      const kg = (82.4 - d * 0.1).toFixed(1), kgDansk = Number(kg).toLocaleString('da-DK', { maximumFractionDigits: 1 })
      await page.getByLabel('Vægt i kg').fill(kg)
      await kost.getByRole('button', { name: 'Gem vægt' }).click()
      await kost.getByText(`Vægt gemt: ${kgDansk} kg.`).waitFor({ timeout: 10000 }).catch(() => {})
      if (await page.getByRole('button', { name: 'Luk log for i dag' }).count()) await page.getByRole('button', { name: 'Luk log for i dag' }).click()
      const vaegtTop = await kost.locator('[data-kost-vaegt-top]').innerText().catch(() => '')
      const vejninger = mock.table('weight_logs').filter(r => r.athlete_id === ATHLETE_ID && String(r.logged_at).startsWith(dag))
      noter(`vægt i toppen: ${vaegtTop || 'ingen'}; rækker i dag ${vejninger.length}`)
      tjek(vaegtTop === `${kgDansk} kg i dag`, `${DAGE[d]}: toppen viser "${kgDansk} kg i dag" (fik "${vaegtTop}")`)
      tjek(vejninger.length === 1 && Number(vejninger[0].weight) === Number(kg), `${DAGE[d]}: én vejning med dagens dato`)

      // b. To måltider spist i Ugen (Morgenmad og Frokost som planlagt).
      await ugen.waitFor({ timeout: 15000 })
      // 4301: næste måltid er foldet til én linje uden kcal; planens kcal læses i måltidets dybde før Spist.
      const planKcal = []
      for (const [i, navn] of [[0, 'Morgenmad'], [1, 'Frokost']]) {
        await ugen.locator('[data-maaltid-kort]').nth(i).click()
        await ugen.locator('[data-maaltid-dybde]').waitFor()
        planKcal.push(Number((await ugen.locator('[data-maaltid-dybde] [data-dybde-tal] > div').first().locator('div').first().innerText()).replace(/\D/g, '')))
        await ugen.getByRole('button', { name: `${navn}: Spist som planlagt` }).click()
        await ugen.locator('[data-maaltid-dybde]').getByRole('status').filter({ hasText: 'Spist' }).waitFor({ timeout: 10000 }).catch(() => {})
        await ugen.locator('[data-tilbage]').click()
        await page.waitForTimeout(600)
      }
      const forventet = planKcal[0] + planKcal[1]
      const kostTekst = await top(), kostTal = kcalAf(kostTekst)
      const logs = mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === dag)
      noter(`Kost i dag: ${kostTekst.replace(/\n/g, ' ')}; plankort ${planKcal.join('+')}; meal_logs ${logs.length}`)
      tjek(logs.length === 2, `${DAGE[d]}: to måltider i meal_logs med dagens dato (fandt ${logs.length})`)
      tjek(kostTal?.spist === forventet, `${DAGE[d]}: Kost i dag viser ${forventet} kcal spist (fik ${kostTal?.spist})`)
      if (dag === ONSDAG) tjek(!/Tun i vand/.test(await ugen.innerText()), 'onsdag: Ugen viser den nye frokost, ikke den gamle')

      // c. Hjem: samme mål og samme rest-kcal som Kost i dag.
      await page.getByRole('button', { name: 'Hjem', exact: true }).first().click()
      const hjem = page.locator('[data-hjem-kost-tal]').first()
      await hjem.waitFor({ timeout: 20000 }).catch(() => {})
      await page.waitForTimeout(800)
      const hjemTekst = await hjem.innerText().catch(() => ''), hjemTal = kcalAf(hjemTekst)
      noter(`Hjem: ${hjemTekst.replace(/\n/g, ' ') || 'intet kosttal'}`)
      tjek(hjemTal && kostTal && hjemTal.maal === kostTal.maal, `${DAGE[d]}: samme kcal-mål på Hjem (${hjemTal?.maal}) og Kost (${kostTal?.maal})`)
      tjek(hjemTal && kostTal && hjemTal.maal - hjemTal.spist === kostTal.maal - kostTal.spist,
        `${DAGE[d]}: samme rest-kcal på Hjem (${hjemTal && hjemTal.maal - hjemTal.spist}) og Kost (${kostTal && kostTal.maal - kostTal.spist})`)
      tjek(proteinMaalAf(hjemTekst) === proteinMaalAf(kostTekst), `${DAGE[d]}: samme proteinmål på Hjem og Kost`)
      if (d === 0) await page.screenshot({ path: join(SKAERM, 'mandag-hjem-390.png') })
      await tilKost()

      // d. Ugen: i går står som logget (dagens sum Spist med gårsdagens kcal).
      if (d > 0) {
        await ugen.locator('[data-uge-dag]').nth(d - 1).click()
        await page.waitForTimeout(500)
        const iGaar = ugen.locator('[data-dag-sum]')
        const art = await iGaar.getAttribute('data-dag-sum').catch(() => null)
        const iGaarTekst = await iGaar.innerText().catch(() => '')
        noter(`Ugen i går (${DAGE[d - 1]}): ${art}; ${iGaarTekst.replace(/\n/g, ' ')}`)
        tjek(art === 'spist', `${DAGE[d]}: Ugen viser ${DAGE[d - 1]} som logget (Spist), ikke ${art}`)
        await ugen.locator('[data-uge-dag][aria-current="date"]').click()
      }

      // e. Indkøb fra i dag til søndag; onsdag og frem med den nye onsdags varer.
      const lagKnap = page.locator('button[aria-controls^="kost-detaljer-"]')
      if (await lagKnap.count() && await lagKnap.getAttribute('aria-expanded') !== 'true') await lagKnap.click()
      if (await page.locator('[data-indkoeb-knap] button').count()) await page.locator('[data-indkoeb-knap] button').first().click()
      const indkoeb = page.locator('section[aria-label="Indkøb fra kostplanen"]').first()
      await indkoeb.locator('[data-shopping-complete="true"]').waitFor({ timeout: 20000 })
      await page.waitForTimeout(500)
      const dage = await indkoeb.locator('input[aria-label^="Indkøb "]').evaluateAll(ns => ns.map(n => n.getAttribute('aria-label').replace('Indkøb ', '') + (n.checked ? ' valgt' : '')))
      const varer = await indkoeb.locator('button[role="checkbox"][aria-label^="Købt:"]').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label').replace(/^Købt: /, '')))
      noter(`indkøb: ${dage.join(', ')}; ${varer.length} varer`)
      tjek(dage.length === 7 - d && dage.every(x => x.endsWith(' valgt')) && new RegExp('^' + DAGE[d]).test(dage[0] ?? ''),
        `${DAGE[d]}: indkøb har ${7 - d} valgte dage fra ${DAGE[d]} til søndag (fik ${dage.join(', ')})`)
      if (d <= 2) {
        const harNy = varer.some(v => v.startsWith('Kyllingebryst')), harGammel = varer.some(v => v.startsWith('Tun i vand'))
        if (d === 2) {
          tjek(harNy, 'onsdag: Kyllingebryst fra den nye onsdag står i Indkøb')
          // Tun i vand står i frokosten torsdag til søndag, ikke længere onsdag: 4 x 110 g i stedet for 5 x 110 g.
          const gram = vare => Number(/(\d[\d.]*)\s*g/.exec(varer.find(v => v.startsWith(vare)) ?? '')?.[1]?.replace(/\./g, '')) || null
          noter(`indkøb onsdag: Tun i vand ${gram('Tun i vand')} g, Kyllingebryst ${gram('Kyllingebryst')} g`)
          tjek(harGammel && gram('Tun i vand') === 440, `onsdag: Tun i vand kun fra torsdag til søndag, 440 g (fik ${gram('Tun i vand')})`)
          tjek(gram('Kyllingebryst') === 150, `onsdag: Kyllingebryst 150 g fra den nye onsdag (fik ${gram('Kyllingebryst')})`)
          await indkoeb.scrollIntoViewIfNeeded()
          await page.screenshot({ path: join(SKAERM, 'onsdag-indkoeb-390.png') })
        } else tjek(!harNy, `${DAGE[d]}: ingen Kyllingebryst før onsdag er lavet igen`)
      }
      if (await lagKnap.count() && await lagKnap.getAttribute('aria-expanded') === 'true') await lagKnap.click()

      // f. Søndag: Ugen har 7 dage, Din uge har ugens snit.
      if (d === 6) {
        await page.evaluate(() => window.scrollTo(0, 0))
        const antal = await ugen.locator('[data-uge-dag]').count()
        tjek(antal === 7, `søndag: Ugen har 7 dage (fik ${antal})`)
        // Din uge ligger under "Uge og indkøb".
        if (await lagKnap.count() && await lagKnap.getAttribute('aria-expanded') !== 'true') await lagKnap.click()
        const snit = await page.locator('[data-focus="week-averages"] li').allInnerTexts().catch(() => [])
        noter('Din uge: ' + (snit.join(' | ') || 'intet'))
        // Ugens snit er kcal pr. logget dag; testugen har 7 loggede dage i kostloggen.
        const uge = mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date >= MANDAG && r.date <= dag)
        const pr = new Map(); for (const r of uge) pr.set(r.date, (pr.get(r.date) ?? 0) + Number(r.kcal))
        const forventetSnit = [...pr.values()].reduce((a, b) => a + b, 0) / pr.size
        const ugeLinje = snit.find(t => /^Uge 51: snit/.test(t))
        const vist = Number(/snit ([\d.,]+) kcal/.exec(ugeLinje ?? '')?.[1]?.replace(/\./g, '').replace(',', '.'))
        noter(`ugens snit: vist ${vist}, kostloggen ${forventetSnit} over ${pr.size} dage`)
        tjek(pr.size === 7 && Math.abs(vist - forventetSnit) <= 0.5, `søndag: Din uge viser ugens snit ${forventetSnit.toFixed(1)} kcal for 7 loggede dage (${ugeLinje ?? 'ingen linje'})`)
        if (await lagKnap.count() && await lagKnap.getAttribute('aria-expanded') === 'true') await lagKnap.click()
        await ugen.scrollIntoViewIfNeeded()
        await page.screenshot({ path: join(SKAERM, 'soendag-ugen-390.png') })
      }
      const bred = await page.evaluate(() => document.documentElement.scrollWidth)
      tjek(bred <= 390, `${DAGE[d]}: ingen vandret rulning (bredde ${bred})`)
    } catch (e) { ok = false; fejlIDag.push('STOP: ' + String(e?.message ?? e).split('\n')[0]); noter('STOP: ' + String(e?.message ?? e).split('\n').slice(0, 3).join(' ')) }
    dagsDomme.push(`| ${DAGE[d]} ${dag} | ${fejlIDag.length ? 'FAIL' : 'PASS'} | ${fejlIDag.join(' / ').replace(/\|/g, '/')} |`)
  }
  tjek(!fejl.length, 'browserfejl: ' + fejl.join(' | ').slice(0, 400))
  await ctx.close()
} catch (e) { ok = false; noter('STOP: ' + String(e?.message ?? e).split('\n').slice(0, 4).join(' ')) } finally {
  const pass = dagsDomme.filter(l => l.includes('| PASS |')).length
  noter(`\n| dag | dom | fund |\n|---|---|---|\n${dagsDomme.join('\n')}`)
  noter(`kost-testuge-4333: ${pass} af 7 dage PASS` + (ok ? ', PASS' : ', FAIL'))
  writeFileSync(join(SKAERM, 'kost-testuge-4333.txt'), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
  process.exitCode = ok ? 0 : 1
}
