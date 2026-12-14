// ORDRE 4099: Kost, Fælles ved 390 px mod mocken med to koblede prøvebrugere (kun syntetiske navne).
// Atlet A og prøvebruger B har hver en sendt kostuge; Fælles viser begge med dagens tal og en fælles indkøbsliste.
// Egne porte: E2E_VITE_PORT, E2E_MOCK_PORT og VITE_SUPABASE_URL sættes af kalderen.
// Kør: node e2e/kost-faelles-4099.skaerm.mjs <billedmappe>   og uden tabel: E2E_HIDE_TABLES=kost_husstand_medlem_v1 (samme kommando)
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4099'
mkdirSync(OUT, { recursive: true })
const UDEN = (process.env.E2E_HIDE_TABLES || '').includes('kost_husstand_medlem_v1')
const PARTNER_ID = '40990000-0000-4000-8000-0000000000b2'
const HUS = '40990000-0000-4000-8000-0000000000c1'
const uuid = n => `40990000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const vare = navn => FOODS.find(f => f.name === navn)
const uge = faktor => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 250 * faktor, food: vare('Skyr naturel') }, { grams: 60 * faktor, food: vare('Havregryn') }] },
  { name: 'Aftensmad', portions: [{ grams: 150 * faktor, food: vare('Kyllingebryst') }, { grams: 250 * faktor, food: vare('Ris kogt') }, { grams: 150 * faktor, food: vare('Broccoli') }] }] })

function seed(now = new Date()) {
  const s = buildSeed({ now })
  const t = s.tables
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)
  for (const a of t.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Prøvebruger A', kcal_target: 2600, protein_target: 160 })
  t.athletes.push({ id: PARTNER_ID, coach_id: COACH_USER.id, user_id: null, name: 'Prøvebruger B', email: 'b@e2e.test', status: 'active', kcal_target: 2000, protein_target: 120 })
  for (const name of ['meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[name] = t[name] ?? []
  const sendt = plus(today, -1) + 'T10:00:00.000001Z'
  ;[[ATHLETE_ID, 1, 1.2], [PARTNER_ID, 101, 0.9]].forEach(([athlete, base, faktor]) => {
    for (let i = 0; i < 7; i++) {
      const plan = { id: uuid(base + i), athlete_id: athlete, valid_from: plus(today, i), status: 'godkendt' }
      t.kostplan_v1_plans.push(plan)
      t.kostplan_v1_versions.push({ id: uuid(base + 20 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
        basis_as_of: plus(today, -2), rationale: 'Syntetisk uge til 4099', ...structuredClone(uge(faktor)) })
      t.kostplan_v1_approvals.push({ version_id: uuid(base + 20 + i), plan_id: plan.id, athlete_id: athlete, approved_at: sendt, approval_kind: 'coach' })
    }
  })
  t.kost_husstand_medlem_v1 = [
    { husstand_id: HUS, athlete_id: ATHLETE_ID, navn: 'Prøvebruger A', status: 'accepteret' },
    { husstand_id: HUS, athlete_id: PARTNER_ID, navn: 'Prøvebruger B', status: 'accepteret' }]
  t.kost_husstand_invitation_v1 = [{ id: uuid(900), husstand_id: HUS, email: null, kode: 'KH7P2Q9M', status: 'aaben', fra_navn: 'Prøvebruger A', udloeber: plus(today, 10) + 'T00:00:00Z' }]
  return { ...s, today }
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables, today } = seed()
  const mock = createMockSupabase({ users, tables })
  await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  try {
    const page = await ctx.newPage()
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    // Mocken kender ikke husstandens funktion; svaret er de summer, funktionen giver (kun i dag, kun medlemmer).
    await page.route('**/rest/v1/rpc/kost_husstand_v1_dagstal', route => route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify([{ athlete_id: ATHLETE_ID, kcal: 1840, protein: 131 }, { athlete_id: PARTNER_ID, kcal: 1290, protein: 88 }]) }))
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 30000 })
    await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(2500)
    const faelles = page.getByRole('region', { name: 'Fælles', exact: true })
    if (UDEN) {
      const antal = await faelles.count()
      console.log('uden tabel: Fælles-sektioner', antal)
      await page.screenshot({ path: join(OUT, 'uden-tabel-kost.png'), fullPage: false })
      if (antal !== 0) throw new Error('Fælles skulle være skjult uden tabel')
      return
    }
    await faelles.scrollIntoViewIfNeeded()
    await faelles.screenshot({ path: join(OUT, 'faelles-lukket.png') })
    await faelles.getByRole('button', { name: 'Åbn Fælles' }).click()
    await faelles.getByRole('list', { name: 'Medlemmer' }).waitFor({ timeout: 15000 })
    await faelles.getByRole('button', { name: 'Lav fælles indkøbsliste' }).click()
    const liste = page.getByRole('region', { name: 'Fælles indkøbsliste' })
    await liste.waitFor({ timeout: 30000 })
    const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
    console.log('medlemmer:', (await faelles.getByRole('list', { name: 'Medlemmer' }).innerText()).replace(/\n/g, ' | '))
    console.log('liste:', (await liste.innerText()).replace(/\n/g, ' | '))
    console.log('vandret bredde', bredde, 'sidefejl', JSON.stringify(fejl))
    await faelles.screenshot({ path: join(OUT, 'faelles-aaben.png') })
    if (bredde > 391) throw new Error('Vandret scroll på 390 px: ' + bredde)
    if (fejl.length) throw new Error('Sidefejl: ' + fejl.join('; '))
  } finally { await ctx.close(); await browser.close(); await mock.close().catch(() => {}); await vite.stop() }
}

main().catch(err => { console.error(err); process.exit(1) })
