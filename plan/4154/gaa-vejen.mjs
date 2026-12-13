// ORDRE 4154: udforskning af atletens vej i passet (ikke en prøve). Logger hvert trin og tager billeder.
// Kør: E2E_VITE_PORT=5754 E2E_MOCK_PORT=8954 VITE_SUPABASE_URL=http://127.0.0.1:8954 node plan/4154/gaa-vejen.mjs
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { ATHLETE_USER, buildSeed } from '../../e2e/fixtures.mjs'
import { createMockSupabase } from '../../e2e/mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ensureSyntheticClip } from '../../e2e/harness.mjs'

const OUT = process.env.OUT_4154 || join(process.cwd(), 'plan', '4154', 'billeder-foer')
mkdirSync(OUT, { recursive: true })
const clip = ensureSyntheticClip()
const s = buildSeed({ withLogs: true }); s.tables.exercise_logs = []
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(); const browser = await launchBrowser()
console.log('pids', process.pid, vite.child.pid)
let n = 0
const shot = async (page, navn) => page.screenshot({ path: join(OUT, `${String(++n).padStart(2, '0')}-${navn}.png`) })
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  page.on('pageerror', e => console.log('PAGEERROR', e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 90000 })
  await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible' })
  await shot(page, 'pas-saet1')
  const film = page.getByRole('button', { name: /^Film sættet/ }).first()
  console.log('FILM-KNAP', await film.innerText())
  await film.tap()
  const frame = page.frameLocator('iframe[title="VideoCoach"]')
  await frame.locator('body.athlete').waitFor({ state: 'attached', timeout: 15000 })
  await page.waitForTimeout(1500)
  await shot(page, 'videocoach-aaben')
  const synlig = async () => frame.locator('body').evaluate(b => {
    const vis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
    return { state: b.dataset.athleteState, knapper: [...document.querySelectorAll('button,select')].filter(vis).map(x => (x.id || '') + ':' + (x.innerText || x.value || '').trim().slice(0, 40)),
      banner: (document.getElementById('banner')?.hidden ? '' : document.getElementById('banner')?.textContent || '').trim(),
      status: document.getElementById('athleteStatus')?.innerText?.trim().slice(0, 200) }
  })
  console.log('AABEN', JSON.stringify(await synlig()))
  await frame.locator('#fileInput').setInputFiles(clip)
  await frame.locator('body[data-athlete-state="ready"]').waitFor({ state: 'attached', timeout: 15000 })
  await page.waitForTimeout(800)
  await shot(page, 'klip-valgt')
  console.log('VALGT', JSON.stringify(await synlig()))
  const lift = await frame.locator('#vcAthleteLift').inputValue().catch(() => null)
  console.log('LOEFT forvalgt', lift)
  if (!lift) await frame.locator('#vcAthleteLift').selectOption({ label: 'Squat' })
  await shot(page, 'loeft')
  const send = frame.getByRole('button', { name: /Send til coach/ }).first()
  console.log('SEND synlig', await send.isVisible().catch(() => false))
  await send.click({ timeout: 10000 })
  const t0 = Date.now(); const set = []
  while (Date.now() - t0 < 30000) {
    const v = await synlig(); const k = JSON.stringify(v)
    if (k !== set.at(-1)) { set.push(k); console.log('UNDER', Math.round((Date.now() - t0) / 100) / 10, k) }
    if (v.state === 'sent') break
    await page.waitForTimeout(150)
  }
  await shot(page, 'sendt')
  console.log('RAEKKER', JSON.stringify(mock.table('video_analyses').map(r => ({ id: r.id, state: r.analysis_state, lift: r.lift, log: r.exercise_log_id, pe: r.program_exercise_id, set: r.set_number }))))
  // Luk og se passet
  await page.evaluate(() => window.postMessage({ type: 'entropi:videocoach:v3:close' }, window.location.origin))
  await page.locator('[role="dialog"][aria-label="VideoCoach"]').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => console.log('dialog lukkede ikke'))
  await page.waitForTimeout(1500)
  await shot(page, 'tilbage-i-passet')
  const tekst = await page.evaluate(() => document.body.innerText)
  console.log('PAS-TEKST', tekst.slice(0, 1200).replace(/\n+/g, ' | '))
  await ctx.close()
} catch (e) { console.error('FEJL', e) } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
