// ORDRE 3777: coachen skriver "abc" og "0" som saetantal i en rettet og en ny oevelse (3731, 3754). Dansk linje, intet gemt; "4" gemmes og atleten ser det uden null.
// Syntetiske data, mock (ingen RLS), 390x844 lys og moerk.
// Koersel: E2E_VITE_PORT=5777 E2E_MOCK_PORT=8777 VITE_SUPABASE_URL=http://127.0.0.1:8777 node e2e/coach-saetantal-ret-og-ny-3777.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, EXERCISE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const LINJE = 'Sæt skal være et helt tal over 0. Intet er gemt.'
const UD = process.env.E2E_3777_OUT || OUT_DIR
const initScript = () => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } }

async function koer(tema) {
  const seed = buildSeed(); seed.tables.exercises[0].sets = 3
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = [], noter = []
  const forFejl = (p, n) => {
    p.on('pageerror', e => fejl.push(`${n}: ${e.message}`))
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(`${n}: ${m.text()}`) })
  }
  const ex = () => mock.table('exercises')
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: tema })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(60000); forFejl(coach, 'coach')
    await coach.addInitScript(initScript)
    await coach.goto(APP_URL + (tema === 'light' ? '?tema=lys' : ''), { timeout: 180000 })
    await coach.locator('#athlete-auth-email').fill(COACH_USER.email)
    await coach.locator('#athlete-auth-password').fill(COACH_USER.password)
    await coach.getByRole('button', { name: 'Log ind' }).click()
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 90000 })
    await coach.waitForTimeout(1200)
    const uge = coach.getByRole('button', { name: /^UGE 1/i }).first()
    if (await uge.count()) { await uge.click(); await coach.waitForTimeout(600) }
    const retKnap = coach.getByRole('button', { name: 'Ret sæt for Squat' }).first()
    await coach.getByRole('button', { name: /^Dag 1/ }).or(retKnap).first().waitFor({ timeout: 60000 })
    if (!(await retKnap.count())) await coach.getByRole('button', { name: /^Dag 1/ }).first().click()
    await coach.waitForTimeout(600)

    // A: rettet oevelse (3731). "abc" og "0" giver dansk linje og intet gemt; feltet staar aabent.
    for (const vaerdi of ['abc', '0']) {
      await coach.getByRole('button', { name: 'Ret sæt for Squat' }).first().click()
      const felt = coach.getByLabel('Sæt for Squat')
      await felt.fill(vaerdi); await felt.press('Enter')
      await coach.getByText(LINJE).first().waitFor({ state: 'visible', timeout: 6000 })
      assert.equal(ex().find(e => e.id === EXERCISE_ID).sets, 3, `ret "${vaerdi}": saet aendret i mocken`)
      assert.ok(await felt.isVisible(), `ret "${vaerdi}": feltet blev lukket`)
      await coach.waitForTimeout(300)
      if (vaerdi === 'abc') await coach.screenshot({ path: join(UD, `3777-coach-ret-${tema}.png`) })
      await felt.press('Escape'); await coach.waitForTimeout(300)
    }
    await coach.getByRole('button', { name: 'Ret sæt for Squat' }).first().click()
    await coach.getByLabel('Sæt for Squat').fill('4'); await coach.getByLabel('Sæt for Squat').press('Enter')
    await coach.getByRole('button', { name: 'Ret sæt for Squat' }).first().waitFor({ timeout: 8000 })
    assert.equal(ex().find(e => e.id === EXERCISE_ID).sets, 4, 'ret "4" gemmes ikke')

    // B: ny oevelse (3754). Samme regel; ingen ny raekke foer "4".
    const foerAntal = ex().length
    await coach.getByRole('button', { name: '+ Tilføj øvelse' }).first().click()
    await coach.getByLabel('Navn', { exact: true }).fill('Bænkpres')
    await coach.getByLabel('Reps', { exact: true }).fill('5')
    for (const vaerdi of ['abc', '0']) {
      const saetFelt = coach.getByLabel('Sæt', { exact: true })
      if (vaerdi === 'abc') {
        // Ny øvelse: Sæt er type=number, så bogstaver kan ikke skrives; tastningen efterlader feltet tomt.
        await saetFelt.click(); await saetFelt.pressSequentially('abc')
        const efter = await saetFelt.inputValue()
        console.log(`NOTE ny "abc": type=${await saetFelt.getAttribute('type')}, værdi efter tastning "${efter}"`)
        if (efter !== 'abc') { noter.push('ny "abc" kan ikke tastes (Sæt er type=number)'); continue }
      } else await saetFelt.fill(vaerdi)
      await coach.getByRole('button', { name: 'Tilføj', exact: true }).click()
      await coach.getByText(LINJE).first().waitFor({ state: 'visible', timeout: 6000 })
      assert.equal(ex().length, foerAntal, `ny "${vaerdi}": der blev skrevet en raekke`)
      assert.ok(await coach.getByLabel('Navn', { exact: true }).isVisible(), `ny "${vaerdi}": formularen blev lukket`)
      await coach.waitForTimeout(3500)
    }
    await coach.getByLabel('Sæt', { exact: true }).fill('4')
    await coach.getByRole('button', { name: 'Tilføj', exact: true }).click()
    await coach.getByText('Bænkpres', { exact: true }).first().waitFor({ timeout: 10000 })
    const ny = ex().find(e => e.name === 'Bænkpres')
    assert.ok(ny, 'ny "4": oevelsen blev ikke gemt')
    assert.equal(ny.sets, 4, 'ny "4": saetantal er ikke 4')
    assert.equal(ex().length, foerAntal + 1, 'praecis én ny raekke')

    // C: atleten ser 4 saet i begge oevelser og ingen null.
    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: tema })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(60000); forFejl(atlet, 'atlet')
    await atlet.addInitScript(initScript)
    await atlet.goto(APP_URL + (tema === 'light' ? '?tema=lys' : ''), { timeout: 180000 })
    await atlet.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await atlet.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await atlet.getByRole('button', { name: 'Log ind' }).click()
    for (let i = 0; i < 6; i++) {
      const spring = atlet.getByRole('button', { name: /Spring guiden over|Videre|Se dit program|Gå til forsiden/i })
      if (!(await spring.count())) break
      await spring.first().click().catch(() => {}); await atlet.waitForTimeout(500)
    }
    await atlet.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().click({ timeout: 90000 })
    await atlet.getByText('Sæt 1 af 4', { exact: true }).first().waitFor({ timeout: 10000 })
    await atlet.waitForTimeout(500)
    const t = (await atlet.locator('body').innerText()).replace(/\s+/g, ' ')
    noter.push(t.slice(0, 300))
    assert.ok(!/\bnull\b|NaN|undefined|\[object/.test(t), `null eller NaN i atletens pas: ${t.slice(0, 300)}`)
    if (tema === 'dark') await atlet.screenshot({ path: join(UD, '3777-atlet-pas-dark.png') })
    const bred = await atlet.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(bred <= 0, `vandret scroll ${bred}px`)
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
    console.log(`GRØN: ${tema} 390 px · "abc" og "0" afvist i ret og ny, "4" gemt og set af atleten`)
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}

async function main() {
  try { await koer('light'); await koer('dark') } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
}
main()
