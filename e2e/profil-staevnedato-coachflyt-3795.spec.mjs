// ORDRE 3795: profilens "Mit næste stævne" følger coachens nye dato efter atletens gem (mock, syntetisk atlet, 390x844, lys og mørk).
// Kørsel: E2E_VITE_PORT=5795 E2E_MOCK_PORT=8795 VITE_SUPABASE_URL=http://127.0.0.1:8795 node e2e/profil-staevnedato-coachflyt-3795.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { execFileSync, spawn } from 'node:child_process'
import { launchBrowser, APP_URL, MOCK_PORT, VITE_PORT, OUT_DIR } from './harness.mjs'

// Produktionsbygning, ikke vite dev: StrictMode i dev kører ProfilePage-effekten to gange og slukker målformularen (se plan\3795\TJEK.md fund 1), hvilket ikke sker hos atleten.
const viteJs = join(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js'), dist = join(process.cwd(), 'dist-3795')
async function startProd() {
  execFileSync(process.execPath, [viteJs, 'build', '--mode', 'e2e', '--outDir', dist, '--emptyOutDir'], { stdio: 'ignore', env: process.env })
  const child = spawn(process.execPath, [viteJs, 'preview', '--mode', 'e2e', '--outDir', dist, '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
  for (let i = 0; i < 100; i++) { try { await fetch(APP_URL); break } catch { await new Promise(r => setTimeout(r, 300)) } }
  return { async stop() { child.kill(); await new Promise(r => child.once('exit', r)) } }
}

const FAST = new Date('2026-12-10T08:00:00Z')
const DATO_A = '2027-02-20', DATO_B = '2027-03-06', DATO_C = '2027-04-10'
const NOEGLE = `entropi2:profile:goals:v1:${encodeURIComponent(ATHLETE_USER.id)}:${encodeURIComponent(ATHLETE_ID)}`
const seed = buildSeed({ now: FAST })
seed.tables.athletes[0].competition_date = DATO_A
const mock = createMockSupabase({ users: seed.users, tables: structuredClone(seed.tables) }); await mock.listen(MOCK_PORT)
const coachRaekke = () => mock.table('athletes').find(r => r.id === ATHLETE_ID)
const vite = await startProd(), browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) {
    coachRaekke().competition_date = DATO_A
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage(); page.setDefaultNavigationTimeout(240000); page.setDefaultTimeout(60000)
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message)); page.on('console', m => { if (process.env.DUMP) console.log('CONSOLE', m.type(), m.text().slice(0, 200)) })
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} })
    if (tema === 'lys') await page.evaluate(() => localStorage.setItem('entropi:tema', 'lys'))
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
    const aabnProfil = async () => {
      await page.locator('[data-entropi2-bundnav] summary').first().click(); await page.getByRole('button', { name: 'Mig', exact: true }).first().click()
      await page.getByRole('region', { name: 'Mine mål og stævne' }).or(page.locator('section[aria-label="Mine mål og stævne"]')).waitFor({ state: 'visible', timeout: 15000 })
      await page.waitForFunction(() => !document.body.innerText.includes('Henter dine mål'), null, { timeout: 10000 })
    }
    const datoFelt = () => page.locator('#entropi2-profile-goal-competition_date')
    const genaabn = async () => { await page.reload(); await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 }); await aabnProfil() }
    const kort = () => page.locator('section[aria-label="Mine mål og stævne"]').innerText()
    const udenOverloeb = async (hvor) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: vandret overløb ${hvor}`)

    // 1. Atleten åbner profilen og gemmer alle fire mål.
    await aabnProfil()
    assert.equal(await datoFelt().inputValue(), DATO_A, `${tema}: coachens dato er udgangspunktet`)
    await page.locator('summary', { hasText: 'Rediger mål og stævne' }).click()
    await page.locator('#entropi2-profile-goal-goal').selectOption({ index: 1 })
    await page.locator('#entropi2-profile-goal-weight_class').fill('93')
    await page.locator('#entropi2-profile-goal-target_weight').fill('92,5')
    await page.getByRole('button', { name: 'Gem mål' }).click()
    await page.getByText(/Gemt på denne enhed/).first().waitFor({ state: 'visible', timeout: 10000 }).catch(async e => { console.log(await kort(), await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('goals')).map(k => localStorage.getItem(k)))); throw e })
    const post = JSON.parse(await page.evaluate(k => localStorage.getItem(k), NOEGLE))
    assert.equal(post.fields.competition_date, DATO_A, `${tema}: posten gemmer datoen`)
    assert.equal(post.base?.competition_date, DATO_A, `${tema}: posten gemmer coachens dato som base`)
    await udenOverloeb('efter gem')

    // 2. Coachen flytter stævnet i mocken; atleten genåbner profilen: ny dato.
    coachRaekke().competition_date = DATO_B
    await genaabn()
    assert.equal(await datoFelt().inputValue(), DATO_B, `${tema}: ny dato efter coachens flyt`)
    const k2 = await kort()
    assert.ok(k2.includes('06.03.2027'), `${tema}: dato B vises i kortet: ${k2.slice(0, 300)}`)
    assert.ok(!k2.includes('20.02.2027'), `${tema}: gammel dato A må ikke stå i kortet`)
    assert.ok(/92[,.]5/.test(k2) && /93/.test(k2), `${tema}: atletens andre gemte mål bevares`)
    await page.screenshot({ path: join(OUT_DIR, `profil-staevnedato-3795-${tema}-2-flyttet.png`) })
    await udenOverloeb('efter flyt')

    // 3. Coachen sletter stævnet: ingen gammel dato.
    coachRaekke().competition_date = null
    await genaabn()
    assert.equal(await datoFelt().inputValue(), '', `${tema}: ingen dato efter coachens sletning`)
    const k3 = await kort()
    assert.ok(!/Næste stævne/.test(k3.split('Rediger mål')[0]), `${tema}: ingen stævnelinje i kortet: ${k3.slice(0, 200)}`)
    assert.ok(!k3.includes('06.03.2027') && !k3.includes('20.02.2027'), `${tema}: hverken A eller B står i kortet`)

    // 4. Ældre post uden base læses som før: den lokale dato vinder, uanset coachens værdi.
    await page.evaluate(([k, d]) => localStorage.setItem(k, JSON.stringify({ schema: 'entropi2-profile-goals/v1', fields: { competition_date: d } })), [NOEGLE, DATO_C])
    coachRaekke().competition_date = DATO_B
    await genaabn()
    assert.equal(await datoFelt().inputValue(), DATO_C, `${tema}: gammel post uden base beholder lokal dato`)
    assert.deepEqual(fejl, [], `${tema}: sidefejl ${JSON.stringify(fejl)}`)
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('profil-staevnedato-coachflyt-3795: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
