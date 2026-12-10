// ORDRE 3567: atleten sender tre forsøg pr. løft, coachen ser resultat og total; atleten sender igen med rettelse, coachen ser den nye række, ingen dublet.
// Kører lys og mørk, 390x844, mock (ingen RLS; RLS er bevist med PGlite), syntetisk data, højst 3 skærmbilleder.
// Egen kørsel: E2E_VITE_PORT=5567 E2E_MOCK_PORT=8567 VITE_SUPABASE_URL=http://127.0.0.1:8567 node e2e/staevne-send-coach-ser-3567.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const OUT = process.env.E2E_3567_OUT || OUT_DIR
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const init = () => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } }

async function login(page, user) {
  await page.goto(APP_URL, { timeout: 120000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const noScroll = async (page, where) => {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(extra <= 0, `${where}: ingen vandret scroll, fandt ${extra}px`)
}

async function koer(browser, mock, scheme, fejl, skaerm) {
  mock.table('meet_results').splice(0)
  // 1. Atleten sender tre forsøg pr. løft.
  const actx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme }); await actx.addInitScript(init)
  const atlet = await actx.newPage(); atlet.setDefaultTimeout(60000); atlet.on('pageerror', e => fejl.push(`atlet ${scheme}: ${e.message}`))
  await login(atlet, ATHLETE_USER)
  const aabn = atlet.getByRole('button', { name: 'Åbn stævnedagen · tast dine forsøg' })
  await aabn.waitFor({ state: 'visible', timeout: 30000 })
  await aabn.click()
  const dag = atlet.locator('section[aria-label="Atletens stævnedag"]')
  await dag.getByText('Squat · forsøg 1 · 140 kg').waitFor()
  assert.equal(await dag.locator('fieldset').count(), 9, `${scheme}: tre forsøg pr. løft`)
  const afgoer = async (lift, valg) => {
    const base = ['squat', 'bench', 'deadlift'].indexOf(lift) * 3
    for (const [i, v] of valg.entries()) await dag.locator('fieldset').nth(base + i).getByLabel(v, { exact: true }).check()
  }
  await afgoer('squat', ['Godkendt', 'Godkendt', 'Ikke godkendt'])
  await afgoer('bench', ['Godkendt', 'Ikke godkendt', 'Godkendt'])
  await afgoer('deadlift', ['Godkendt', 'Godkendt', 'Godkendt'])
  await dag.getByText('Total: 435 kg').waitFor()
  await dag.getByRole('button', { name: 'Send til coach' }).click()
  await dag.getByText(/Sendt til din coach/).waitFor()
  await noScroll(atlet, `atlet ${scheme}`)
  if (skaerm.atlet.includes(scheme)) {
    await dag.getByRole('button', { name: 'Send til coach' }).scrollIntoViewIfNeeded()
    await atlet.screenshot({ path: join(OUT, `staevne-3567-atlet-${scheme}-390.png`) })
  }
  let rows = mock.table('meet_results')
  assert.equal(rows.length, 1, `${scheme}: én række efter første afsendelse`)
  assert.deepEqual({ athlete_id: rows[0].athlete_id, meet_date: rows[0].meet_date, squat: rows[0].squat, bench: rows[0].bench,
    deadlift: rows[0].deadlift, total: rows[0].total, entered_by: rows[0].entered_by },
  { athlete_id: ATHLETE_ID, meet_date: today, squat: 150, bench: 95, deadlift: 190, total: 435, entered_by: 'athlete' })

  // 2. Coachen ser resultat og total.
  const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme }); await cctx.addInitScript(init)
  const coach = await cctx.newPage(); coach.setDefaultTimeout(60000); coach.on('pageerror', e => fejl.push(`coach ${scheme}: ${e.message}`))
  await login(coach, COACH_USER)
  const aabnAtlet = async () => {
    const knap = coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first()
    await knap.waitFor({ state: 'visible', timeout: 30000 }); await knap.click(); await coach.waitForTimeout(1500)
  }
  const staevneKnap = async () => {
    const knap = coach.getByRole('button', { name: /Stævne$/ }).first()
    if (!(await knap.isVisible().catch(() => false))) {
      await coach.locator('button[aria-expanded]', { hasText: '▾' }).first().click().catch(() => {}); await coach.waitForTimeout(300)
    }
    await coach.getByRole('button', { name: /Stævne$/ }).first().click(); await coach.waitForTimeout(1500)
  }
  await aabnAtlet(); await staevneKnap()
  const foerste = coach.locator('tr').filter({ hasText: '435' })
  await foerste.first().waitFor()
  const t1 = (await foerste.first().innerText()).replace(/\s+/g, ' ')
  assert.match(t1, /150 95 190 435/, `${scheme}: coachens række: ${t1}`)
  assert.equal(await foerste.count(), 1, `${scheme}: coachen ser én række med 435`)

  // 3. Atleten sender igen med rettelse (dødløft forsøg 3 ikke godkendt: 180, total 425).
  await afgoer('deadlift', ['Godkendt', 'Godkendt', 'Ikke godkendt'])
  await dag.getByText('Total: 425 kg').waitFor()
  await dag.getByRole('button', { name: 'Send til coach' }).click()
  await dag.getByText(/Sendt til din coach/).waitFor()
  rows = mock.table('meet_results')
  assert.equal(rows.length, 1, `${scheme}: stadig én række efter rettelse (ingen dublet)`)
  assert.equal(rows[0].total, 425); assert.equal(rows[0].deadlift, 180); assert.equal(rows[0].entered_by, 'athlete')
  await actx.close()

  // 4. Coachen genindlæser og ser den nye række, ingen dublet.
  await coach.reload()
  await aabnAtlet(); await staevneKnap()
  const ny = coach.locator('tr').filter({ hasText: '425' })
  await ny.first().waitFor()
  const t2 = (await ny.first().innerText()).replace(/\s+/g, ' ')
  assert.match(t2, /150 95 180 425/, `${scheme}: coachens nye række: ${t2}`)
  assert.equal(await ny.count(), 1, `${scheme}: én række med 425`)
  assert.equal(await coach.locator('tr').filter({ hasText: '435' }).count(), 0, `${scheme}: den gamle række 435 er væk`)
  await noScroll(coach, `coach ${scheme}`)
  if (skaerm.coach.includes(scheme)) {
    await ny.first().scrollIntoViewIfNeeded()
    await coach.screenshot({ path: join(OUT, `staevne-3567-coach-${scheme}-390.png`) })
  }
  await cctx.close()
  return t2
}

async function main() {
  const seed = buildSeed()
  seed.tables.athletes[0].competition_date = today
  seed.tables.meet_plans = [{ id: '35670000-0000-4000-8000-0000000000a1', athlete_id: ATHLETE_ID, meet_type: 'sbd',
    squat1: 140, squat2: 150, squat3: 157.5, bench1: 85, bench2: 90, bench3: 95, dead1: 170, dead2: 180, dead3: 190, notes: null }]
  seed.tables.meet_results = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    // Tre skærmbilleder: atlet lys, atlet mørk, coach mørk.
    const skaerm = { atlet: ['light', 'dark'], coach: ['dark'] }
    const lys = await koer(browser, mock, 'light', fejl, skaerm)
    const moerk = await koer(browser, mock, 'dark', fejl, skaerm)
    assert.deepEqual(fejl, [], `ingen sidefejl: ${JSON.stringify(fejl)}`)
    console.log(`staevne-send-coach-ser-3567: OK (lys: ${lys}; moerk: ${moerk})`)
  } catch (e) { console.error('FEJL:', e); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main()
