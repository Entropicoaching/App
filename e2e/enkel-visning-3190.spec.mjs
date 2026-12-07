// ORDRE 3190 (Marc 7. dec.): enkel visning. Atleten slår den til under Mig; Hjem og Program viser ugens pas som en ren
// liste, og "Pas lavet" gemmer planens sæt efter 10 s med Fortryd. Kun RPE uden kg giver ingen opfundne kg.
// Ugens check-in åbner selv efter sidste pas, "Ret" åbner det almindelige pas i Program, og coachen ser sættene som i dag.
// Mock, atlet 390 px og coach 1280 px, Chromium, kun syntetiske data. Mocken har ingen RLS.
// Egen kørsel: E2E_VITE_PORT=5190 E2E_MOCK_PORT=8190 VITE_SUPABASE_URL=http://127.0.0.1:8190 node e2e/enkel-visning-3190.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER, ATHLETE_ID, SESSION_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const RPE_OEV = '31900000-0000-4000-8000-000000000001'
const logs = mock => mock.table('exercise_logs').filter(r => r.athlete_id === ATHLETE_ID)

async function until(fn, timeout = 10000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
}

// Ordre 2849: Mig ligger i Mere i bundnavigationen.
async function aabnMig(page) {
  await page.locator('[data-entropi2-bundnav] summary').first().click()
  await page.locator('[data-entropi2-bundnav] button[data-konto-punkt]', { hasText: 'Mig' }).first().click()
}

function seed() {
  const s = buildSeed()
  // Ugens eneste pas: Squat 4 × 4-6 @ 80 kg, RPE 8 (fixtures) og en øvelse med kun RPE og ingen kg.
  s.tables.exercises.push({ id: RPE_OEV, session_id: SESSION_ID, name: 'Bulgarsk splitsquat', sets: 2, reps: '8',
    intensity: 'RPE 7', note: null, exercise_order: 2, recommended_weight: null })
  return s
}

