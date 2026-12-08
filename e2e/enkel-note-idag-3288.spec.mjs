// ORDRE 3288: Enkel visning viser coachens noter, markerer dagens pas "I dag", og "Pas lavet" på et kommende pas
// kræver ét ekstra bekræftelsestryk. Tidligere og dagens pas er uændrede med "Fortryd".
// Mock, syntetisk atlet 390 px, Enkel visning til, ur fastsat til onsdag 2. dec. 2026.
// Egen kørsel: E2E_VITE_PORT=5288 E2E_MOCK_PORT=8288 VITE_SUPABASE_URL=http://127.0.0.1:8288 node e2e/enkel-note-idag-3288.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, SESSION_ID, WEEK_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const S_MAN = '32880000-0000-4000-8000-0000000000a1', S_FRE = '32880000-0000-4000-8000-0000000000a2'
const E_MAN = '32880000-0000-4000-8000-0000000000b1', E_FRE = '32880000-0000-4000-8000-0000000000b2'
const NOTE = 'pause 3 min, stop ved RPE 8'
const logs = mock => mock.table('exercise_logs').filter(r => r.athlete_id === ATHLETE_ID)

async function until(fn, timeout = 20000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
}

function seed() {
  const s = buildSeed({ now: FAST })
  Object.assign(s.tables.weeks.find(w => w.id === WEEK_ID), { coach_note: 'Syntetisk ugenote: hold teknikken ren' })
  Object.assign(s.tables.exercises.find(e => e.session_id === SESSION_ID), { note: NOTE })
  s.tables.sessions.push(
    { id: S_MAN, week_id: WEEK_ID, title: 'Mandag pas', session_order: 0, weekday: 0, athlete_rating: null, athlete_comment: null },
    { id: S_FRE, week_id: WEEK_ID, title: 'Fredag pas', session_order: 2, weekday: 4, athlete_rating: null, athlete_comment: null })
  s.tables.exercises.push(
    { id: E_MAN, session_id: S_MAN, name: 'Mandagsløft', sets: 2, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 50 },
    { id: E_FRE, session_id: S_FRE, name: 'Fredagsløft', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 70 })
  return s
}

async function main() {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  try {
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(10000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const liste = page.locator('[data-enkel-visning]')
    await liste.waitFor({ state: 'visible', timeout: 25000 })
    await liste.locator('[data-enkel-pas]').nth(2).waitFor({ state: 'visible' })

    // 1. Noter og "I dag".
    const tekst = await liste.innerText()
    assert.match(tekst, new RegExp(NOTE), 'øvelsens note vises')
    assert.match(tekst, /Syntetisk ugenote: hold teknikken ren/, 'ugens coachnote vises')
    assert.equal(await liste.locator('[data-enkel-idag]').count(), 1, 'ét pas er markeret I dag')
    assert.match(await liste.locator(`[data-enkel-pas="${SESSION_ID}"]`).innerText(), /I dag/i)
    await page.screenshot({ path: join(OUT_DIR, 'enkel-note-idag-3288-390-01-noter.png') })
    console.log('OK 390 noter og I dag')

    // 2. Fredagens pas kræver bekræftelse; Nej gemmer intet, Ja giver Fortryd som før.
    const fre = liste.locator(`[data-enkel-pas="${S_FRE}"]`)
    await fre.locator('[data-enkel-pas-lavet]').click()
    await fre.locator('[data-enkel-bekraeft]').waitFor({ state: 'visible' })
    assert.equal(await fre.locator('[data-enkel-fortryd]').count(), 0, 'intet gemmes ved første tryk')
    await page.screenshot({ path: join(OUT_DIR, 'enkel-note-idag-3288-390-02-bekraeft.png') })
    await fre.locator('[data-enkel-bekraeft-nej]').click()
    await fre.locator('[data-enkel-pas-lavet]').waitFor({ state: 'visible' })
    await fre.locator('[data-enkel-pas-lavet]').click()
    await fre.locator('[data-enkel-bekraeft-ja]').click()
    await fre.locator('[data-enkel-fortryd]').waitFor({ state: 'visible' })
    await fre.locator('[data-enkel-fortryd]').click()
    await page.waitForTimeout(11000)
    assert.equal(logs(mock).length, 0, 'fortrudt: intet gemt')
    console.log('OK 390 kommende pas kræver bekræftelse')

    // 3. Mandag (tidligere) og onsdag (i dag): ét tryk og Fortryd, som før.
    for (const id of [S_MAN, SESSION_ID]) {
      const pas = liste.locator(`[data-enkel-pas="${id}"]`)
      await pas.locator('[data-enkel-pas-lavet]').click()
      assert.equal(await pas.locator('[data-enkel-bekraeft]').count(), 0, 'ingen bekræftelse')
      await pas.locator('[data-enkel-fortryd]').waitFor({ state: 'visible' })
      await pas.locator('[data-enkel-fortryd]').click()
    }
    await page.waitForTimeout(11000)
    assert.equal(logs(mock).length, 0, 'fortrudt: intet gemt')
    await liste.locator(`[data-enkel-pas="${SESSION_ID}"] [data-enkel-pas-lavet]`).click()
    await until(() => logs(mock).length === 4)
    await liste.locator(`[data-enkel-pas="${SESSION_ID}"] [data-enkel-lavet]`).waitFor({ state: 'visible' })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, 'ingen vandret rulning')
    await page.screenshot({ path: join(OUT_DIR, 'enkel-note-idag-3288-390-03-efter.png') })
    assert.deepEqual(fejl, [])
    console.log('OK 390 tidligere og dagens pas uændrede')
    console.log('enkel-note-idag-3288: PASS')
  } finally {
    await ctx.close(); await browser.close(); await vite.stop(); await mock.close?.()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
