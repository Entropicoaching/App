// ORDRE 4154: atleten filmer sættet fra passet hele vejen med en rigtig videofil (mock, syntetisk, 390x844).
// Pas, Film sættet, forkert fil giver en forståelig besked, rigtig video (ffmpeg-testklip, ingen person),
// øvelsen er valgt fra passet, Send til coach står klar uden stangbane, afbrudt net giver Prøv igen uden at
// klippet tabes, nyt forsøg viser fremdrift og "Sendt til din coach ✓", og passet viser klippet ved sættet.
// Kør: E2E_VITE_PORT=5754 E2E_MOCK_PORT=8954 VITE_SUPABASE_URL=http://127.0.0.1:8954 node e2e/atlet-film-hele-vejen-4154.spec.mjs
// SKAERM=<mappe> gemmer et billede pr. trin.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ensureSyntheticClip } from './harness.mjs'

const MOCK_URL = `http://127.0.0.1:${MOCK_PORT}`
const SKAERM = process.env.SKAERM || null
if (SKAERM) mkdirSync(SKAERM, { recursive: true })
const clip = ensureSyntheticClip()
const tekstfil = join(tmpdir(), 'entropi-e2e-ikke-video-4154.txt')
writeFileSync(tekstfil, 'ikke en video')

const s = buildSeed({ withLogs: true }); s.tables.exercise_logs = []
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
console.log(`egne processer: node ${process.pid}, vite ${vite.child.pid}`)
let n = 0
const shot = async (page, navn) => { if (SKAERM) await page.screenshot({ path: join(SKAERM, `${String(++n).padStart(2, '0')}-${navn}.png`) }) }
const fault = body => fetch(`${MOCK_URL}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const raekker = () => mock.table('video_analyses').filter(r => r.athlete_id === ATHLETE_ID && r.source_mode === 'athlete_submission')
const noegler = async () => (await (await fetch(`${MOCK_URL}/__e2e/storage-keys`)).json())

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  const fejl = []
  page.on('pageerror', e => fejl.push(e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()

  // 1. Passet, sæt 1, Film sættet.
  await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 90000 })
  await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible' })
  assert.equal(await page.locator('[data-film-sendt]').count(), 0, 'intet sendt før')
  await shot(page, 'pas')
  await page.getByRole('button', { name: /^Film sættet/ }).first().tap()
  const frame = page.frameLocator('iframe[title="VideoCoach"]')
  await frame.locator('body.athlete').waitFor({ state: 'attached', timeout: 15000 })
  await frame.locator('#athleteOpenVideoBtn').waitFor({ state: 'visible', timeout: 15000 })
  await shot(page, 'videosiden')
  const banner = () => frame.locator('#banner').evaluate(b => (b.hidden ? '' : b.textContent || '').replace(/\s+/g, ' ').trim()).catch(() => '')
  const tilstand = () => frame.locator('body').evaluate(b => b.dataset.athleteState)

  // 2. Forkert fil: forståelig besked, intet valgt.
  await frame.locator('#fileInput').setInputFiles(tekstfil)
  await frame.locator('#banner').waitFor({ state: 'visible', timeout: 5000 })
  assert.equal(await banner(), 'Det er ikke en video. Vælg en videofil (fx .mp4 eller .mov) fra kamerarullen.')
  assert.equal(await tilstand(), 'empty', 'en tekstfil åbnes ikke som video')
  await shot(page, 'forkert-fil')

  // 3. Rigtig video: øvelsen er valgt fra passet, Send til coach står klar uden stangbane.
  await frame.locator('#fileInput').setInputFiles(clip)
  await frame.locator('body[data-athlete-state="ready"]').waitFor({ state: 'attached', timeout: 20000 })
  assert.equal(await frame.locator('#vcAthleteLift').inputValue(), 'Squat', 'øvelsen fra passet er valgt')
  const send = frame.locator('#vcDirekteSendBtn')
  await send.waitFor({ state: 'visible', timeout: 5000 })
  assert.equal((await send.innerText()).trim().toLowerCase(), 'send til coach')
  const kasse = await send.boundingBox()
  assert.ok(kasse && kasse.height >= 44 && kasse.x >= 0 && kasse.x + kasse.width <= 390, `knappen er hel og mindst 44 px: ${JSON.stringify(kasse)}`)
  await shot(page, 'video-valgt')

  // 4. Afbrudt net under sendingen: Prøv igen, klippet er stadig valgt, intet gemt.
  await fault({ pathPrefix: '/storage/v1/object/videocoach-uploads', method: 'POST', mode: 'timeout', times: 20 })
  await send.tap()
  const retry = frame.locator('#vcUploadRetryStatus button')
  const set4 = []
  for (const t1 = Date.now(); Date.now() - t1 < 60000 && !(await retry.isVisible().catch(() => false));) {
    const b = await banner(); if (b && b !== set4.at(-1)) { set4.push(b); console.log('afbrudt net, banner:', b) }
    await page.waitForTimeout(150)
  }
  console.log('kald til lageret:', JSON.stringify(await noegler()), 'tilstand', await tilstand())
  await retry.waitFor({ state: 'visible', timeout: 1000 })
  const fejltekst = await frame.locator('#vcUploadRetryStatus').innerText()
  console.log('afbrudt net:', fejltekst.replace(/\s+/g, ' '), '|', await banner())
  assert.match(fejltekst + ' ' + await banner(), /Prøv igen/)
  assert.doesNotMatch(fejltekst + ' ' + await banner(), /Failed to fetch|NetworkError|fetch failed/i, 'ingen engelsk fejl')
  assert.equal(raekker().length, 0, 'intet gemt ved afbrudt net')
  assert.equal(await frame.locator('video').first().evaluate(v => !!v.currentSrc), true, 'klippet er stadig valgt')
  await shot(page, 'afbrudt-net')

  // 5. Prøv igen: fremdrift undervejs, derefter Sendt til din coach.
  await fetch(`${MOCK_URL}/__e2e/fault`, { method: 'DELETE' })
  // Mocken svarer på få millisekunder; en MutationObserver i videosiden fanger hver tekst, også de korte.
  await frame.locator('body').evaluate(() => {
    const set = window.__tekster4154 = []
    const tag = () => {
      const b = document.getElementById('banner'); if (b && !b.hidden && b.textContent.trim()) set.push(b.textContent.replace(/\s+/g, ' ').trim())
      const k = document.getElementById('saveBtn'); if (k && /Sender/.test(k.textContent)) set.push(k.textContent.trim())
    }
    new MutationObserver(tag).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
  })
  await retry.tap()
  await frame.locator('body[data-athlete-state="sent"]').waitFor({ state: 'attached', timeout: 60000 }).catch(() => {})
  const tekster = new Set(await frame.locator('body').evaluate(() => window.__tekster4154))
  console.log('under sendingen:', [...tekster].join(' | '))
  assert.equal(await tilstand(), 'sent', 'sendt efter Prøv igen')
  assert.ok([...tekster].some(t => /Sender/.test(t)), 'atleten ser at videoen sendes')
  assert.ok([...tekster].some(t => /^Sender video \(\d+,\d MB\)/.test(t)), 'størrelsen med dansk komma')
  assert.ok(![...tekster].some(t => /0[.,]0 MB/.test(t)), 'aldrig 0,0 MB')
  const status = (await frame.locator('#athleteStatus').innerText()).replace(/\s+/g, ' ')
  console.log('kvittering:', status)
  assert.match(status, /Sendt til din coach ✓/)
  assert.match(status, /kl\. \d\d\.\d\d/)
  assert.equal(await send.isVisible(), false, 'Send til coach er væk efter sendt')
  assert.equal(raekker().length, 1, 'præcis én række')
  assert.equal(raekker()[0].lift, 'squat')
  assert.equal((await noegler()).filter(k => k.includes('videocoach-uploads')).length, 1, 'præcis ét klip i lageret')
  await shot(page, 'sendt')

  // 6. Tilbage i passet: klippet ses ved sættet.
  await frame.locator('#closeBtn').tap()
  await page.locator('[role="dialog"][aria-label="VideoCoach"]').waitFor({ state: 'hidden', timeout: 15000 })
  const linje = page.locator('[data-film-sendt]')
  await linje.waitFor({ state: 'visible', timeout: 15000 })
  assert.equal((await linje.innerText()).trim(), 'Video sendt til coach ✓ · sæt 1')
  assert.ok(await page.getByText('Sæt 1 af 4', { exact: true }).isVisible(), 'passet står på samme sæt')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen vandret scroll')
  await linje.scrollIntoViewIfNeeded()
  await shot(page, 'tilbage-i-passet')
  assert.deepEqual(fejl, [], `ingen sidefejl: ${fejl.join(' | ')}`)
  await ctx.close()
  console.log('atlet-film-hele-vejen-4154: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
