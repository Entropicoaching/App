// ORDRE 4440 (bygger på 4430-sporet): indkøbstallet er det samme på den færdige liste og på Kost-knappen. ORDRE 4430 (Marc 18. dec.: atleten skal "selv vælge fx mellem 2 til 3 måltider"): coachens Generér i kostplanen viser
// 2 til 3 retter pr. måltid; coachen fjerner en ret og låser et måltid til én ret, sender dagen i morgen, og atleten ser
// "Vælg dine retter til næste uge" i Kost og vælger. 390 px, mock, kun syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5430 E2E_MOCK_PORT=8430 VITE_SUPABASE_URL=http://127.0.0.1:8430 BILLED_MAPPE=<mappe> node e2e/kost-indkoeb-en-4440.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, OUT_DIR, MOCK_PORT } from './harness.mjs'
import { seed as grundSeed } from './kost-set-paa-main.spec.mjs'

const OUT = process.env.BILLED_MAPPE || OUT_DIR
mkdirSync(OUT, { recursive: true })
const MOBILE = { width: 390, height: 844 }
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
async function login(p, user) {
  await p.goto(APP_URL); await p.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await p.goto(APP_URL)
  await p.locator('#athlete-auth-email').fill(user.email); await p.locator('#athlete-auth-password').fill(user.password)
  await p.getByRole('button', { name: 'Log ind' }).click()
}

