// 3505: coachen sender kostugen, sender en ændret uge igen med fejl i mock, og igen uden fejl; atleten ser ugen; coachen ser Set.
// Mock, 390 px, lys og mørk, højst 3 skærmbilleder. Kun syntetisk "Atlet W". Mocken har ingen RLS.
// Egen kørsel: E2E_VITE_PORT=5305 E2E_MOCK_PORT=8905 VITE_SUPABASE_URL=http://127.0.0.1:8905 node e2e/kost-send-igen-atlet-ser-3505.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MOBILE = { width: 390, height: 844 }
const uuid = n => `35050000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
// 300 g + 400 g af 150 kcal/100 g = 1050 kcal og 70 g protein; målet er det samme, så ugen ikke er låst.
const snapshot = frokost => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Frokost', portions: [{ grams: 300, food: food('syn:frokost', frokost) }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food('syn:aften', 'Syntetisk aftensret') }] }] })

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
const seed = buildSeed(); const t = seed.tables
for (const a of t.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W', kcal_target: 1050, protein_target: 70 })
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = t[n] ?? []

async function login(page, user) {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const tema = (page, navn) => page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), navn)
const ingenScroll = async (page, hvem) => { const b = await page.evaluate(() => document.documentElement.scrollWidth); krav(b <= MOBILE.width + 1, `vandret scroll på 390 px (${hvem}): ${b}`) }
const kostFane = async page => {
  await page.getByText('Atlet W', { exact: true }).first().click({ timeout: 60000 })
  const fane = page.getByRole('button', { name: /Kost & mål/ }).first()
  if (!(await fane.isVisible().catch(() => false))) await page.getByRole('button', { name: /^Mere/ }).first().click({ timeout: 60000 })
  await fane.click({ timeout: 60000 })
  const uge = page.locator('[data-claude-week]').first(); await uge.waitFor({ timeout: 60000 }); return uge
}
const fejlMock = (mock, times = 1) => fetch(`http://127.0.0.1:${MOCK_PORT}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ pathPrefix: '/rest/v1/kostplan_v1_approvals', method: 'POST', mode: '500', times }) })
const atletKost = async (page, navn) => {
  await login(page, ATHLETE_USER)
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 60000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' }); await kost.waitFor({ timeout: 60000 })
  await tema(page, navn); await kost.getByText(/Fra din kostplan/).first().waitFor({ timeout: 60000 }).catch(() => {}); await page.waitForTimeout(1500); return kost
}

