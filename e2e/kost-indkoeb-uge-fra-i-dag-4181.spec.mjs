// Ordre 4181: indkøb mandag 14. dec. 2026, når ugen starter i dag og næste uge allerede er sendt. Listen må ikke springe til næste uge.
// Også: uge fra lørdag set om mandagen viser mandag til fredag. 390 px, mock, syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5481 E2E_MOCK_PORT=8481 VITE_SUPABASE_URL=http://127.0.0.1:8481 UD_MAPPE=<mappe> node e2e/kost-indkoeb-uge-fra-i-dag-4181.spec.mjs
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MOBILE = { width: 390, height: 844 }
const UD = process.env.UD_MAPPE || join(import.meta.dirname, '..', 'plan', '4181')
mkdirSync(UD, { recursive: true })
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const plus = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const MANDAG = new Date('2026-12-14T10:00:00Z')
const uuid = n => `41810000-0000-4000-8000-${String(n).padStart(12, '0')}`
const TABELLER = ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals']
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const treVarer = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 200, food: food('syn:morgen', 'Syntetisk morgenret') }] },
  { name: 'Frokost', portions: [{ grams: 300, food: food('syn:frokost', 'Syntetisk frokostret') }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food('syn:aften', 'Syntetisk aftensret') }] }] })
function tilfoejUge(t, start, forskydning) {
  for (let i = 0; i < 7; i++) {
    const plan = { id: uuid(forskydning + i), athlete_id: ATHLETE_ID, valid_from: plus(start, i), status: 'godkendt' }
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: uuid(forskydning + 20 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: plus(start, -3), rationale: 'Syntetisk uge til 4181', ...structuredClone(treVarer()) })
    t.kostplan_v1_approvals.push({ version_id: uuid(forskydning + 20 + i), plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: plus(start, -2) + 'T10:00:00.000001Z', approval_kind: 'coach' })
  }
}
const s = buildSeed({ now: MANDAG })
for (const a of s.tables.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W', kcal_target: a.kcal_target ?? 2600, protein_target: a.protein_target ?? 160 })
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_seen', ...TABELLER]) s.tables[n] = s.tables[n] ?? []
for (const n of TABELLER) s.tables[n] = []
const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)

// Atleten logger ind mandag, åbner Kost og Ugen og læser standardvalget i Indkøb (uden at trykke Hele ugen).
async function valgteDage(ugestarter, navn) {
  const frisk = Object.fromEntries(TABELLER.map(n => [n, []]))
  ugestarter.forEach((start, i) => tilfoejUge(frisk, start, 1 + 100 * i))
  for (const n of TABELLER) { mock.table(n).splice(0); mock.table(n).push(...frisk[n]) }
  const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' })
  const page = await ctx.newPage()
  page.on('pageerror', err => errors.push(err.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  await page.clock.install({ time: MANDAG })
  await page.goto(APP_URL, { timeout: 180000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 90000 })
  await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ state: 'visible', timeout: 90000 })
  const aabn = page.getByRole('button', { name: 'Uge og indkøb' })
  if (await aabn.count()) await aabn.first().click({ timeout: 90000 })
  const indkoeb = page.getByRole('region', { name: 'Indkøb fra kostplanen' })
  await indkoeb.waitFor({ state: 'visible', timeout: 90000 })
  await indkoeb.getByRole('list', { name: 'Samlet bruttobehov' }).waitFor({ state: 'visible', timeout: 90000 })
  const valgt = (await indkoeb.getByText(/^Valgte dage:/).innerText()).trim()
  const knapper = await indkoeb.getByRole('checkbox').evaluateAll(n => n.map(x => x.getAttribute('aria-label')).filter(l => /^Indkøb /.test(l ?? '')))
  krav((await page.evaluate(() => document.documentElement.scrollWidth)) <= MOBILE.width + 1, `${navn}: vandret scroll ved 390 px`)
  await indkoeb.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(UD, `4181-${navn}.png`) })
  await ctx.close()
  return { valgt, knapper }
}
try {
  // 1. Marcs kosttest: uge fra mandag 14. dec. (i dag), næste uge fra 21. dec. er også sendt.
  const a = await valgteDage(['2026-12-14', '2026-12-21'], 'uge-fra-i-dag')
  console.log(JSON.stringify({ uge_fra_i_dag: a }))
  krav(/mandag 14\. dec/.test(a.valgt) && /søndag 20\. dec/.test(a.valgt), 'uge fra i dag skal vælge mandag 14. til søndag 20. dec: ' + a.valgt)
  krav(!/2[1-7]\. dec/.test(a.valgt) && a.knapper.length === 7, 'uge fra i dag må ikke springe til næste uge: ' + a.valgt)
  // 2. Uge fra lørdag 12. dec. set om mandagen, næste uge fra lørdag 19. dec. sendt: mandag til fredag.
  const b = await valgteDage(['2026-12-12', '2026-12-19'], 'uge-fra-loerdag')
  console.log(JSON.stringify({ uge_fra_loerdag: b }))
  krav(/mandag 14\. dec/.test(b.valgt) && /fredag 18\. dec/.test(b.valgt) && !/19\. dec|20\. dec/.test(b.valgt),
    'uge fra lørdag skal vælge mandag 14. til fredag 18. dec: ' + b.valgt)
  krav(b.knapper.length === 5, 'uge fra lørdag skal have 5 dagknapper: ' + b.knapper.length)
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log('4181 e2e PASS')
} catch (e) { fejl = e } finally { await mock.close?.(); await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
