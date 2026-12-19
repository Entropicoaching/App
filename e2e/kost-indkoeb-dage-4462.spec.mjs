// ORDRE 4462 (Marc 18. dec. kl. 20:41: kosten "forvirrer" en atlet; bygger på 4440-sporet): Indkøb på Kost i dag tæller
// som standard de samme dage som Færdig, uden at atleten fjerner dage. Vælges en dag mere, står det, hvilken.
// 390 px, mock, kun syntetisk "Atlet W". Højst 3 billeder.
// Kør: E2E_VITE_PORT=5462 E2E_MOCK_PORT=8462 VITE_SUPABASE_URL=http://127.0.0.1:8462 BILLED_MAPPE=<mappe> node e2e/kost-indkoeb-dage-4462.spec.mjs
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
    // Coachen fjerner ret 3 i første måltid med 3 retter og låser det sidste måltid til ret 1.
    const tre = ud.retterFoer.indexOf(3)
    if (tre >= 0) { await bokse.nth(tre).getByRole('button', { name: /^Fjern ret 3 i / }).click(); await c.waitForTimeout(300) }
    const sidst = ud.retterFoer.length - 1
    await bokse.nth(sidst).getByRole('button', { name: /^Kun ret 1 i / }).click(); await c.waitForTimeout(300)
    ud.retterEfter = await c.locator('[data-valg-retter]').evaluateAll(el => el.map(e => Number(e.getAttribute('data-valg-retter'))))
    krav(ud.retterEfter.length === ud.retterFoer.length - 1, `coach: låst måltid viser ingen valg: ${ud.retterEfter}`)
    if (tre >= 0 && tre !== sidst) krav(ud.retterEfter[tre] === 2, `coach: fjernet ret: ${ud.retterEfter}`)
    await c.locator('[data-valg-retter]').first().scrollIntoViewIfNeeded()
    ud.coachBredde = await c.evaluate(() => document.documentElement.scrollWidth)
    await c.getByRole('button', { name: 'Gem som kladde' }).and(c.locator(':enabled')).waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText(/[Kk]ladde gemt/).first().waitFor()
    await c.getByRole('button', { name: 'Aktivér for atleten' }).click()
    await c.getByText('Planen er aktiveret for atleten. Atleten kan vælge mellem retterne.').waitFor({ timeout: 60000 })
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
    await linje.click()
    const kortTal = []
    for (let i = 0; i < 8 && await a.locator('[data-kost-vaelg]').count(); i++) {
      const kort = a.locator('[data-kost-ret]')
      await kort.first().waitFor()
      kortTal.push(await kort.count())
      await kort.nth(1).click(); await a.waitForTimeout(400)
    }
    ud.kortTal = kortTal
    krav(kortTal.length === ud.retterEfter.length, `atlet: ${kortTal.length} skridt, forventet ${ud.retterEfter.length}`)
    const faerdig = a.locator('[data-kost-vaelg-faerdig]')
    krav(await faerdig.count() > 0, 'atlet: Færdig viser ikke indkøbslisten')
    await a.screenshot({ path: `${OUT}/a1-atlet-faerdig-390.png`, fullPage: true })
    ud.faerdigTekst = (await faerdig.locator('p').first().textContent()).trim()
    ud.faerdigAntal = Number(/^(\d+) varer/.exec(ud.faerdigTekst)?.[1])
    await a.getByRole('button', { name: 'Færdig', exact: true }).click(); await a.waitForTimeout(1500)
    // Knappen på Kost i dag: samme antal som Færdig uden at røre dagene.
    const knap = a.getByRole('button', { name: /^Indkøb \(\d+ vare/ }).first()
    await knap.waitFor({ timeout: 60000 })
    ud.knapTekst = (await knap.textContent()).trim()
    ud.knapAntal = Number(/\((\d+)/.exec(ud.knapTekst)?.[1])
    krav(ud.faerdigAntal === ud.knapAntal, `to tal: færdig ${ud.faerdigAntal}, knap ${ud.knapTekst}`)
    krav(!/andre dage/.test(ud.knapTekst), `knappen siger andre dage: ${ud.knapTekst}`)
    await knap.click(); await a.waitForTimeout(1500)
    ud.valgteDage = (await a.getByText(/^Valgte dage:/).first().textContent()).trim()
    ud.listeTekst = (await a.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).first().textContent()).trim()
    ud.listeAntal = Number((/af (\d+) købt/.exec(ud.listeTekst) || /(\d+) varer?/.exec(ud.listeTekst))?.[1])
    krav(ud.faerdigAntal === ud.listeAntal, `to tal: færdig ${ud.faerdigAntal}, liste ${ud.listeAntal}`)
    const note = a.locator('[data-indkoeb-valgdage]')
    ud.note = (await note.textContent()).trim()
    krav(/^Samme dage som dine valgte retter/.test(ud.note), `note: ${ud.note}`)
    await note.scrollIntoViewIfNeeded()
    await a.screenshot({ path: `${OUT}/a2-atlet-indkoeb-samme-dage-390.png` })
    // Atleten vælger i dag med: listen og knappen siger, at der er andre dage med.
    const boks = a.locator('input[type="checkbox"][aria-label^="Indkøb "]:not(:checked)').first()
    ud.ekstraDag = await boks.getAttribute('aria-label')
    await boks.check(); await a.waitForTimeout(2000)
    ud.noteEfter = (await note.textContent()).trim()
    krav(/^Også andre dage end dine valgte retter: /.test(ud.noteEfter), `note efter: ${ud.noteEfter}`)
    krav(ud.noteEfter.includes(ud.ekstraDag.replace(/^Indkøb /, '').replace(/[.]$/, '')), `note nævner ikke ${ud.ekstraDag}: ${ud.noteEfter}`)
    ud.listeEfter = (await a.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).first().textContent()).trim()
    await note.scrollIntoViewIfNeeded()
    await a.screenshot({ path: `${OUT}/a3-atlet-indkoeb-andre-dage-390.png` })
    await a.getByRole('button', { name: 'Luk indkøb' }).click(); await a.waitForTimeout(800)
    ud.knapEfter = (await a.getByRole('button', { name: /^Indkøb \(/ }).first().textContent()).trim()
    krav(/, også andre dage\)$/.test(ud.knapEfter), `knap efter: ${ud.knapEfter}`)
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
