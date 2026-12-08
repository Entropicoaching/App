// ORDRE 3245 (bygger paa 3239): enkel visning prøvet som en forvirret atlet gennem en hel uge ved 390 px. Måler tryk og hvad der står at vælge imellem.
// Mock, kun syntetiske data. Egen kørsel: E2E_VITE_PORT=5245 E2E_MOCK_PORT=8245 VITE_SUPABASE_URL=http://127.0.0.1:8245 node e2e/enkel-checkin-3245.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, WEEK_ID, SESSION_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const PAS = [SESSION_ID, '32390000-0000-4000-8000-000000000002', '32390000-0000-4000-8000-000000000003', '32390000-0000-4000-8000-000000000004']
const NY_GUIDE = process.env.GUIDE !== '0'
let tryk = 0
const trin = []
const maal = (navn, tekst) => { trin.push({ navn, tryk }); console.log(`MAAL ${navn}: ${tryk} tryk`); if (tekst) console.log(tekst) }
const klik = async loc => { tryk += 1; await loc.click() }
const bekraeftKommende = async (page, id) => {
  const ja = page.locator(`[data-enkel-pas="${id}"] [data-enkel-bekraeft-ja]`)
  if (await ja.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await klik(ja)
}

function seed() {
  const s = buildSeed(); const t = s.tables
  PAS.slice(1).forEach((id, i) => {
    t.sessions.push({ id, week_id: WEEK_ID, title: `Dag ${i + 2}`, session_order: i + 2, weekday: i + 1, athlete_rating: null, athlete_comment: null })
    t.exercises.push({ id: `32391111-0000-4000-8000-00000000000${i + 2}`, session_id: id, name: ['Bænkpres', 'Dødløft', 'Militærpres'][i], sets: 3, reps: '5',
      intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 + i * 10 })
  })
  if (NY_GUIDE) t.athletes[0].onboarding_completed_at = null
  return s
}
const knapper = page => page.evaluate(() => [...document.querySelectorAll('button,a,input,summary,[role=button]')]
  .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight })
  .map(e => (e.innerText || e.getAttribute('aria-label') || e.type || '').trim().replace(/\s+/g, ' ').slice(0, 40)).filter(Boolean))

