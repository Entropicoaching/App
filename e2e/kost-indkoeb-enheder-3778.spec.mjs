// Ordre 3778 (Marc 6. dec.: kost og appens funktion for atlet og coach er prioritet; Marc 8. dec.: fuldt tryk): ugens indkøbsliste lægger enheder rigtigt sammen (3712). 390 px, lys og mørk. Kun syntetiske data.
// Samme vare i g, kg og stk, rå og kogt: g og kg samles, rå og kogt og stk holdes adskilt, og listen er den samme efter genindlæsning.
// Kør: E2E_VITE_PORT=5373 E2E_MOCK_PORT=8973 VITE_SUPABASE_URL=http://127.0.0.1:8973 UD_MAPPE=<mappe> node e2e/kost-indkoeb-enheder-3778.spec.mjs
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const UD = process.env.UD_MAPPE || join(import.meta.dirname, '..', 'plan', '3778')
mkdirSync(UD, { recursive: true })
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const MANDAG = new Date('2026-12-07T10:00:00Z')

// Skabeloner efter lagerets format: id er JSON af navn og makroer.
const skabelon = (navn, makro, ingredients) => ({ id: JSON.stringify([navn, ...makro]), name: navn,
  meal: { meal: navn, kcal: makro[0], protein: makro[1], carb: makro[2], fat: makro[3] }, ingredients })
const A = skabelon('Syntetisk skaal A', [500, 30, 50, 15], [
  { name: 'Syntetisk ris', quantity: 100, unit: 'g', preparation: 'kogt' },
  { name: 'Syntetisk ris', quantity: 80, unit: 'g', preparation: 'raa' },
  { name: 'Syntetisk banan', quantity: 100, unit: 'g' },
  { name: 'Syntetisk banan', quantity: 1, unit: 'stk' },
  { name: 'Syntetisk aeg', quantity: 2, unit: 'stk' }])
const B = skabelon('Syntetisk skaal B', [600, 35, 60, 20], [
  { name: 'Syntetisk ris', quantity: 50, unit: 'g.', preparation: 'Kogt' },
  { name: 'Syntetisk ris', quantity: 0.1, unit: 'kg', preparation: 'raa' },
  { name: 'Syntetisk banan', quantity: 2, unit: 'stk' },
  { name: 'Syntetisk aeg', quantity: 3, unit: 'stk' }])
// A en gang mandag, B to portioner tirsdag. Forventet: kogt ris 100+2*50, raa ris 80+2*100, banan 100 g, banan 1+2*2 stk, aeg 2+2*3 stk.
const FORVENTET = [
  { navn: 'Syntetisk ris', mgd: '200', enhed: 'g', tilb: 'kogt' },
  { navn: 'Syntetisk ris', mgd: '280', enhed: 'g', tilb: 'raa' },
  { navn: 'Syntetisk banan', mgd: '100', enhed: 'g', tilb: 'ukendt' },
  { navn: 'Syntetisk banan', mgd: '5', enhed: 'stk', tilb: 'ukendt' },
  { navn: 'Syntetisk aeg', mgd: '8', enhed: 'stk', tilb: 'ukendt' }]

const plus = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
// Sendt uge der starter i dag, så Kost viser i dag og ikke en kommende plan (som 3727).
const s = ugeSeed(MANDAG)
s.tables.meal_logs = (s.tables.meal_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID)
s.tables.kostplan_v1_plans.forEach((p, i) => { p.valid_from = plus(s.today, i) })
s.tables.kostplan_v1_versions.forEach((v, i) => { v.effective_from = plus(s.today, i) })
const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)

async function aabnUgeplan(page) {
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 90000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 90000 })
  await kost.getByRole('button', { name: /: spist som planlagt$/ }).first().waitFor({ timeout: 60000 })
  // Laget husker, om detaljerne var åbne; åbn kun hvis de er lukkede.
  const aabn = page.getByRole('button', { name: 'Uge og indkøb' })
  if (await aabn.count()) await aabn.click({ timeout: 90000 })
  const plan = page.locator('[data-focus="week-plan"]')
  await plan.waitFor({ state: 'attached', timeout: 90000 })
  if (!await plan.evaluate(n => n.open)) await plan.locator('summary').click({ timeout: 90000 })
  const sektion = page.getByRole('region', { name: 'Ugeplan fra egne måltidsskabeloner' })
  await sektion.waitFor({ state: 'visible', timeout: 90000 })
  return sektion
}
async function laesListe(sektion) {
  const liste = sektion.locator('details', { hasText: 'Ugens indkøbsliste' }).first()
  if (!await liste.evaluate(n => n.open)) await liste.locator('summary').click({ timeout: 90000 })
  const ul = liste.locator('ul').last()
  await ul.locator('li').first().waitFor({ state: 'visible', timeout: 90000 })
  const raekker = await ul.locator('li').evaluateAll(lis => lis.map(li => li.innerText))
  return raekker.map(t => {
    const m = t.match(/^(.+?): ([\d.,]+) (\S+) \(samlet behov\)/), tilb = t.match(/Tilberedning: ([^.]+)\./)
    return { navn: m?.[1], mgd: m?.[2], enhed: m?.[3], tilb: tilb?.[1].toLowerCase(), tekst: t.replace(/\s+/g, ' ') }
  })
}
const nøgle = r => `${r.navn}|${r.mgd}|${r.enhed}|${r.tilb}`
try {
  for (const skema of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: skema })
    const page = await ctx.newPage()
    page.on('pageerror', err => errors.push(err.message))
    await page.clock.install({ time: MANDAG })
    await page.goto(APP_URL, { timeout: 180000 })
    await page.evaluate(([id, data]) => { localStorage.setItem('entropi2:nutrition:skabeloner:v1:' + encodeURIComponent(id), JSON.stringify(data)) },
      [ATHLETE_ID, { version: 1, templates: [A, B] }])
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    let sektion = await aabnUgeplan(page)
    await sektion.getByLabel('Tilføj måltid til Mandag').selectOption({ label: A.name })
    await sektion.getByLabel('Tilføj måltid til Tirsdag').selectOption({ label: B.name })
    const felt = sektion.getByLabel(`Portioner af ${B.name} på Tirsdag, måltid 1`)
    await felt.fill('2'); await felt.press('Enter')
    const foer = await laesListe(sektion)
    const tjek = (liste, hvornaar) => {
      krav(liste.length === FORVENTET.length, `${skema} ${hvornaar}: forventede ${FORVENTET.length} linjer, fik ${liste.length}: ${liste.map(r => r.tekst).join(' | ')}`)
      for (const f of FORVENTET) krav(liste.some(r => nøgle(r) === nøgle(f)), `${skema} ${hvornaar}: mangler ${nøgle(f)} i ${liste.map(nøgle).join(' | ')}`)
    }
    tjek(foer, 'foer genindlaesning')
    await page.reload({ timeout: 180000 })
    sektion = await aabnUgeplan(page)
    const efter = await laesListe(sektion)
    tjek(efter, 'efter genindlaesning')
    krav(JSON.stringify(efter.map(nøgle)) === JSON.stringify(foer.map(nøgle)), `${skema}: listen skal være ens efter genindlæsning`)
    krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `${skema}: vandret scroll på 390 px`)
    await sektion.locator('details', { hasText: 'Ugens indkøbsliste' }).first().scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(UD, `3778-indkoeb-enheder-${skema}.png`) })
    console.log(JSON.stringify({ skema, linjer: efter.map(r => r.tekst.slice(0, 60)) }))
    await ctx.close()
  }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
} catch (e) { fejl = e } finally { await mock.close?.(); await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