async function koer(navn) {
  const fejl = []
  const mock = createMockSupabase({ users: seed.users, tables: structuredClone(seed.tables) })
  await mock.listen(MOCK_PORT)
  const plans = mock.table('kostplan_v1_plans'), versions = mock.table('kostplan_v1_versions'), approvals = mock.table('kostplan_v1_approvals')
  // Uge 1 som udkast (version 1 pr. dag, ingen godkendelser).
  for (let i = 0; i < 7; i++) {
    const plan = { id: uuid(1 + i), athlete_id: ATHLETE_ID, valid_from: plus(today, i), status: 'godkendt' }
    plans.push(plan)
    versions.push({ id: uuid(11 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: plus(today, -1), rationale: 'Syntetisk uge til 3505', ...structuredClone(snapshot('Syntetisk frokost A')) })
  }
  const side = async () => { const p = await browser.newPage({ viewport: MOBILE }); p.setDefaultTimeout(60000); p.setDefaultNavigationTimeout(90000); p.on('pageerror', e => fejl.push(e.message)); return p }
  const lyd = { send1: null, fejlTekst: null, statusEfterFejl: null }
  try {
    // 1. Coachen sender ugen.
    const c = await side(); await login(c, COACH_USER); await c.locator('[data-coach-idag]').waitFor({ timeout: 60000 })
    await tema(c, navn)
    let uge = await kostFane(c)
    await c.getByRole('button', { name: 'Send uge til atleten' }).click()
    await c.getByText(/^Sendt /).first().waitFor({ timeout: 60000 })
    krav(approvals.length === 7, `forventede 7 godkendelser efter første Send, fandt ${approvals.length}`)
    lyd.send1 = (await c.getByText(/^Sendt /).first().innerText())
    await ingenScroll(c, 'coach sendt')

    // 2. Coachen retter ugen (ny version pr. dag) og sender igen; første forsøg fejler i mocken.
    for (let i = 0; i < 7; i++) versions.push({ id: uuid(31 + i), plan_id: uuid(1 + i), version_no: 2, effective_from: plus(today, i), portion_guidance: null,
      basis_as_of: plus(today, -1), rationale: 'Syntetisk uge til 3505', ...structuredClone(snapshot('Syntetisk frokost B')) })
    await c.reload(); await tema(c, navn); uge = await kostFane(c)
    await uge.getByText('Ændret efter sending').waitFor({ timeout: 60000 })
    await fejlMock(mock, 1)
    await c.getByRole('button', { name: 'Send uge til atleten' }).click()
    const alarm = c.getByRole('alert').filter({ hasText: /kunne ikke sendes|ikke bekræftet/ }).first()
    await alarm.waitFor({ timeout: 60000 })
    lyd.fejlTekst = await alarm.innerText()
    krav(approvals.length === 7, `fejlet Send må ikke skrive godkendelser, fandt ${approvals.length}`)
    lyd.statusEfterFejl = await uge.locator('[data-status]').first().innerText()
    krav(/Ændret efter sending/.test(lyd.statusEfterFejl), `status efter fejl skal stå som ændret, ikke sendt: ${lyd.statusEfterFejl}`)
    krav(await c.getByRole('button', { name: 'Send uge til atleten' }).isEnabled(), 'Send skal kunne prøves igen efter fejl')

    // 3. Atleten ser stadig den først sendte uge, mens fejlen står.
    const a1 = await side(); let kost = await atletKost(a1, navn)
    let tekst = (await kost.innerText()).replace(/\s+/g, ' ')
    krav(/Fra din kostplan/.test(tekst), 'atleten ser ikke den sendte uge efter fejlet gensend')
    await a1.close()

    // 4. Send igen uden fejl; ugen står som sendt.
    await c.getByRole('button', { name: 'Send uge til atleten' }).click()
    await c.getByText(/^Sendt /).first().waitFor({ timeout: 60000 })
    krav(approvals.length === 14, `forventede 14 godkendelser efter gensend, fandt ${approvals.length}`)
    await ingenScroll(c, 'coach gensendt')
    await c.close()

    // 5. Atleten åbner Kost og ser den nye uge; set-rækker skrives.
    const a = await side(); kost = await atletKost(a, navn)
    for (let i = 0; i < 40 && mock.table('kostplan_v1_seen').length < 7; i++) await a.waitForTimeout(250)
    tekst = (await kost.innerText()).replace(/\s+/g, ' ')
    krav(/Fra din kostplan/.test(tekst), 'atleten ser ikke "Fra din kostplan" efter gensend: ' + tekst.slice(0, 500))
    krav(/frokost B/i.test(tekst) || /0 af 1\.?050 kcal/.test(tekst), `atleten ser ikke den rettede uge: ${tekst.slice(0, 300)}`)
    krav(mock.table('kostplan_v1_seen').length >= 7, `forventede set-rækker, fandt ${mock.table('kostplan_v1_seen').length}`)
    await ingenScroll(a, 'atlet')
    if (navn === 'lys') await a.screenshot({ path: join(OUT_DIR, '3505-atlet-ser-uge-lys.png') })
    await a.close()

    // 6. Coachen ser Set.
    const c2 = await side(); await login(c2, COACH_USER); await c2.locator('[data-coach-idag]').waitFor({ timeout: 60000 }); await tema(c2, navn)
    uge = await kostFane(c2)
    await uge.getByText(/Set af atleten \d+\. \w+/).waitFor({ timeout: 15000 })
    const coachTekst = await uge.innerText()
    krav(/Sendt \d+\. \w+/.test(coachTekst), 'coachen ser ikke Sendt <dato>')
    await ingenScroll(c2, 'coach set')
    await uge.scrollIntoViewIfNeeded()
    if (navn === 'moerk') await c2.screenshot({ path: join(OUT_DIR, '3505-coach-set-moerk.png') })
    await c2.close()
    krav(!fejl.length, 'browserfejl: ' + fejl.join('; '))
    return { tema: navn, ...lyd, godkendelser: approvals.length, seen: mock.table('kostplan_v1_seen').length }
  } finally { await mock.close?.() }
}

const vite = await startVite(); const browser = await launchBrowser()
let fejl = null; const kvit = []
try { for (const navn of ['lys', 'moerk']) kvit.push(await koer(navn)) } catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
console.log(JSON.stringify(kvit, null, 1))
if (fejl) { console.error('FAIL 3505', fejl); process.exitCode = 1 } else console.log('PASS 3505')
