// Ordre 3792 (Marc 6. dec.: kost og appens funktion er prioritet): afkrydsninger fra søndag holder mandag, når den sendte uge starter mandag (3764, purchaseMarkers.mjs sammeSendteUge). 390 px, lys og mørk.
// Negativ sag: en ny uge uden fælles dage nulstiller. Kør: E2E_VITE_PORT=5392 E2E_MOCK_PORT=8992 VITE_SUPABASE_URL=http://127.0.0.1:8992 UD_MAPPE=<mappe> node e2e/kost-indkoeb-soendag-mandag-3792.spec.mjs
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MOBILE = { width: 390, height: 844 }
const UD = process.env.UD_MAPPE || join(import.meta.dirname, '..', 'plan', '3792')
mkdirSync(UD, { recursive: true })
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const plus = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
// Søndag 6. dec. 2026 (ugen før), mandag 7. dec. (første dag i den sendte uge) og mandag 14. dec. (næste uge), midt på dagen dansk tid.
const SOENDAG = new Date('2026-12-06T10:00:00Z'), MANDAG = new Date('2026-12-07T10:00:00Z'), NAESTE_MANDAG = new Date('2026-12-14T10:00:00Z')
const uuid = n => `37920000-0000-4000-8000-${String(n).padStart(12, '0')}`
const TABELLER = ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals']

const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const treVarer = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 200, food: food('syn:morgen', 'Syntetisk morgenret') }] },
  { name: 'Frokost', portions: [{ grams: 300, food: food('syn:frokost', 'Syntetisk frokostret') }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food('syn:aften', 'Syntetisk aftensret') }] }] })
// 3943: soendagens liste dækker 6 sendte dage, mandagens 7. Siden 3854 nulstilles Koebt, når grambehovet stiger, så ugens sidste dag
// har en egen vare (ingen af de tre krydsede stiger). Ugen har stadig 7 dage, så weekEnd findes.
const sidsteDagsVare = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Aftensmad', portions: [{ grams: 300, food: food('syn:sidste', 'Syntetisk sidste dags ret') }] }] })
// En sendt uge på 7 dage fra og med en mandag; id-forskydning adskiller ugerne.
function tilfoejUge(t, mandag, forskydning, sidsteEgenVare = false) {
  for (let i = 0; i < 7; i++) {
    const plan = { id: uuid(forskydning + i), athlete_id: ATHLETE_ID, valid_from: plus(mandag, i), status: 'godkendt' }
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: uuid(forskydning + 20 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: plus(mandag, -3), rationale: 'Syntetisk uge til 3792', ...structuredClone(sidsteEgenVare && i === 6 ? sidsteDagsVare() : treVarer()) })
    t.kostplan_v1_approvals.push({ version_id: uuid(forskydning + 20 + i), plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: plus(mandag, -2) + 'T10:00:00.000001Z', approval_kind: 'coach' })
  }
}
const s = buildSeed({ now: MANDAG })
for (const a of s.tables.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W', kcal_target: a.kcal_target ?? 2600, protein_target: a.protein_target ?? 160 })
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_seen', ...TABELLER]) s.tables[n] = s.tables[n] ?? []
for (const n of TABELLER) s.tables[n] = []
s.tables.meal_logs = s.tables.meal_logs.filter(r => r.athlete_id !== ATHLETE_ID)
const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)

