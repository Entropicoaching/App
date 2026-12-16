// ORDRE 2707: ny klient med godkendt kostplan; coachen ændrer kcal- og proteinmål, og atleten ser tallene (mock, 390x844, lys, syntetisk data).
// Egen koersel: E2E_VITE_PORT=5270 E2E_MOCK_PORT=8970 VITE_SUPABASE_URL=http://127.0.0.1:8970 node e2e/kost-ny-klient-kostmaal-2707.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const uuid = n => `67000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const snapshot = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Frokost', portions: [{ grams: 300, food: food('syn:frokost', 'Syntetisk frokostret') }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food('syn:aften', 'Syntetisk aftensret') }] }] })
const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = t[n] ?? []
  // E2E_IDAG=ÅÅÅÅ-MM-DD styrer uret i browser og mock (prøven må ikke afhænge af dagen den køres); uden den bruges maskinens ur.
  const IDAG = process.env.E2E_IDAG
  const today = IDAG || new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  if (IDAG) mock.setClock(IDAG + 'T10:00:00Z')
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    const opts = { viewport: MOBILE, colorScheme: 'light' }
    const sidePaaUr = async ctx => { const side = await ctx.newPage(); if (IDAG) await side.clock.install({ time: new Date(IDAG + 'T10:00:00Z') }); return side }
    const coach = await sidePaaUr(await browser.newContext(opts)); coach.setDefaultTimeout(9000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    const atlet = await sidePaaUr(await browser.newContext(opts)); atlet.setDefaultTimeout(9000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Testklient', email: MAIL, kcal_target: 2600, protein_target: 160, goal: 'maintain' })
    const klient = mock.table('athletes').find(a => a.email === MAIL)
    for (let i = 0; i < 7; i++) {
      const plan = { id: uuid(100 + i), athlete_id: klient.id, valid_from: plus(today, i), status: 'godkendt' }
      mock.table('kostplan_v1_plans').push(plan)
      const vid = uuid(120 + i)
      mock.table('kostplan_v1_versions').push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from,
        portion_guidance: null, basis_as_of: plus(today, -1), rationale: 'Syntetisk uge 1 til 2707', ...structuredClone(snapshot()) })
      mock.table('kostplan_v1_approvals').push({ version_id: vid, plan_id: plan.id, athlete_id: klient.id, approved_at: plus(today, -1) + 'T10:00:00.000001Z', approval_kind: 'coach' })
    }

    // Atleten opretter login.
    await atlet.goto(APP_URL)
    await atlet.getByText('Opret her').click({ timeout: 15000 })
    await atlet.locator('#athlete-auth-email').fill(MAIL)
    await atlet.locator('#athlete-auth-password').fill(KODE)
    await atlet.getByRole('button', { name: /Opret konto/ }).click()
    await atlet.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: 15000 })
    for (let i = 0; i < 8; i++) {
      const v = atlet.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i })
      if (!(await v.count())) break
      await v.first().click(); await atlet.waitForTimeout(500)
    }
    const spring = atlet.getByRole('button', { name: /Spring guiden over/ })
    if (await spring.count()) await spring.first().click().catch(() => {})
    const visKost = async hvor => {
      await atlet.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
      await atlet.getByRole('region', { name: 'Kost i dag' }).waitFor({ timeout: 20000 })
      await atlet.waitForTimeout(1500)
      const k = await tekst(atlet)
      console.log(`ATLET-KOST ${hvor}:`, k.slice(0, 1200))
      return k
    }
    await visKost('start')
    // 4241: i det kompakte kort har måltidet Spist i Ugens måltid.
    const ugen = atlet.locator('section[data-uge-overblik]')
    await ugen.locator('[data-maaltid-kort]').first().click({ timeout: 15000 })
    await ugen.getByRole('button', { name: 'Frokost: Spist som planlagt' }).click({ timeout: 15000 })
    await atlet.waitForTimeout(1200)
    const foer = await visKost('foer-log')

    // Coachen ændrer målene til 2400 og 170.
    await coach.goto(APP_URL)
    await coach.locator('#athlete-auth-email').fill(COACH_USER.email)
    await coach.locator('#athlete-auth-password').fill(COACH_USER.password)
    await coach.getByRole('button', { name: 'Log ind' }).click()
    await coach.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 20000 })
    await coach.getByRole('button', { name: /Kost & mål/ }).first().click({ timeout: 15000 })
    const region = coach.getByRole('region', { name: 'Kostmål og vægtgrundlag' })
    await region.waitFor({ timeout: 20000 })
    // Planens dagsmål læses asynkront; uden ventetid ses profilens mål først (løb mellem prøve og læsning).
    await region.getByText(/1\.050 kcal/).first().waitFor({ timeout: 15000 }).catch(() => {})
    const coachFoer = (await region.innerText()).replace(/\s+/g, ' ')
    console.log('COACH-FOER:', coachFoer.slice(0, 300))
    // 2739: med en aktiv godkendt plan er planens dagsmaal (1.050 kcal, 70 g) det eneste maal; profilens 2600 og 160 vises ikke.
    krav(/1\.050 kcal/.test(coachFoer) && /70 g/.test(coachFoer) && !/Energi 2\.?600 kcal/.test(coachFoer), `coachen ser ikke planens 1050 og 70 før ændring: ${coachFoer}`)
    await region.getByRole('button', { name: 'Rediger', exact: true }).click({ timeout: 15000 })
    const tal = region.locator('input[type=number]')
    const n = await tal.count()
    await tal.nth(n - 2).fill('2400'); await tal.nth(n - 1).fill('170')
    await region.getByRole('button', { name: 'Gem', exact: true }).click()
    await coach.waitForTimeout(1500)
    krav(klient.kcal_target === 2400 && klient.protein_target === 170, `databasen: kcal ${klient.kcal_target} protein ${klient.protein_target}`)
    const coachEfter = (await region.innerText()).replace(/\s+/g, ' ')
    console.log('COACH-EFTER:', coachEfter.slice(0, 300))
    krav(/1\.050 kcal/.test(coachEfter) && !/Energi 2\.?400 kcal/.test(coachEfter), `coachens visning skal stadig vise planens maal, ikke profilen: ${coachEfter}`)
    await coach.screenshot({ path: join(OUT_DIR, '2707-coach-kostmaal.png') })

    // Atleten genindlæser og ser sine tal.
    await atlet.reload()
    const efter = await visKost('efter')
    await atlet.screenshot({ path: join(OUT_DIR, '2707-atlet-kost.png') })
    const tal2 = s => (s.match(/\d[\d.]* ?(kcal|g)\b[^.]{0,40}/g) || []).join(' | ')
    console.log('FOER-TAL:', tal2(foer))
    console.log('EFTER-TAL:', tal2(efter))
    // 4251: protein vises som coachens mål (profilen); kcal som planens dagsmål.
    krav(/450 af 1\.050 kcal · 30 af 160 g protein/.test(foer) && !/Mål 2\.600/.test(foer), `atleten ser planens 1050 kcal og coachens protein 160 g: ${foer.slice(0, 300)}`)
    krav(/450 af 1\.050 kcal · 30 af 170 g protein/.test(efter) && !/Mål 2\.400/.test(efter), `atleten ser planens kcal og coachens nye protein 170 g efter Gem: ${efter.slice(0, 300)}`)
    // Uden aktiv plan er profilens tal maalet igen (atletens Kost-fane kraever en plan): coachens Gem (2400 og 170) staar i Kostmaal.
    for (const n of ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals']) mock.table(n).length = 0
    await coach.reload()
    await coach.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 20000 })
    await coach.getByRole('button', { name: /Kost & mål/ }).first().click({ timeout: 15000 })
    const udenPlan = (await coach.getByRole('region', { name: 'Kostmål og vægtgrundlag' }).innerText()).replace(/\s+/g, ' ')
    console.log('COACH-UDEN-PLAN:', udenPlan.slice(0, 200))
    krav(/2\.?400 kcal/.test(udenPlan) && /170 g/.test(udenPlan), `uden plan skal coachen se profilens 2400 og 170: ${udenPlan}`)
    const scroll = await atlet.evaluate(() => document.documentElement.scrollWidth)
    krav(scroll <= MOBILE.width + 1, `vandret scroll på 390 px (${scroll} px)`)
    krav(!fejl.length, `browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().then(() => console.log('GRØN'), e => { console.error('FEJL:', e.message); process.exit(1) })
