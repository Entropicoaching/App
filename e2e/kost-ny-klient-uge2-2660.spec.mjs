// ORDRE 2660: kostens uge 2 for en ny klient (mock, 390x844, Chromium, syntetisk data).
// Uge 1 kostplan godkendt og ét måltid logget; derefter dag 8: uge 2 lægges som nye planrækker (version 1 pr. dag, godkendt) som skillens skriv-forslag.
// Dag 8 sættes ved at flytte uge 1 og loggen 7 dage tilbage (som tiden går), ikke ved at pille ved uret. Hvert brud noteres som STOP (niveau 1 brud, 2 forvirrer, 3 smag).
// Egen koersel: E2E_VITE_PORT=5260 E2E_MOCK_PORT=8960 VITE_SUPABASE_URL=http://127.0.0.1:8960 node e2e/kost-ny-klient-uge2-2660.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const stops = []
const stop = (niv, hvor, tekst) => { stops.push({ niv, hvor, tekst }); console.log(`STOP ${niv} [${hvor}] ${tekst}`) }
const uuid = n => `66000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const snapshot = uge => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: uge === 1 ? [
  { name: 'Frokost', portions: [{ grams: 300, food: food('syn:frokost', 'Syntetisk frokostret') }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food('syn:aften', 'Syntetisk aftensret') }] }] : [
  { name: 'Frokost', portions: [{ grams: 350, food: food('syn:uge2-frokost', 'Syntetisk uge2-frokostret') }] },
  { name: 'Aftensmad', portions: [{ grams: 450, food: food('syn:uge2-aften', 'Syntetisk uge2-aftensret') }] }] })
const tekst = page => page.locator('body').innerText()

// Et trin, der aldrig vælter prøven: fejlen bliver et STOP og et skærmbillede.
async function trin(page, navn, niv, fn) {
  try { await fn(); console.log(`OK ${navn}`); return true }
  catch (e) {
    stop(niv, navn, String(e.message).split('\n')[0].slice(0, 220))
    try { await page.screenshot({ path: join(OUT_DIR, `2660-stop-${navn.replace(/\W+/g, '-')}.png`) }) } catch { /* ignoreret */ }
    return false
  }
}
async function ingenScroll(page, hvor) {
  const b = await page.evaluate(() => document.documentElement.scrollWidth)
  if (b > MOBILE.width + 1) stop(2, hvor, `vandret scroll på 390 px (${b} px)`)
}
async function login(page, bruger) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = t[n] ?? []
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    const cctx = await browser.newContext({ viewport: MOBILE })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(9000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    const actx = await browser.newContext({ viewport: MOBILE })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(9000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Testklient', email: MAIL, kcal_target: 2600, protein_target: 160, goal: 'maintain' })
    const klient = mock.table('athletes').find(a => a.email === MAIL)

    // 1. Uge 1 (dag 1 til 7 fra i dag): plan + version 1 + godkendelse pr. dag, som skillens skriv-forslag.
    const laegUge = (uge, start, sendt) => {
      for (let i = 0; i < 7; i++) {
        const plan = { id: uuid(uge * 100 + i), athlete_id: klient.id, valid_from: plus(start, i), status: 'godkendt' }
        mock.table('kostplan_v1_plans').push(plan)
        const vid = uuid(uge * 100 + 20 + i)
        mock.table('kostplan_v1_versions').push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from,
          portion_guidance: null, basis_as_of: plus(start, -1), rationale: `Syntetisk uge ${uge} til 2660`, ...structuredClone(snapshot(uge)) })
        mock.table('kostplan_v1_approvals').push({ version_id: vid, plan_id: plan.id, athlete_id: klient.id, approved_at: sendt, approval_kind: 'coach' })
      }
    }
    laegUge(1, today, plus(today, -1) + 'T10:00:00.000001Z')

    // 2. Atleten opretter login og logger ét måltid i uge 1.
    await atlet.goto(APP_URL)
    await trin(atlet, 'atlet-opret-login', 1, async () => {
      await atlet.getByText('Opret her').click({ timeout: 15000 })
      await atlet.locator('#athlete-auth-email').fill(MAIL)
      await atlet.locator('#athlete-auth-password').fill(KODE)
      await atlet.getByRole('button', { name: /Opret konto/ }).click()
      await atlet.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: 15000 })
    })
    for (let i = 0; i < 8; i++) {
      const v = atlet.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i })
      if (!(await v.count())) break
      await v.first().click(); await atlet.waitForTimeout(500)
    }
    const spring = atlet.getByRole('button', { name: /Spring guiden over/ })
    if (await spring.count()) await spring.first().click().catch(() => {})
    await trin(atlet, 'uge1-kost-log', 1, async () => {
      await atlet.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 15000 })
      const kost = atlet.getByRole('region', { name: 'Kost i dag' })
      await kost.waitFor({ timeout: 20000 })
      await kost.getByRole('button', { name: 'Frokost: spist som planlagt' }).click({ timeout: 15000 })
      await atlet.waitForTimeout(800)
      if (!mock.table('meal_logs').filter(r => r.athlete_id === klient.id).length) throw new Error('intet måltid i meal_logs')
      for (let w = 0; w < 30 && mock.table('kostplan_v1_seen').length < 7; w++) await atlet.waitForTimeout(200)
      if (mock.table('kostplan_v1_seen').length !== 7) throw new Error(`uge 1: forventede 7 set-rækker, fandt ${mock.table('kostplan_v1_seen').length}`)
    })

    // 3. Dag 8: uge 1 og loggen flyttes 7 dage tilbage, uge 2 lægges fra i dag (7 nye planrækker, version 1, godkendt).
    const flyt = d => plus(d, -7)
    for (const p of mock.table('kostplan_v1_plans')) p.valid_from = flyt(p.valid_from)
    for (const v of mock.table('kostplan_v1_versions')) v.effective_from = flyt(v.effective_from)
    for (const m of mock.table('meal_logs')) if (m.date) m.date = flyt(m.date)
    for (const a of mock.table('kostplan_v1_approvals')) a.approved_at = new Date(Date.parse(a.approved_at) - 7 * 86400000).toISOString()
    // Dag 7 (i går): uge 1's andet måltid logges også, så coachens plan mod log har en dag fra uge 1 at tælle.
    const orig = mock.table('meal_logs').find(r => r.athlete_id === klient.id)
    console.log('LOGRAEKKE:', JSON.stringify(orig))
    mock.table('meal_logs').push({ ...structuredClone(orig), id: uuid(800), date: plus(today, -1) })
    const log1 = mock.table('meal_logs').filter(r => r.athlete_id === klient.id).map(r => r.id)
    laegUge(2, today, new Date().toISOString())
    await atlet.reload()
    await trin(atlet, 'dag8-atlet-ser-uge2', 1, async () => {
      await atlet.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
      const kost = atlet.getByRole('region', { name: 'Kost i dag' })
      await kost.waitFor({ timeout: 20000 })
      await atlet.waitForTimeout(1500)
      console.log('DAG8-KOST:', (await tekst(atlet)).replace(/\s+/g, ' ').slice(0, 900))
      await atlet.screenshot({ path: join(OUT_DIR, '2660-atlet-dag8-kost.png') })
      const vis = atlet.getByRole('button', { name: 'Uge og indkøb', exact: true }).first()
      if (await vis.count()) await vis.click()
      await atlet.waitForTimeout(800)
      const d = (await tekst(atlet)).replace(/\s+/g, ' ')
      console.log('DAG8-DETALJER:', d.slice(0, 1600))
      if (!/uge2/i.test(d)) throw new Error('uge 2 måltider (uge2-frokostret) vises ikke på dag 8')
      if (/Syntetisk (frokostret|aftensret)/.test(d)) stop(1, 'gammel-og-ny-plan', 'atleten ser uge 1 og uge 2 måltider samtidig')
      await ingenScroll(atlet, 'dag8-kost')
      const ind = atlet.getByText('Indkøb fra kostplanen').first()
      if (!(await ind.count())) stop(2, 'indkoeb', 'Indkøb fra kostplanen vises ikke på dag 8')
      else {
        const full = (await tekst(atlet)).replace(/\s+/g, ' ')
        const liste = full.slice(full.indexOf('Indkøb fra kostplanen'))
        console.log('INDKOEB:', liste.slice(0, 900))
        if (/Syntetisk (frokostret|aftensret)/.test(liste)) stop(1, 'indkoeb-gammel-plan', 'indkøb viser uge 1 varer på dag 8')
        if (!/uge2-(frokostret|aftensret)/.test(liste)) stop(2, 'indkoeb-uge2', 'indkøbslisten viser ikke uge 2 varer før dagsvalg')
      }
      if (await ind.count()) { await ind.scrollIntoViewIfNeeded().catch(() => {}); await atlet.screenshot({ path: join(OUT_DIR, '2660-atlet-dag8-indkoeb.png') }) }
    })
    await trin(atlet, 'dag8-set-skrives', 1, async () => {
      for (let w = 0; w < 30 && mock.table('kostplan_v1_seen').length < 14; w++) await atlet.waitForTimeout(200)
      const nyeVersioner = new Set(mock.table('kostplan_v1_versions').filter(v => v.rationale.includes('uge 2')).map(v => v.id))
      const nye = mock.table('kostplan_v1_seen').filter(s => nyeVersioner.has(s.version_id)).length
      if (nye !== 7) throw new Error(`forventede 7 set-rækker på uge 2-versionerne, fandt ${nye} (i alt ${mock.table('kostplan_v1_seen').length})`)
    })
    await trin(atlet, 'dag8-uge1-log-staar', 1, async () => {
      const m = mock.table('meal_logs').filter(r => r.athlete_id === klient.id)
      if (!log1.every(id => m.some(r => r.id === id))) throw new Error('uge 1-loggen er væk efter uge 2')
    })

    await trin(atlet, 'dag8-log-alt-som-planlagt', 1, async () => {
      const alt = atlet.getByRole('button', { name: /Alt som planlagt/ }).first()
      await alt.click({ timeout: 10000 })
      await atlet.waitForTimeout(1200)
      const idag = mock.table('meal_logs').filter(r => r.athlete_id === klient.id && r.date === today)
      console.log('IDAG-LOG:', idag.length)
      if (!idag.length) throw new Error('intet måltid i dag efter "Alt som planlagt"')
    })

    // 4. Coachen ser uge 2 på Kost & mål.
    await login(coach, COACH_USER)
    await trin(coach, 'coach-kost-uge2', 1, async () => {
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 20000 })
      await coach.waitForTimeout(1200)
      await coach.getByRole('button', { name: 'Kost & mål', exact: true }).click()
      await coach.waitForTimeout(2500)
      const k = (await tekst(coach)).replace(/\s+/g, ' ')
      console.log('COACH-KOST:', k.slice(0, 2400))
      await coach.screenshot({ path: join(OUT_DIR, '2660-coach-kost-uge2.png') })
      const mod = (k.match(/Seneste 7 dage mod kostplanen[^.]*\./) || [''])[0]
      console.log('PLAN-MOD-LOG:', mod)
      if (!/mod kostplanen: energi \d af 7 dage/.test(mod)) stop(1, 'coach-plan-mod-log', `plan mod log tæller ikke 7 plandage (uge 1 dag 2 til 7 og uge 2 dag 1): ${mod}`)
      else if (!/energi 1 af 7 dage/.test(mod)) stop(1, 'coach-plan-mod-log', `i dagens log (uge 2, 1.200 kcal) skulle ramme energi 1 af 7: ${mod}`)
      // 3943: ordre 3934 gav ét ord for læst; kostugen viser nu "læst af atleten" og "ikke læst endnu".
      if (!/Læst af atleten/.test(k)) stop(1, 'coach-set', '"Læst af atleten" står ikke på Kost & mål for uge 2')
      if (/ikke læst|Ikke set af atleten|Delvist set|Delvist læst/i.test(k)) stop(1, 'coach-set', 'uge 2 står ikke som helt set')
      await ingenScroll(coach, 'coach-kost')
    })
    if (fejl.length) stop(1, 'browserfejl', fejl.join(' | ').slice(0, 300))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  console.log('\nSTOPS:', JSON.stringify(stops, null, 1))
  if (stops.some(s => s.niv === 1)) process.exitCode = 1
}
main().catch(e => { console.error(e); process.exit(1) })