// Kost > Uge og indkøb > Hele ugen på et givent tidspunkt. Søndag har ugens plan endnu ikke i dag, så "spist som planlagt" kræves kun, når dagen har en plan.
async function aabnListe(ctx, nu, log, medPlanIDag) {
  const page = await ctx.newPage()
  page.on('pageerror', err => errors.push(err.message))
  await page.clock.install({ time: nu })
  await page.goto(APP_URL, { timeout: 180000 })
  if (log) {
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
  }
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 90000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 90000 })
  if (medPlanIDag) await kost.getByRole('button', { name: /: spist som planlagt$/ }).first().waitFor({ timeout: 60000 })
  const aabn = page.getByRole('button', { name: 'Uge og indkøb' })
  if (await aabn.count()) await aabn.first().click({ timeout: 90000 })
  const indkoeb = page.getByRole('region', { name: 'Indkøb fra kostplanen' })
  await indkoeb.waitFor({ state: 'visible', timeout: 90000 })
  const hele = indkoeb.getByRole('button', { name: 'Hele ugen', exact: true })
  if (await hele.count()) await hele.click({ timeout: 90000 })
  const liste = indkoeb.getByRole('list', { name: 'Samlet bruttobehov' })
  await liste.waitFor({ state: 'visible', timeout: 90000 })
  await indkoeb.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).waitFor({ timeout: 90000 })
  return { page, indkoeb, liste }
}
const mangler = async indkoeb => (await indkoeb.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).innerText()).trim()
const krydsede = async liste => (await liste.locator('[aria-checked="true"]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).sort()
const ingenScroll = async page => (await page.evaluate(() => document.documentElement.scrollWidth)) <= MOBILE.width + 1
try {
  for (const [i, skema] of ['light', 'dark'].entries()) {
    // Mocken starter hver runde med kun den ene sendte uge (mandag 7. til søndag 13. dec.).
    const frisk = Object.fromEntries(TABELLER.map(n => [n, []])); tilfoejUge(frisk, '2026-12-07', 1, true)
    for (const n of TABELLER) { mock.table(n).splice(0); mock.table(n).push(...frisk[n]) }
    const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: skema })
    // 1. Søndag: afkryds tre varer.
    const son = await aabnListe(ctx, SOENDAG, true, false)
    const antal = await son.liste.locator('[aria-checked]').count(); krav(antal >= 3, `${skema}: listen skal have mindst tre varer: ${antal}`)
    const foer = await mangler(son.indkoeb)
    for (let k = 0; k < 3; k++) await son.liste.locator('[aria-checked]').nth(k).click()
    const tre = await krydsede(son.liste); krav(tre.length === 3, `${skema}: tre varer skal være krydset søndag: ${tre.length}`)
    const sonMangler = await mangler(son.indkoeb); krav(sonMangler !== foer, `${skema}: tælleren skal ændre sig søndag: ${foer} mod ${sonMangler}`)
    await son.page.close()
    // 2. Mandag (ny side, samme enhed og lager): afkrydsningerne står.
    const man = await aabnListe(ctx, MANDAG, false, true)
    const mandagKrydsede = await krydsede(man.liste)
    krav(mandagKrydsede.length === 3, `${skema}: tre varer skal stå krydset mandag, fandt ${mandagKrydsede.length}`)
    krav(JSON.stringify(mandagKrydsede) === JSON.stringify(tre), `${skema}: samme tre varer mandag: ${JSON.stringify(tre)} mod ${JSON.stringify(mandagKrydsede)}`)
    krav(await man.liste.locator('[aria-checked]').count() === antal + 1, `${skema}: de samme varer plus ugens sidste dags egen vare mandag`) // 3943: +1 for sidste dags vare
    krav(await ingenScroll(man.page), `${skema}: vandret scroll på 390 px`)
    const manMangler = await mangler(man.indkoeb)
    await man.indkoeb.scrollIntoViewIfNeeded(); await man.page.screenshot({ path: join(UD, `3792-indkoeb-mandag-${skema}.png`) })
    await man.page.close()
    // 3. Negativ sag: en ny sendt uge uden fælles dage med den gamle (mandag 14. dec.) nulstiller.
    const frem = Object.fromEntries(TABELLER.map(n => [n, []])); tilfoejUge(frem, '2026-12-14', 100)
    for (const n of TABELLER) mock.table(n).push(...frem[n])
    const ny = await aabnListe(ctx, NAESTE_MANDAG, false, true)
    krav(await ny.liste.locator('[aria-checked="true"]').count() === 0, `${skema}: ny uge uden fælles dage skal nulstille afkrydsningerne`)
    console.log(JSON.stringify({ skema, foer, soendag: sonMangler, mandag: manMangler, krydset: tre.length, nyUgeKrydset: 0 }))
    await ctx.close()
  }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
} catch (e) { fejl = e } finally { await mock.close?.(); await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