async function main() {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: process.env.LYS ? 'light' : 'dark' })
  try {
    await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    const page = await ctx.newPage(); page.setDefaultTimeout(10000)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.waitForTimeout(3000)
    console.log('FOERSTE SKAERM:\n' + (await page.locator('body').innerText()).slice(0, 1500))
    let guideTekst = ''
    for (let i = 0; i < 6; i++) {
      const videre = page.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i }).first()
      if (!(await videre.isVisible().catch(() => false))) break
      guideTekst += '\n' + (await page.locator('body').innerText()).slice(0, 700)
      const navn = (await videre.innerText()).trim()
      await klik(videre)
      await page.waitForTimeout(500)
      if (/Se dit program|Gå til forsiden/.test(navn)) break
    }
    console.log('GUIDE NAEVNER KONTAKTEN:', /Vis kun mit program|Enkel visning/i.test(guideTekst))
    maal('guide faerdig')
    await page.locator('[data-u9-pas]').waitFor({ state: 'visible', timeout: 20000 }).catch(() => {})
    console.log('HJEM KNAPPER FOER VALG:', JSON.stringify(await knapper(page)))
    await page.screenshot({ path: join(OUT_DIR, 'enkel-uge-3239-390-01-hjem-foer.png') })
    if (process.env.SCEN === 'program') await klik(page.getByRole('button', { name: /^Program/ }).first())
    const start = tryk
    await klik(page.locator('[data-entropi2-bundnav] summary').first())
    await klik(page.locator('[data-entropi2-bundnav] button[data-konto-punkt]', { hasText: 'Mig' }).first())
    const valg = page.locator('[data-enkel-visning-til]')
    await valg.waitFor({ state: 'visible' })
    await valg.scrollIntoViewIfNeeded()
    await klik(valg)
    console.log('MIG KNAPPER:', JSON.stringify(await knapper(page)))
    maal(`kontakten slaaet til (${tryk - start} tryk fra Hjem)`)
    if (process.env.SCEN === 'program') {
      // Punkt 4: valget slås til under Mig, og atleten går direkte til Program uden om Hjem.
      await klik(page.getByRole('button', { name: 'Tilbage', exact: true }).first())
      await page.waitForTimeout(2500)
      const enkelPaaProgram = (await page.locator('[data-enkel-visning]').count()) > 0
      console.log('PROGRAM FOERSTE GANG ENKEL:', enkelPaaProgram)
      if (!enkelPaaProgram) throw new Error('Program viser ikke enkel visning efter valget under Mig')
      console.log((await page.locator('body').innerText()).slice(0, 800))
      await page.screenshot({ path: join(OUT_DIR, 'enkel-uge-3239-390-04-program-direkte.png') })
      return
    }
    await klik(page.getByRole('button', { name: 'Tilbage', exact: true }).first())
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 15000 })
    maal('tilbage paa enkel Hjem', await page.locator('body').innerText())
    console.log('HJEM ENKEL KNAPPER:', JSON.stringify(await knapper(page)))
    await page.screenshot({ path: join(OUT_DIR, 'enkel-uge-3239-390-02-hjem-enkel.png') })
    for (let i = 0; i < 3; i++) {
      await klik(page.locator(`[data-enkel-pas="${PAS[i]}"] [data-enkel-pas-lavet]`))
      // Ordre 3288: et kommende pas kraever ét ekstra tryk ("Ja, pas lavet").
      await bekraeftKommende(page, PAS[i])
      await page.waitForTimeout(10500)
      await page.locator(`[data-enkel-pas="${PAS[i]}"] [data-enkel-lavet]`).waitFor({ state: 'visible', timeout: 15000 })
      maal(`pas ${i + 1} lavet`)
    }
    const ret = page.locator(`[data-enkel-pas="${PAS[3]}"] [data-enkel-ret]`)
    await ret.scrollIntoViewIfNeeded()
    await klik(ret)
    await page.locator('[data-enkel-tilbage]').waitFor({ state: 'visible', timeout: 15000 }).catch(async () => console.log('RET: ingen tilbage-knap'))
    console.log('RET SKAERM KNAPPER:', JSON.stringify(await knapper(page)))
    maal('Ret aabnet paa pas 4', (await page.locator('body').innerText()).slice(0, 1200))
    await klik(page.locator('[data-enkel-tilbage]'))
    await klik(page.locator(`[data-enkel-pas="${PAS[3]}"] [data-enkel-pas-lavet]`))
    // Ordre 3288: et kommende pas kraever ét ekstra tryk ("Ja, pas lavet").
    await bekraeftKommende(page, PAS[3])
    await page.waitForTimeout(10500)
    maal('pas 4 lavet')
    const linje = page.locator('[data-enkel-checkin-linje]')
    const linjeSynlig = await linje.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)
    console.log('LINJE PAA PROGRAM EFTER PAS 4:', linjeSynlig, ' CHECKIN SYNLIG:', await page.locator('[data-checkin-aabner-selv]').count() > 0)
    await page.screenshot({ path: join(OUT_DIR, 'enkel-checkin-3245-390-01-program-linje' + (process.env.LYS ? '-lys' : '-moerk') + '.png') })
    const foerLinje = tryk
    if (linjeSynlig) await klik(linje); else await klik(page.getByRole('button', { name: /^Hjem/ }).first())
    console.log('TRYK FRA SIDSTE PAS TIL CHECK-IN:', tryk - foerLinje)
    const ci = await page.locator('[data-checkin-aabner-selv]').waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false)
    console.log('CHECKIN AABNER:', ci)
    await page.screenshot({ path: join(OUT_DIR, 'enkel-checkin-3245-390-02-checkin.png') })
    if (!linjeSynlig) throw new Error('Ingen check-in-linje paa Program efter ugens sidste pas')
    if (!ci) throw new Error('Check-in aabnede ikke efter linjen')
    maal('check-in aaben')
    console.log('TRIN:', JSON.stringify(trin))
  } finally {
    await ctx.close(); await browser.close(); await vite.stop(); await mock.close?.()
  }
}
main().catch(e => { console.error(e); process.exitCode = 1 })
