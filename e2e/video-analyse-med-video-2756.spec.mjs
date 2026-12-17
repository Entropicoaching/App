// ORDRE 2756 (Marc 1. dec.: "jeg ønsker at bar tacker og analysen kommer med så det ikke er en nøgen video"):
// atleten sporer sættet i videosiden og sender. Rækken gemmes som complete med reps, rep_details, metrics, findings og
// stangbane, og coachen ser sættet som klar til gennemgang (ikke "Afventer sporing") og åbner "Gennemgå måling".
// Syntetisk klip og testatlet, intet rigtigt materiale. To billeder ved 390 px (atlet og coach) i OUT_2756.
// Kørsel: node e2e/video-analyse-med-video-2756.spec.mjs (E2E_VITE_PORT, E2E_MOCK_PORT, E2E_LAGER_PORT, VITE_SUPABASE_URL kan sættes)

import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR, ensureCoachSporingClip } from './harness.mjs'
import { memoryBucket, startLager, coachSend } from './video-payload-regel-2678.spec.mjs'

const LAGER_PORT = Number(process.env.E2E_LAGER_PORT || 8995)

async function main() {
  const out = process.env.OUT_2756 || OUT_DIR
  const { path: clipPath } = ensureCoachSporingClip('glat')
  const mockUrl = `http://127.0.0.1:${MOCK_PORT}`
  const lagerEnv = { VIDEO: memoryBucket(), SUPABASE_URL: mockUrl, SUPABASE_PUBLISHABLE_KEY: 'e2e-offentlig',
    ALLOWED_ORIGINS: APP_URL.replace(/\/$/, '') }
  const lager = await startLager(lagerEnv)
  process.env.VITE_VIDEOLAGER_URL = `http://127.0.0.1:${LAGER_PORT}`
  const vite = await startVite()
  const browser = await launchBrowser()
  console.log(`egne processer: node ${process.pid}, vite ${vite.child.pid}`)
  const mock = createMockSupabase(buildSeed({}), { videoRegel: 'ny' })
  await mock.listen(MOCK_PORT)
  try {
    const sendt = await coachSend(browser, clipPath, out, 'atlet-2756')
    assert.equal(sendt.state, 'sent', `ikke sendt (${sendt.status})`)
    assert.deepEqual(sendt.errors, [])
    const raekker = (await (await fetch(`${mockUrl}/__e2e/table?name=video_analyses`)).json()).filter(r => r.athlete_id === ATHLETE_ID)
    assert.equal(raekker.length, 1, 'forventede én raekke (ingen dublet)')
    const row = raekker[0]
    assert.equal(row.analysis_state, 'complete')
    assert.ok(row.reps_count >= 1 && row.rep_details.length === row.reps_count, 'reps og rep_details stemmer ikke')
    assert.ok(row.metrics && Object.keys(row.metrics).length > 0, 'metrics mangler')
    assert.ok(Array.isArray(row.findings), 'findings mangler')
    assert.ok(row.bar_path && row.bar_path.dx.length > 0, 'stangbanen mangler')
    assert.equal(lagerEnv.VIDEO.store.has(row.video_path), true, 'klippet ligger ikke i videolageret')
    console.log('raekke', JSON.stringify({ state: row.analysis_state, reps: row.reps_count, rep_details: row.rep_details.length, bane: row.bar_path.dx.length }))

    // Coachen: forsiden viser sættet som "Video venter på feedback", og et tryk åbner "Gennemgå måling" med reps.
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    try {
      await page.goto(APP_URL)
      await page.locator('#athlete-auth-email').fill(COACH_USER.email)
      await page.locator('#athlete-auth-password').fill(COACH_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      const opgave = page.getByRole('button', { name: /Video venter på feedback/ })
      await opgave.first().waitFor({ state: 'visible', timeout: 15000 })
      assert.equal(await page.getByText('Afventer sporing').count(), 0, 'coachen ser "Afventer sporing" for et sporet saet')
      await opgave.first().click()
      const dialog = page.getByRole('dialog')
      await dialog.waitFor({ state: 'visible', timeout: 10000 })
      await dialog.locator('[data-video-flow-hoved]').first().waitFor({ state: 'visible', timeout: 10000 }) // 4392: hovedet med navn, løft og dato
      await dialog.getByText(new RegExp(`${row.reps_count} reps?`)).first().waitFor({ state: 'visible', timeout: 10000 })
      assert.equal(await page.getByText('Afventer sporing').count(), 0)
      await page.screenshot({ path: join(out, 'video-analyse-med-video-2756-coach.png') })
      assert.deepEqual(fejl, [], 'coachvisningen kastede fejl')
    } finally { await page.close() }
    console.log('\nGRØN: sporet saet sendes med analysen (complete, reps, rep_details, metrics, findings, stangbane), ingen dublet; coachen ser det klar til gennemgang')
    process.exitCode = 0
  } catch (err) {
    console.error('\nFEJL:', err.message)
    process.exitCode = 1
  } finally {
    await browser.close().catch(() => {})
    await vite.stop().catch(() => {})
    await mock.close().catch(() => {})
    await new Promise(r => { lager.closeAllConnections?.(); lager.close(r) })
  }
}

if (process.argv[1] && process.argv[1].endsWith('video-analyse-med-video-2756.spec.mjs')) main()
