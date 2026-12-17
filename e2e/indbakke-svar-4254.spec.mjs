// ORDRE 4254 (Marc 12. dec.: "vi skal udvikle på coach og feedback siden af det"): coachen svarer direkte i Indbakkens række.
// Coachen svarer på en besked fra Indbakken uden sideskift: ét tryk folder svarfeltet ud, Send gemmer (4392: et videoklip åbner videovisningen, Send fører tilbage),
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
    // Ordre 4392: beskeden besvares i rækken; videoen åbner videovisningen (video, kommentar og analyse, svar) og Send fører tilbage til Indbakken.
    await indbakke.locator('li').filter({ hasText: BESKED }).first().locator('button').first().click(); tryk.coach++
    const fold = indbakke.locator('[data-coach-indbakke-svar]').first()
    await fold.waitFor({ state: 'visible', timeout: 5000 })
    const besvaret = []
    assert.equal(await fold.locator('[data-coach-indbakke-aabn]').count(), 1, 'Åbn atlet findes stadig')
    await fold.locator('textarea').fill(SVAR_BESKED); tryk.coach++
    await billede(page, 'coach-2-svarfelt')
    await fold.locator('[data-coach-indbakke-send]').click(); tryk.coach++
    besvaret.push('besked')
    await indbakke.locator('li').filter({ hasText: BESKED }).first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(800)
    const videoRaekke = indbakke.locator('li').filter({ hasText: /video venter på feedback/i }).first()
    if (await indbakke.locator('[data-coach-indbakke-svar] textarea').count()) assert.ok(!/video/i.test(await indbakke.locator('[data-coach-indbakke-svar] textarea').first().getAttribute('aria-label')), 'video får intet svarfelt i listen')
    await videoRaekke.locator('button').first().click(); tryk.coach++
    const dialog = page.locator('[role="dialog"]').last()
    await dialog.waitFor({ state: 'visible', timeout: 15000 })
    await dialog.getByLabel('Svar til atleten').fill(SVAR_VIDEO); tryk.coach++
    await dialog.getByRole('button', { name: 'Send til atleten' }).click(); tryk.coach++
    besvaret.push('video')
    await dialog.waitFor({ state: 'detached', timeout: 15000 })
    await page.waitForTimeout(1500)
    assert.equal(await indbakke.isVisible(), true, 'coachen står i Indbakken igen efter videosvaret')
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
