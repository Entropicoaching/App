// ORDRE 2990 (Marc 6. dec.): "weekly check in skal også automatisk komme op når man har udfyldt det sidste af ugens træning".
// Hele vejen i ét forløb ved 390 px: pas 1 og 2 logges, pas 3 springes over, check-in åbner selv forudfyldt, atleten lukker,
// ser "Ugens check-in mangler", åbner igen, sender, ser "Sendt til coach", og coachen ser "Check-in uge NN" i Indbakke.
// Tryk fra sidste sæt til Send tælles og skrives. Mock (ingen RLS), Chromium, kun syntetiske data.
// Kørsel: E2E_VITE_PORT=5990 E2E_MOCK_PORT=8990 VITE_SUPABASE_URL=http://127.0.0.1:8990 node e2e/atletuge-checkin-e2e-2990.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, COACH_USER, ATHLETE_ID, WEEK_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const FAST = new Date('2026-12-06T09:00:00Z')
const rows = mock => mock.table('weekly_checkin_v1').filter(r => r.athlete_id === ATHLETE_ID)

function seed() {
  const s = buildSeed({ now: FAST })
  const weekday = s.tables.sessions[0].weekday
  s.tables.sessions = [1, 2, 3].map(n => ({ id: `55555555-2990-4990-8990-55555555550${n}`, week_id: WEEK_ID, title: `Dag ${n}`,
    session_order: n, weekday, athlete_rating: null, athlete_comment: null }))
  s.tables.exercises = [1, 2, 3].map(n => ({ id: `66666666-2990-4990-8990-66666666660${n}`, session_id: `55555555-2990-4990-8990-55555555550${n}`,
    name: `Øvelse ${n}`, sets: 1, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 80 }))
  s.tables.readiness_logs = [{ id: 'bbbbbbbb-2990-4990-8990-bbbbbbbbbbbb', athlete_id: ATHLETE_ID, logged_date: '2026-12-06',
    sleep_hours: 8, energy: 4, motivation: 4, stress: 2, soreness_level: 2, sore_zones: null, readiness_score: 78 }]
  s.tables.weekly_checkin_v1 = []
  return s
}

async function until(fn, timeout = 10000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
}

async function login(page, user, vent) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await vent.waitFor({ state: 'visible', timeout: 30000 })
}

async function main() {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(10000)
    page.on('pageerror', e => fejl.push(e.message))
    await page.clock.setFixedTime(FAST)
    await login(page, ATHLETE_USER, page.locator('[data-u9-pas]'))
    assert.equal(await page.locator('[data-checkin-aabner-selv]').count(), 0, 'formen åbner ikke, før ugens sidste pas er adresseret')

    // Pas 1 og 2: ét sæt hver, logget.
    for (const n of [1, 2]) {
      await page.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().click()
      await page.getByText('Sæt 1 af 1', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
      await page.getByRole('button', { name: /^Som (planlagt|sidste sæt)$/ }).first().click(); await page.waitForTimeout(700)
      await until(() => mock.table('exercise_logs').filter(r => r.athlete_id === ATHLETE_ID && !r.skipped).length === n)
      const luk = page.getByRole('button', { name: 'Luk pas', exact: true })
      if (await luk.count()) await luk.first().click().catch(() => {})
      await page.locator('[data-u9-pas]').waitFor({ state: 'visible', timeout: 15000 })
      assert.equal(await page.locator('[data-checkin-aabner-selv]').count(), 0, `intet check-in efter pas ${n} af 3`)
      console.log(`OK pas ${n} logget`)
    }

    // Pas 3: springes over; tryktælling starter her og slutter ved Send.
    await page.evaluate(() => { window.__tryk = 0; document.addEventListener('click', e => { if (e.isTrusted) window.__tryk++ }, true) })
    await page.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().click()
    await page.getByText('Sæt 1 af 1', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
    await page.getByRole('button', { name: 'Spring sættet over' }).first().click()
    const bekraeft = page.getByRole('button', { name: /Spring over|Ja|Bekræft/ })
    await until(async () => mock.table('exercise_logs').some(r => r.skipped) || (await bekraeft.count()) > 0)
    if (!mock.table('exercise_logs').some(r => r.skipped)) await bekraeft.last().click()
    await until(() => mock.table('exercise_logs').some(r => r.skipped))
    const luk3 = page.getByRole('button', { name: 'Luk pas', exact: true })
    if (await luk3.count()) await luk3.first().click().catch(() => {})
    const kort = page.locator('[data-checkin-aabner-selv]')
    await kort.waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await kort.getByLabel('Søvn (timer pr. nat)').inputValue(), '8', 'søvn forudfyldt')
    assert.equal(await kort.getByLabel('Energi').inputValue(), '4', 'energi forudfyldt')
    assert.match(await kort.innerText(), /Pas: 2 af 3 klaret, 1 sprunget over/)
    await kort.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(OUT_DIR, '2990-01-aaben.png') })
    console.log('OK check-in åbnede selv, forudfyldt')

    // Luk, linjen står, åbn igen, send.
    await kort.getByRole('button', { name: 'Luk', exact: true }).click()
    const linje = page.locator('[data-checkin-mangler]')
    await linje.waitFor({ state: 'visible' })
    assert.equal((await linje.innerText()).trim(), 'Ugens check-in mangler')
    await linje.click()
    await kort.waitFor({ state: 'visible' })
    await kort.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await until(() => rows(mock).length === 1)
    await page.locator('[data-checkin-kvittering]').getByText('Sendt til coach', { exact: true }).waitFor({ state: 'visible' })
    const tryk = await page.evaluate(() => window.__tryk)
    await page.screenshot({ path: join(OUT_DIR, '2990-02-sendt.png') })
    console.log(`TRYK fra sidste sæt til Send: ${tryk}`)
    console.log('OK sendt, kvittering vist')
    await ctx.close()

    // Coachen ser det i Indbakke.
    const cctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
    const cp = await cctx.newPage(); cp.setDefaultTimeout(10000)
    cp.on('pageerror', e => fejl.push(e.message))
    await cp.clock.setFixedTime(FAST)
    await login(cp, COACH_USER, cp.getByRole('button', { name: /Åbn programmet for Testatlet/ }))
    const knap = cp.getByRole('button', { name: /COACH BRIEFING/i })
    if (await knap.count()) await knap.last().click(); else await cp.getByText(/COACH BRIEFING/i).first().click()
    await cp.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
    const cl = cp.locator(`[data-coach-checkin="${ATHLETE_ID}"]`)
    await cl.waitFor({ state: 'visible', timeout: 15000 }).catch(async e => { await cp.screenshot({ path: join(OUT_DIR, '2990-fejl.png') }); console.log(JSON.stringify((await cp.locator('[data-entropi2-coach]').innerText()).slice(0, 600)), JSON.stringify(mock.table('weekly_checkin_v1'))); throw e })
    assert.match(await cl.innerText(), /^Check-in uge \d+$/)
    await cp.screenshot({ path: join(OUT_DIR, '2990-03-coach.png') })
    console.log(`OK coach ser: ${(await cl.innerText()).trim()}`)
    assert.deepEqual(fejl, [])
    console.log('atletuge-checkin-e2e-2990: PASS')
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main()
