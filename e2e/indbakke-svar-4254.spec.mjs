// ORDRE 4254 (Marc 12. dec.: "vi skal udvikle på coach og feedback siden af det"): coachen svarer direkte i Indbakkens række.
// Coachen svarer på en besked og et videoklip fra Indbakken uden sideskift: ét tryk folder svarfeltet ud, Send gemmer,
// rækken forsvinder, og næste ulæste åbner selv. Atleten ser begge svar. Mock, syntetisk atlet, 390x844.
// Koersel: E2E_VITE_PORT=5654 E2E_MOCK_PORT=8954 VITE_SUPABASE_URL=http://127.0.0.1:8954 node e2e/indbakke-svar-4254.spec.mjs [billedmappe]
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID, MEASURED_VIDEO_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const BESKED = 'Skal jeg tage deload i næste uge?'
const SVAR_BESKED = 'Ja, deload næste uge, 70 procent af vægtene.'
const SVAR_VIDEO = 'Fin dybde. Hold brystet oppe i bunden.'
const seed = buildSeed({ withMeasuredVideo: true })
seed.tables.messages.push({ id: 'e2e-4254-besked', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: BESKED,
  category: 'besked', read_by_coach: false, created_at: new Date(Date.now() - 60000).toISOString() })
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const tryk = { coach: 0, atlet: 0 }

async function login(user) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, fejl }
}

try {
  // 1. Coachen svarer på besked og video fra Indbakken.
  {
    const { ctx, page, fejl } = await login(COACH_USER)
    await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
    await page.waitForTimeout(2500)
    const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
    await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click(); tryk.coach++
    const indbakke = page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
    await indbakke.waitFor({ timeout: 25000 }); await page.waitForTimeout(1500)
    await indbakke.locator('li').filter({ hasText: BESKED }).first().waitFor({ state: 'visible', timeout: 10000 })
    await indbakke.locator('li').filter({ hasText: /video venter på feedback/i }).first().waitFor({ state: 'visible', timeout: 10000 })
    await billede(page, 'coach-1-indbakke')
    // Første række: ét tryk folder svarfeltet ud i rækken.
    await indbakke.locator('li').first().locator('button').first().click(); tryk.coach++
    const svar = indbakke.locator('[data-coach-indbakke-svar]')
    await svar.first().waitFor({ state: 'visible', timeout: 5000 })
    const besvaret = []
    for (let i = 0; i < 2; i++) {
      const fold = svar.first()
      await fold.waitFor({ state: 'visible', timeout: 15000 })
      const felt = fold.locator('textarea')
      const video = /video/i.test(await felt.getAttribute('aria-label'))
      if (i > 0) assert.equal(await felt.evaluate(el => el === document.activeElement), true, 'næste ulæste har fokus')
      assert.equal(await fold.locator('[data-coach-indbakke-aabn]').count(), 1, 'Åbn atlet findes stadig')
      await felt.fill(video ? SVAR_VIDEO : SVAR_BESKED); tryk.coach++
      if (i === 0) await billede(page, 'coach-2-svarfelt')
      await fold.locator('[data-coach-indbakke-send]').click(); tryk.coach++
      besvaret.push(video ? 'video' : 'besked')
      await page.waitForFunction(n => document.querySelectorAll('[data-coach-indbakke-svar]').length === 0 ||
        !document.querySelector('[data-coach-indbakke-svar] textarea')?.value, null, { timeout: 15000 })
      await page.waitForTimeout(800)
      assert.equal(await indbakke.isVisible(), true, 'coachen står stadig i Indbakken')
    }
    assert.deepEqual([...besvaret].sort(), ['besked', 'video'], 'besked og video er besvaret')
    await page.waitForTimeout(2000)
    await billede(page, 'coach-3-efter')
    assert.ok(mock.table('messages').some(m => m.sender_role === 'coach' && m.content === SVAR_BESKED && m.category === 'besked'), 'beskedsvaret er gemt')
    assert.ok(mock.table('messages').filter(m => m.sender_role === 'athlete').every(m => m.read_by_coach === true), 'beskeden er læst')
    const v = mock.table('video_analyses').find(r => r.id === MEASURED_VIDEO_ID)
    assert.equal(v.status, 'shared', 'videoen er delt')
    assert.equal(v.athlete_feedback?.reply?.[0]?.text, SVAR_VIDEO, 'videosvaret er gemt som i Analyse-fanen')
    assert.equal(await indbakke.locator('li').filter({ hasText: BESKED }).count(), 0, 'beskedrækken er væk')
    assert.equal(await indbakke.locator('li').filter({ hasText: /video venter på feedback/i }).count(), 0, 'videorækken er væk')
    assert.deepEqual(fejl, [], 'coach: sidefejl')
    await ctx.close()
  }

  // 2. Atleten ser begge svar.
  {
    const { ctx, page, fejl } = await login(ATHLETE_USER)
    const fane = page.getByRole('button', { name: /Beskeder/ }).last()
    await fane.waitFor({ timeout: 25000 }); await page.waitForTimeout(1500)
    await fane.click(); tryk.atlet++
    await page.getByText(SVAR_BESKED, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15000 })
    await page.getByText(SVAR_VIDEO).filter({ visible: true }).first().waitFor({ timeout: 15000 })
    await billede(page, 'atlet-1-ser-svarene')
    assert.deepEqual(fejl, [], 'atlet: sidefejl')
    await ctx.close()
  }
  console.log('TRYK', JSON.stringify(tryk))
  console.log('indbakke-svar-4254: PASS')
} catch (error) {
  console.log('TRYK', JSON.stringify(tryk))
  console.error(error); process.exitCode = 1
} finally {
  await browser.close(); await vite.stop(); await mock.close?.()
}
