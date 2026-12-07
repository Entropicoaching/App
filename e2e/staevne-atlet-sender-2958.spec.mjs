// ORDRE 2958: på stævnedagen åbner atleten stævnedagen fra Hjem, taster forsøg og sender dem; coachen ser rækken under Stævne.
// Mock (ingen RLS; RLS er bevist med PGlite i src/entropi2/staevne/atlet/athleteMeetSend.rls.test.mjs), 390x844, syntetisk data.
// Egen kørsel: E2E_VITE_PORT=5958 E2E_MOCK_PORT=8958 VITE_SUPABASE_URL=http://127.0.0.1:8958 node e2e/staevne-atlet-sender-2958.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const OUT = process.env.E2E_2958_OUT || OUT_DIR
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const init = () => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } }

async function login(page, user) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const noScroll = async (page, where) => {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(extra <= 0, `${where}: ingen vandret scroll, fandt ${extra}px`)
}

async function main() {
  const seed = buildSeed()
  seed.tables.athletes[0].competition_date = today
  seed.tables.meet_plans = [{ id: '29580000-0000-4000-8000-0000000000a1', athlete_id: ATHLETE_ID, meet_type: 'sbd',
    squat1: 140, squat2: 150, squat3: 157.5, bench1: 85, bench2: 90, bench3: 95, dead1: 170, dead2: 180, dead3: 190, notes: null }]
  seed.tables.meet_results = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    // 1. Atleten på telefonen.
    const actx = await browser.newContext({ viewport: MOBILE }); await actx.addInitScript(init)
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(15000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    await login(atlet, ATHLETE_USER)
    const aabn = atlet.getByRole('button', { name: 'Åbn stævnedagen · tast dine forsøg' })
    await aabn.waitFor({ state: 'visible', timeout: 30000 })
    await atlet.waitForTimeout(800)
    await atlet.screenshot({ path: join(OUT, 'staevne-2958-1-hjem-390.png') })
    await aabn.click()
    const dag = atlet.locator('section[aria-label="Atletens stævnedag"]')
    await dag.getByText('Squat · forsøg 1 · 140 kg').waitFor()
    const afgoer = async (lift, valg) => {
      // 2982: alle tre løft står på samme side, ingen løftvælger.
      const base = ['squat', 'bench', 'deadlift'].indexOf(lift) * 3
      for (const [i, v] of valg.entries()) await dag.locator('fieldset').nth(base + i).getByLabel(v, { exact: true }).check()
    }
    await afgoer('squat', ['Godkendt', 'Godkendt', 'Ikke godkendt'])
    await afgoer('bench', ['Godkendt', 'Ikke godkendt', 'Godkendt'])
    await afgoer('deadlift', ['Godkendt', 'Godkendt', 'Godkendt'])
    await dag.getByText('Total: 435 kg').waitFor()
    await dag.getByRole('button', { name: 'Send til coach' }).click()
    await dag.getByText(/Sendt til din coach/).waitFor()
    await noScroll(atlet, 'atlet')
    await dag.getByRole('button', { name: 'Send til coach' }).scrollIntoViewIfNeeded()
    await atlet.screenshot({ path: join(OUT, 'staevne-2958-2-sendt-390.png') })
    const rows = mock.table('meet_results')
    assert.equal(rows.length, 1, 'én række i meet_results')
    assert.deepEqual({ athlete_id: rows[0].athlete_id, meet_date: rows[0].meet_date, squat: rows[0].squat, bench: rows[0].bench,
      deadlift: rows[0].deadlift, total: rows[0].total, entered_by: rows[0].entered_by, meet_type: rows[0].meet_type },
    { athlete_id: ATHLETE_ID, meet_date: today, squat: 150, bench: 95, deadlift: 190, total: 435, entered_by: 'athlete', meet_type: 'sbd' })
    // Rettelse: sendes igen og opdaterer samme række.
    await afgoer('deadlift', ['Godkendt', 'Godkendt', 'Ikke godkendt'])
    await dag.getByRole('button', { name: 'Send til coach' }).click()
    await dag.getByText(/Sendt til din coach/).waitFor()
    assert.equal(mock.table('meet_results').length, 1, 'stadig én række efter rettelse')
    assert.equal(mock.table('meet_results')[0].total, 425)
    await actx.close()

    // 2. Coachen ser forsøgene under Stævne.
    const cctx = await browser.newContext({ viewport: MOBILE }); await cctx.addInitScript(init)
    const coach = await cctx.newPage(); coach.setDefaultTimeout(15000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    await login(coach, COACH_USER)
    const row = coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first()
    await row.waitFor({ state: 'visible', timeout: 30000 }); await row.click(); await coach.waitForTimeout(1500)
    const knap = coach.getByRole('button', { name: /Stævne$/ }).first()
    if (!(await knap.isVisible().catch(() => false))) {
      await coach.locator('button[aria-expanded]', { hasText: '▾' }).first().click().catch(() => {}); await coach.waitForTimeout(300)
    }
    await coach.getByRole('button', { name: /Stævne$/ }).first().click(); await coach.waitForTimeout(1500)
    const raekke = coach.locator('tr').filter({ hasText: '425' }).first()
    await raekke.waitFor()
    const tekst = (await raekke.innerText()).replace(/\s+/g, ' ')
    assert.match(tekst, /150 95 180 425/, `coachens række: ${tekst}`)
    await raekke.scrollIntoViewIfNeeded()
    await coach.screenshot({ path: join(OUT, 'staevne-2958-3-coach-390.png') })
    await cctx.close()
    assert.deepEqual(fejl, [], `ingen sidefejl: ${JSON.stringify(fejl)}`)
    console.log(`staevne-atlet-sender-2958: OK (atlet sendte, rettede, coach ser: ${tekst})`)
  } catch (e) { console.error('FEJL:', e); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main()