const vite = await startVite(), browser = await launchBrowser(), errors = [], ud = {}
let fejl = null
try {
  const s = grundSeed(); Object.assign(s.tables.athletes[0], { age: 30, bodyweight: 80, goal: 'maintain' })
  for (const name of ['kost_valg_v1_alternativer', 'kost_valg_v1_valg', 'kost_oensker_v1']) s.tables[name] = s.tables[name] ?? []
  const imorgen = plus(s.today, 1)
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), c = await cctx.newPage(); c.setDefaultTimeout(240000)
    c.on('pageerror', e => errors.push(`coach: ${e.message}`))
    await login(c, COACH_USER); await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 })
    await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
    const li = c.locator(`li[data-day="${imorgen}"]`)
    await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
    await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
    await c.locator('input[name="maintenanceKcal"]').waitFor()
    for (let mi = 0; mi < 3; mi++) {
      await c.locator(`select[name="template-food-${mi}-0"]`).selectOption('')
      await c.locator(`input[name="template-minGrams-${mi}-0"]`).fill('')
      await c.locator(`input[name="template-maxGrams-${mi}-0"]`).fill('')
    }
    await c.locator('form:has(select[name="maaltidstal"])').getByRole('button', { name: 'Generér forslag' }).click()
    const bokse = c.locator('[data-valg-retter]')
    await bokse.first().waitFor({ timeout: 60000 })
    ud.retterFoer = await bokse.evaluateAll(el => el.map(e => Number(e.getAttribute('data-valg-retter'))))
    krav(ud.retterFoer.length >= 3 && ud.retterFoer.every(n => n >= 2 && n <= 3), `coach: 2 til 3 retter pr. måltid, fik ${ud.retterFoer}`)
    await bokse.first().scrollIntoViewIfNeeded()
    await c.screenshot({ path: `${OUT}/c1-coach-generer-valg-390.png` })
    // Coachen fjerner ret 3 i første måltid med 3 retter og låser det sidste måltid til ret 1.
    const tre = ud.retterFoer.indexOf(3)
    if (tre >= 0) { await bokse.nth(tre).getByRole('button', { name: /^Fjern ret 3 i / }).click(); await c.waitForTimeout(300) }
    const sidst = ud.retterFoer.length - 1
    await bokse.nth(sidst).getByRole('button', { name: /^Kun ret 1 i / }).click(); await c.waitForTimeout(300)
    ud.retterEfter = await c.locator('[data-valg-retter]').evaluateAll(el => el.map(e => Number(e.getAttribute('data-valg-retter'))))
    krav(ud.retterEfter.length === ud.retterFoer.length - 1, `coach: låst måltid viser ingen valg: ${ud.retterEfter}`)
    if (tre >= 0 && tre !== sidst) krav(ud.retterEfter[tre] === 2, `coach: fjernet ret: ${ud.retterEfter}`)
    await c.locator('[data-valg-retter]').first().scrollIntoViewIfNeeded()
    await c.screenshot({ path: `${OUT}/c2-coach-fjernet-laast-390.png` })
    ud.coachBredde = await c.evaluate(() => document.documentElement.scrollWidth)
    await c.getByRole('button', { name: 'Gem som kladde' }).and(c.locator(':enabled')).waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText(/[Kk]ladde gemt/).first().waitFor()
    await c.getByRole('button', { name: 'Aktivér for atleten' }).click()
    await c.getByText('Planen er aktiveret for atleten. Atleten kan vælge mellem retterne.').waitFor({ timeout: 60000 })
    await c.screenshot({ path: `${OUT}/c3-coach-sendt-390.png` })
    const alt = mock.table('kost_valg_v1_alternativer')
    ud.alternativer = alt.length
    ud.maaltiderMedValg = [...new Set(alt.map(a => a.maaltid_nr))].length
    krav(ud.maaltiderMedValg === ud.retterEfter.length, `mock: ${ud.maaltiderMedValg} måltider med valg, forventet ${ud.retterEfter.length}`)
    await cctx.close()

    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), a = await actx.newPage(); a.setDefaultTimeout(240000)
    a.on('pageerror', e => errors.push(`atlet: ${e.message}`))
    await login(a, ATHLETE_USER)
    await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 240000 })
    const linje = a.locator('[data-kost-vaelg-linje]')
    await linje.waitFor({ timeout: 60000 })
    await a.waitForTimeout(1000)
    await a.screenshot({ path: `${OUT}/a1-atlet-kost-linje-390.png` })
    await linje.click()
    const kortTal = []
    for (let i = 0; i < 8 && await a.locator('[data-kost-vaelg]').count(); i++) {
      const kort = a.locator('[data-kost-ret]')
      await kort.first().waitFor()
      kortTal.push(await kort.count())
      if (i === 0) await a.screenshot({ path: `${OUT}/a2-atlet-vaelger-390.png` })
      await kort.nth(1).click(); await a.waitForTimeout(400)
    }
    ud.kortTal = kortTal
    krav(kortTal.length === ud.retterEfter.length, `atlet: ${kortTal.length} skridt, forventet ${ud.retterEfter.length}`)
    const faerdig = a.locator('[data-kost-vaelg-faerdig]')
    krav(await faerdig.count() > 0, 'atlet: Færdig viser ikke indkøbslisten')
    await a.screenshot({ path: `${OUT}/a3-atlet-faerdig-indkoeb-390.png`, fullPage: true })
    ud.faerdigTekst = (await faerdig.locator('p').first().textContent()).trim()
    ud.faerdigAntal = Number(/^(\d+) varer/.exec(ud.faerdigTekst)?.[1])
    await a.getByRole('button', { name: 'Færdig', exact: true }).click(); await a.waitForTimeout(1500)
    const knap = a.getByRole('button', { name: /^Indkøb \(\d+ vare/ }).first()
    await knap.waitFor({ timeout: 60000 })
    ud.knapTekst = (await knap.textContent()).trim()
    ud.knapAntal = Number(/\((\d+)/.exec(ud.knapTekst)?.[1])
    await knap.click(); await a.waitForTimeout(1500)
    // Færdig-listen gælder kun ugens sendte dag (20. dec.); Indkøb vælges til samme dag, så tallene har samme grundlag.
    for (const dag of ['lørdag 19. dec.', 'mandag 21. dec.', 'tirsdag 22. dec.']) {
      const v = a.getByRole('checkbox', { name: dag }).or(a.getByLabel(dag)).first()
      if (await v.count()) { await v.uncheck().catch(() => v.click()); await a.waitForTimeout(800) }
    }
    await a.waitForTimeout(1500)
    ud.valgteDage = (await a.getByText(/^Valgte dage:/).first().textContent()).trim()
    ud.knapTekst = (await a.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).first().textContent()).trim()
    ud.knapAntal = Number((/af (\d+) købt/.exec(ud.knapTekst) || /(\d+) varer?/.exec(ud.knapTekst))?.[1])
    await a.screenshot({ path: `${OUT}/a4-atlet-kost-indkoebknap-390.png` })
    krav(ud.faerdigAntal === ud.knapAntal, `to tal: færdig ${ud.faerdigAntal}, knap ${ud.knapAntal}`)
    ud.valg = mock.table('kost_valg_v1_valg').length
    krav(ud.valg === kortTal.length, `mock: ${ud.valg} valg gemt`)
    ud.atletBredde = await a.evaluate(() => document.documentElement.scrollWidth)
    krav(ud.atletBredde <= MOBILE.width + 1 && ud.coachBredde <= MOBILE.width + 1, `vandret rul: coach ${ud.coachBredde}, atlet ${ud.atletBredde}`)
    await actx.close()
  } finally { await mock.close?.() }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log(JSON.stringify(ud))
  console.log('RESULTAT: PASS')
} catch (e) { fejl = e; console.log(JSON.stringify(ud)); console.log('RESULTAT: FAIL') } finally {
  writeFileSync(`${OUT}/resultat.json`, JSON.stringify({ ...ud, fejl: fejl?.message ?? null }, null, 1))
  await browser.close(); await vite.stop()
}
if (fejl) { console.error(fejl); process.exitCode = 1 }