async function atlet(browser, mock) {
  const fejl = []
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  try {
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(10000); page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-u9-pas]').waitFor({ state: 'visible', timeout: 20000 })
    assert.equal(await page.locator('[data-enkel-visning]').count(), 0, 'slået fra som standard')

    // 1. Til under Mig.
    await aabnMig(page)
    const valg = page.locator('[data-enkel-visning-til]')
    await valg.waitFor({ state: 'visible' })
    assert.equal(await valg.isChecked(), false)
    await valg.check()
    await page.getByRole('button', { name: 'Tilbage', exact: true }).first().click()
    const liste = page.locator('[data-enkel-visning]')
    await liste.waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await page.locator('[data-u9-pas]').count(), 0, 'Hjems kort er væk')
    const tekst = await liste.innerText()
    assert.match(tekst, /4 × 4-6 @ 80 kg · RPE 8/)
    assert.match(tekst, /2 × 8 @ RPE 7/)
    assert.equal(await liste.locator('input').count(), 0, 'ingen sætfelter')
    await page.screenshot({ path: join(OUT_DIR, 'enkel-visning-3190-390-01-foer.png') })
    console.log('OK 390 enkel visning til')

    // 2. Pas lavet og Fortryd: intet gemt.
    await liste.locator('[data-enkel-pas-lavet]').first().click()
    await liste.locator('[data-enkel-fortryd]').waitFor({ state: 'visible' })
    await page.screenshot({ path: join(OUT_DIR, 'enkel-visning-3190-390-02-fortryd.png') })
    await liste.locator('[data-enkel-fortryd]').click()
    await page.waitForTimeout(11000)
    assert.equal(logs(mock).length, 0, 'fortrudt: intet gemt')
    console.log('OK 390 fortryd')

    // 3. Pas lavet: efter 10 s står alle planens sæt hos coachen; check-in åbner selv efter ugens sidste pas.
    await liste.locator('[data-enkel-pas-lavet]').first().click()
    await page.waitForTimeout(3000)
    assert.equal(logs(mock).length, 0, 'intet gemt, mens Fortryd står')
    await until(() => logs(mock).length === 6, 20000)
    const squat = logs(mock).filter(r => r.exercise_id !== RPE_OEV)
    const rpe = logs(mock).filter(r => r.exercise_id === RPE_OEV)
    assert.deepEqual(squat.map(r => [r.set_number, Number(r.weight), r.reps_completed, Number(r.rpe_actual), r.skipped]).sort(),
      [[1, 80, 4, 8, false], [2, 80, 4, 8, false], [3, 80, 4, 8, false], [4, 80, 4, 8, false]])
    assert.deepEqual(rpe.map(r => [Number(r.weight), r.reps_completed, Number(r.rpe_actual)]), [[0, 8, 7], [0, 8, 7]], 'kun RPE: ingen opfundne kg')
    await page.locator('[data-enkel-lavet]').first().waitFor({ state: 'visible', timeout: 15000 })
    await page.locator('[data-checkin-aabner-selv]').waitFor({ state: 'visible', timeout: 30000 }).catch(async e => {
      if (process.env.DUMP) console.log('HJEM VED FEJL:', await page.locator('body').innerText())
      await page.screenshot({ path: join(OUT_DIR, 'enkel-visning-3190-390-fejl-checkin.png') })
      throw e
    })
    await page.locator('[data-enkel-lavet]').first().scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(OUT_DIR, 'enkel-visning-3190-390-03-efter.png') })
    console.log('OK 390 pas lavet og check-in åbner')

    // 4. Program viser også listen; Ret åbner det almindelige pas, og Tilbage går til listen.
    await page.getByRole('button', { name: /^Program/ }).first().click()
    const programListe = page.locator('[data-enkel-visning]')
    await programListe.waitFor({ state: 'visible', timeout: 15000 })
    await programListe.locator('[data-enkel-ret]').first().click()
    await page.locator('[data-enkel-tilbage]').waitFor({ state: 'visible' })
    assert.equal(await page.locator('[data-enkel-visning]').count(), 0)
    await page.locator('[data-enkel-tilbage]').click()
    await programListe.waitFor({ state: 'visible' })
    console.log('OK 390 Program og Ret')

    // 5. Fra igen: Hjem er som før.
    await aabnMig(page)
    await page.locator('[data-enkel-visning-til]').uncheck()
    await page.getByRole('button', { name: 'Tilbage', exact: true }).first().click()
    await page.getByRole('button', { name: /^Hjem/ }).first().click()
    await page.locator('[data-u9-pas]').waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await page.locator('[data-enkel-visning]').count(), 0)
    const bred = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    assert.equal(bred, false, 'ingen vandret rulning')
    assert.deepEqual(fejl, [])
    console.log('OK 390 slået fra igen')
  } finally {
    await ctx.close()
  }
}

async function coach(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  try {
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click()
    await page.getByText('Bulgarsk splitsquat').first().waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(1500)
    const tekst = await page.locator('body').innerText()
    if (process.env.DUMP) console.log(tekst)
    assert.match(tekst, /Bulgarsk splitsquat/)
    assert.match(tekst, /100 % logget/, 'coachen ser ugen som logget')
    assert.match(tekst, /✓ LOGGET/, 'coachen ser passet som logget')
    assert.match(tekst, /0kg × 8 reps @7/, 'kun RPE: coachen ser reps og RPE uden kg')
    await page.screenshot({ path: join(OUT_DIR, 'enkel-visning-3190-1280-coach.png') })
    console.log('OK 1280 coach ser sættene')
  } finally {
    await ctx.close()
  }
}

async function main() {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  try {
    await atlet(browser, mock)
    await coach(browser)
    console.log('enkel-visning-3190: PASS')
  } finally {
    await browser.close(); await vite.stop(); await mock.close?.()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
