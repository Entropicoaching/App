// ORDRE 3306: én uge i Enkel visning set som ny, forvirret atlet (Hjem, Program, Pas lavet, genindlæs, Kost, Hjem). 390 px, lys og mørk. Mock.
// Egen kørsel: E2E_VITE_PORT=5306 E2E_MOCK_PORT=8306 VITE_SUPABASE_URL=http://127.0.0.1:8306 node e2e/enkel-gennemgang-3306.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, WEEK_ID, SESSION_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const UD = process.env.UD || 'plan3306'
mkdirSync(UD, { recursive: true })
const PAS2 = '33060000-0000-4000-8000-000000000002'
const PAS3 = '33060000-0000-4000-8000-000000000003'
const TEKNISK = /\b(undefined|null|NaN|uuid|e1rm|exercise_id|session_id|set_number|rpe_actual|\[object|Error|TypeError|Failed|Loading|Submit|Cancel|Retry)\b/i

function seed() {
  const s = kostSeed(); const t = s.tables
  const squat = t.exercises[0]; squat.sets = 3; squat.reps = '5'; squat.intensity = 'RPE 7-8'; squat.recommended_weight = 100
  t.sessions[0].title = 'Dag 1 · Squat'; t.sessions[0].weekday = 0
  t.sessions.push({ id: PAS2, week_id: WEEK_ID, title: 'Dag 2 · Træk', session_order: 2, weekday: 2, athlete_rating: null, athlete_comment: null })
  t.exercises.push({ id: '33061111-0000-4000-8000-000000000002', session_id: PAS2, name: 'Rumænsk dødløft', sets: 2, reps: 'AMRAP', intensity: '', note: null, exercise_order: 1, recommended_weight: 80 })
  t.sessions.push({ id: PAS3, week_id: WEEK_ID, title: 'Dag 3 · Bænk', session_order: 3, weekday: 6, athlete_rating: null, athlete_comment: null })
  t.exercises.push({ id: '33061111-0000-4000-8000-000000000003', session_id: PAS3, name: 'Bænkpres', sets: 3, reps: '8', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
  return s
}

async function skaerm(page, navn, skema, skaermbillede) {
  await page.waitForTimeout(3000)
  const tekst = ((await page.locator('body').innerText()) || '').trim()
  const info = await page.evaluate(() => ({
    enkel: document.querySelectorAll('[data-enkel-visning]').length,
    pas: document.querySelectorAll('[data-enkel-pas]').length,
    lavet: [...document.querySelectorAll('[data-enkel-pas]')].filter(e => e.querySelector('[data-enkel-lavet]')).map(e => e.getAttribute('data-enkel-pas')),
    primaere: [...document.querySelectorAll('button')].filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight && r.bottom > 0 }).map(b => (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40)).filter(Boolean),
    bredde: document.documentElement.scrollWidth, vindue: innerWidth,
  }))
  const linjer = tekst.split('\n').map(l => l.trim()).filter(Boolean)
  const dubl = [...new Set(linjer.filter((l, i) => l.length > 12 && linjer.indexOf(l) !== i))]
  const teknisk = linjer.filter(l => TEKNISK.test(l))
  if (skaermbillede) await page.screenshot({ path: join(UD, `${navn}-${skema}.png`) })
  console.log(`SKAERM ${skema} ${navn}: ${JSON.stringify({ ...info, dubl, teknisk })}\n${tekst.slice(0, 900)}\n---`)
  return { navn, skema, tekst, ...info, dubl, teknisk }
}

async function koer(skema, vite, browser) {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema === 'moerk' ? 'dark' : 'light' })
  const ud = []
  try {
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(12000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    const lys = skema === 'lys'
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-enkel-visning]').first().waitFor({ state: 'visible', timeout: 25000 })
    ud.push(await skaerm(page, '1-hjem', skema, lys))
    await page.getByRole('button', { name: /^Program/ }).first().click()
    await page.locator('[data-enkel-pas]').first().waitFor({ state: 'visible', timeout: 20000 })
    ud.push(await skaerm(page, '2-program', skema, lys))
    await page.locator(`[data-enkel-pas="${SESSION_ID}"] [data-enkel-pas-lavet]`).click()
    const ja = page.locator(`[data-enkel-pas="${SESSION_ID}"] [data-enkel-bekraeft-ja]`)
    if (await ja.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await ja.click()
    await page.waitForTimeout(10500)
    await page.locator(`[data-enkel-pas="${SESSION_ID}"] [data-enkel-lavet]`).waitFor({ state: 'visible', timeout: 15000 })
    ud.push(await skaerm(page, '3-efter-pas-lavet', skema, false))
    await page.reload({ timeout: 90000 })
    await page.locator('[data-enkel-visning]').first().waitFor({ state: 'visible', timeout: 25000 })
    ud.push(await skaerm(page, '4-efter-genindlaes-hjem', skema, false))
    await page.getByRole('button', { name: /^Program/ }).first().click()
    await page.locator('[data-enkel-pas]').first().waitFor({ state: 'visible', timeout: 20000 })
    ud.push(await skaerm(page, '5-efter-genindlaes-program', skema, false))
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click()
    await page.waitForTimeout(2500)
    ud.push(await skaerm(page, '6-kost', skema, lys))
    await page.getByRole('button', { name: /^Hjem/ }).first().click()
    await page.waitForTimeout(2500)
    ud.push(await skaerm(page, '7-hjem-igen', skema, false))
    ud.fejl = fejl
  } finally { await ctx.close(); await mock.close?.() }
  return ud
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const alt = {}
  try { for (const skema of ['lys', 'moerk']) alt[skema] = await koer(skema, vite, browser) } finally { await browser.close(); await vite.stop() }
  writeFileSync(join(UD, 'maal.json'), JSON.stringify(alt, (k, v) => k === 'tekst' ? v.slice(0, 1500) : v, 1))
  for (const skema of Object.keys(alt)) {
    const s = alt[skema]
    assert.deepEqual(s.fejl, [], 'sidefejl')
    for (const x of s) assert.ok(x.bredde <= x.vindue, `${skema} ${x.navn}: vandret scroll`)
    // Hjem og Program skal være enige om hvad der er lavet efter genindlæsning
    const l4 = s[3].lavet.join(), l5 = s[4].lavet.join()
    assert.ok(l5.includes(SESSION_ID), `${skema}: Program mister Pas lavet efter genindlæs`)
    assert.ok(!s[3].enkel || s[3].pas === 0 || l4 === l5, `${skema}: Hjem og Program uenige (${l4} mod ${l5})`)
    for (const x of s) assert.deepEqual(x.teknisk, [], `${skema} ${x.navn}: teknisk tekst`)
  }
  console.log('enkel-gennemgang-3306: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
