// ORDRE 4439 (Marc 18. dec.: kontrol fra coach og skill, variation på dagen for atleten): coachen genererer retter, retter
// gram i ret 2, gemmer kladden, lukker og genåbner den; retterne og grammene står der stadig. Coachen aktiverer fra den
// genåbnede kladde, og atleten ser de rettede gram i sit valg. 390 px, mock, kun syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5439 E2E_MOCK_PORT=8439 VITE_SUPABASE_URL=http://127.0.0.1:8439 BILLED_MAPPE=<mappe> node e2e/kost-kladde-valg-4439.spec.mjs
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
async function aabnEditor(c, imorgen) {
  await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 })
  await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  const li = c.locator(`li[data-day="${imorgen}"]`)
  await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
  await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
  await c.locator('input[name="maintenanceKcal"]').waitFor()
}
const retTal = c => c.locator('[data-valg-retter]').evaluateAll(el => el.map(e => Number(e.getAttribute('data-valg-retter'))))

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
    await login(c, COACH_USER); await aabnEditor(c, imorgen)
    for (let mi = 0; mi < 3; mi++) {
      await c.locator(`select[name="template-food-${mi}-0"]`).selectOption('')
      await c.locator(`input[name="template-minGrams-${mi}-0"]`).fill('')
      await c.locator(`input[name="template-maxGrams-${mi}-0"]`).fill('')
    }
    await c.locator('form:has(select[name="maaltidstal"])').getByRole('button', { name: 'Generér forslag' }).click()
    await c.locator('[data-valg-retter]').first().waitFor({ timeout: 60000 })
    ud.retterFoer = await retTal(c)
    krav(ud.retterFoer.length >= 3 && ud.retterFoer.every(n => n >= 2 && n <= 3), `coach: 2 til 3 retter pr. måltid, fik ${ud.retterFoer}`)
    // Coachen retter første vare i ret 2 i første måltid med retter.
    const felt = c.locator('input[name^="grams-valg-"][name$="-1-0"]').first()
    ud.feltNavn = await felt.getAttribute('name')
    ud.gramFoer = await felt.inputValue()
    ud.gramRettet = String(Math.round(Number(ud.gramFoer) / 5) * 5 + 15)
    await felt.fill(ud.gramRettet); await c.waitForTimeout(300)
    krav(await felt.inputValue() === ud.gramRettet, `coach: feltet viser ${await felt.inputValue()}`)
    await felt.scrollIntoViewIfNeeded()
    await c.screenshot({ path: `${OUT}/c1-coach-ret2-gram-390.png` })
    await c.getByRole('button', { name: 'Gem som kladde' }).and(c.locator(':enabled')).waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText(/[Kk]ladde gemt/).first().waitFor()
    // Coachen lukker kladden (genindlæser appen) og åbner den igen.
    await c.reload(); await aabnEditor(c, imorgen)
    await c.locator('[data-valg-retter]').first().waitFor({ timeout: 60000 })
    ud.retterGenaabnet = await retTal(c)
    krav(JSON.stringify(ud.retterGenaabnet) === JSON.stringify(ud.retterFoer), `coach: genåbnet ${ud.retterGenaabnet}, før ${ud.retterFoer}`)
    const igen = c.locator(`input[name="${ud.feltNavn}"]`)
    ud.gramGenaabnet = await igen.inputValue()
    krav(ud.gramGenaabnet === ud.gramRettet, `coach: genåbnet gram ${ud.gramGenaabnet}, rettet ${ud.gramRettet}`)
    await igen.scrollIntoViewIfNeeded()
    await c.screenshot({ path: `${OUT}/c2-coach-genaabnet-390.png` })
    ud.coachBredde = await c.evaluate(() => document.documentElement.scrollWidth)
    await c.getByRole('button', { name: 'Aktivér for atleten' }).and(c.locator(':enabled')).waitFor({ timeout: 60000 })
    await c.getByRole('button', { name: 'Aktivér for atleten' }).click()
    await c.getByText('Planen er aktiveret for atleten. Atleten kan vælge mellem retterne.').waitFor({ timeout: 60000 })
    await c.screenshot({ path: `${OUT}/c3-coach-sendt-390.png` })
    const alt = mock.table('kost_valg_v1_alternativer'), mi = Number(ud.feltNavn.split('-')[2])
    ud.alternativer = alt.length
    const raekke = alt.find(a => a.maaltid_nr === mi && a.alternativ_nr === 1)
    ud.gramGemt = raekke?.meal?.portions?.[0]?.grams
    krav(ud.gramGemt === Number(ud.gramRettet), `mock: ret 2 gemt med ${ud.gramGemt} g, rettet ${ud.gramRettet}`)
    ud.trinAtlet = [...new Set(alt.map(a => a.maaltid_nr))].sort((x, y) => x - y).indexOf(mi)
    await cctx.close()

    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), a = await actx.newPage(); a.setDefaultTimeout(240000)
    a.on('pageerror', e => errors.push(`atlet: ${e.message}`))
    await login(a, ATHLETE_USER)
    await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 240000 })
    const linje = a.locator('[data-kost-vaelg-linje]')
    await linje.waitFor({ timeout: 60000 }); await a.waitForTimeout(1000)
    await linje.click()
    for (let i = 0; i < 8 && await a.locator('[data-kost-vaelg]').count(); i++) {
      const kort = a.locator('[data-kost-ret]')
      await kort.first().waitFor()
      if (i === ud.trinAtlet) {
        ud.atletKort = (await kort.nth(1).innerText()).replace(/\s+/g, ' ')
        await a.screenshot({ path: `${OUT}/a1-atlet-ret2-rettet-gram-390.png` })
      }
      await kort.nth(1).click(); await a.waitForTimeout(400)
    }
    krav(ud.atletKort?.includes(`${ud.gramRettet} g`), `atlet: ret 2 viser ikke ${ud.gramRettet} g: ${ud.atletKort}`)
    await a.screenshot({ path: `${OUT}/a2-atlet-faerdig-390.png`, fullPage: true })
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
