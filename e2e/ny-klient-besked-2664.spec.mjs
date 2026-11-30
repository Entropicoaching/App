// ORDRE 2664: en ny klient uden program skriver foerste besked til coachen, coachen svarer, atleten ser det (mock, 390x844, Chromium, syntetisk data).
// Hvert sted vejen stopper noteres som STOP (niveau 1 brud, 2 forvirrer, 3 smag).
// Egen koersel: E2E_VITE_PORT=5264 E2E_MOCK_PORT=8964 VITE_SUPABASE_URL=http://127.0.0.1:8964 node e2e/ny-klient-besked-2664.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const FOERSTE = 'Hej coach, jeg er ny og har ondt i skulderen.'
const SVAR = 'Hej og velkommen. Hold igen med skulderen, jeg ringer i morgen.'
const stops = []
const stop = (niv, hvor, tekst) => { stops.push({ niv, hvor, tekst }); console.log(`STOP ${niv} [${hvor}] ${tekst}`) }
const tekst = page => page.locator('body').innerText()
const kort = async (page, n = 700) => (await tekst(page)).replace(/\s+/g, ' ').slice(0, n)

async function trin(page, navn, niv, fn) {
  try { await fn(); console.log(`OK ${navn}`); return true }
  catch (e) {
    stop(niv, navn, String(e.message).split('\n')[0].slice(0, 220))
    try { await page.screenshot({ path: join(OUT_DIR, `2664-stop-${navn.replace(/\W+/g, '-')}.png`) }) } catch { /* ignoreret */ }
    return false
  }
}
async function ingenScroll(page, hvor) {
  const b = await page.evaluate(() => document.documentElement.scrollWidth)
  if (b > MOBILE.width + 1) stop(2, hvor, `vandret scroll på 390 px (${b} px)`)
}
async function login(page, bruger) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['messages', 'weight_logs', 'meal_logs']) t[n] = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, permissions: ['clipboard-read', 'clipboard-write'] })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(9000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    const actx = await browser.newContext({ viewport: MOBILE })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(9000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))

    // 1. Coach opretter klienten (ingen uge, intet program).
    await login(coach, COACH_USER)
    await trin(coach, 'coach-opret-klient', 1, async () => {
      await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 15000 })
      await coach.getByPlaceholder('For- og efternavn').fill('Testklient')
      await coach.getByPlaceholder('email@eksempel.dk').fill(MAIL)
      await coach.getByRole('button', { name: 'Opret nu', exact: true }).click()
      await coach.getByRole('button', { name: 'Kopiér invitation' }).waitFor({ timeout: 10000 })
    })
    const klient = mock.table('athletes').find(a => a.email === MAIL)
    if (!klient) throw new Error('klienten blev ikke oprettet')

    // 2. Atleten opretter login, gennemgår guiden og står på Hjem uden program.
    await atlet.goto(APP_URL)
    await trin(atlet, 'atlet-opret-login', 1, async () => {
      await atlet.getByText('Opret her').click({ timeout: 15000 })
      await atlet.locator('#athlete-auth-email').fill(MAIL)
      await atlet.locator('#athlete-auth-password').fill(KODE)
      await atlet.getByRole('button', { name: /Opret konto/ }).click()
      await atlet.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: 15000 })
    })
    for (let i = 0; i < 8; i++) {
      const v = atlet.getByRole('button', { name: /Videre|Gå til forsiden|Spring guiden over/i })
      if (!(await v.count())) break
      await v.first().click(); await atlet.waitForTimeout(600)
    }
    await trin(atlet, 'atlet-hjem-uden-program', 1, async () => {
      await atlet.getByText('Skriv til din coach').first().waitFor({ timeout: 15000 })
      console.log('HJEM-TEKST:', await kort(atlet))
      await ingenScroll(atlet, 'hjem')
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2664-atlet-hjem.png') })

    // 3. Ét tryk på "Skriv til din coach" og første besked.
    await trin(atlet, 'atlet-skriv-foerste-besked', 1, async () => {
      await atlet.getByText('Skriv til din coach').first().click()
      await atlet.waitForTimeout(800)
      console.log('BESKED-SKAERM:', await kort(atlet))
      const felt = atlet.locator('[placeholder="Skriv en besked"]')
      await felt.waitFor({ timeout: 10000 })
      await felt.fill(FOERSTE)
      await atlet.getByRole('button', { name: 'Send', exact: true }).click()
      await atlet.getByText(FOERSTE, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 10000 })
      const r = mock.table('messages').find(m => m.content === FOERSTE)
      if (!r) throw new Error('beskeden nåede ikke messages')
      if (r.sender_role !== 'athlete' || r.athlete_id !== klient.id) throw new Error(`forkert række: ${JSON.stringify(r)}`)
      await ingenScroll(atlet, 'besked')
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2664-atlet-sendt.png') })

    // 4. Coachen ser den i Indbakken og på atletens side (ulæst-tal).
    await trin(coach, 'coach-ser-ulaest-forside', 1, async () => {
      await coach.goto(APP_URL)
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().waitFor({ timeout: 15000 })
      console.log('COACH-FORSIDE:', await kort(coach, 900))
      await coach.screenshot({ path: join(OUT_DIR, '2664-coach-forside.png') })
    })
    await trin(coach, 'coach-ser-indbakke', 1, async () => {
      await coach.getByRole('button', { name: /Coach Briefing/i }).first().click({ timeout: 8000 })
      await coach.getByText('Coach Briefing', { exact: true }).first().waitFor({ timeout: 10000 })
      await coach.waitForFunction(() => !document.body.innerText.includes('Opdaterer overblikket'), null, { timeout: 15000 })
      const ind = (await tekst(coach)).replace(/\s+/g, ' ')
      console.log('COACH-INDBAKKE:', ind.slice(ind.indexOf('Indbakke'), ind.indexOf('Indbakke') + 500))
      if (!/Testklient/.test(ind.slice(ind.indexOf('Indbakke')))) throw new Error('Indbakken nævner ikke Testklient og den ulæste besked')
      await coach.screenshot({ path: join(OUT_DIR, '2664-coach-indbakke.png') })
    })
    await trin(coach, 'coach-ulaest-paa-atletside', 1, async () => {
      await coach.goto(APP_URL)
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 15000 })
      const badge = coach.getByRole('button', { name: /Beskeder/ }).first().locator('span').last()
      await badge.waitFor({ timeout: 10000 })
      const n = (await badge.textContent()).trim()
      if (n !== '1') throw new Error(`ulæst-tal på Beskeder var "${n}", ikke 1`)
    })
    await trin(coach, 'coach-svarer', 1, async () => {
      await coach.getByRole('button', { name: /Beskeder/ }).first().click()
      await coach.getByText(FOERSTE, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 10000 })
      await coach.locator('[placeholder^="Skriv en besked"]').fill(SVAR)
      await coach.getByRole('button', { name: 'Send', exact: true }).click()
      await coach.getByText(SVAR, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 10000 })
      await coach.waitForTimeout(800)
      const r = mock.table('messages').find(m => m.content === SVAR)
      if (!r || r.sender_role !== 'coach' || r.athlete_id !== klient.id) throw new Error('coachens svar mangler eller har forkert række')
    })
    await trin(coach, 'coach-ulaest-vaek-efter-laesning', 1, async () => {
      await coach.goto(APP_URL)
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 15000 })
      await coach.waitForTimeout(1500)
      const badge = coach.getByRole('button', { name: /Beskeder/ }).first().locator('span')
      const n = await badge.count() ? (await badge.last().textContent()).trim() : ''
      if (/^[1-9]/.test(n)) stop(1, 'coach-ulaest-bliver', `ulæst-tal "${n}" på Beskeder efter at coachen har læst og svaret`)
    })

    // 5. Atleten ser med ord på Hjem, at coachen har skrevet; ét tryk åbner samtalen; ulæst forsvinder.
    await trin(atlet, 'atlet-hjem-ny-besked', 1, async () => {
      await atlet.reload()
      const knap = atlet.locator('[data-ny-besked]')
      await knap.waitFor({ timeout: 15000 })
      const tx = (await knap.innerText()).trim()
      console.log('HJEM-LINJE:', tx)
      if (!/Ny besked fra din coach/.test(tx)) stop(2, 'hjem-linje', `uventet tekst "${tx}"`)
      await atlet.screenshot({ path: join(OUT_DIR, '2664-atlet-hjem-ny-besked.png') })
      await knap.click()
      await atlet.getByText(SVAR, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 10000 })
      await atlet.screenshot({ path: join(OUT_DIR, '2664-atlet-ser-svar.png') })
    })
    await trin(atlet, 'atlet-ulaest-vaek', 1, async () => {
      await atlet.waitForTimeout(1500)
      const r = mock.table('messages').find(m => m.content === SVAR)
      // Ordre 2669: ulæst væk uden tryk på linjen "Coach · Ulæst", når svaret står med hele teksten.
      if (!r.read_at) stop(1, 'read_at-uden-tryk', 'coachens svar står med hele teksten, men er ikke læst uden tryk på linjen "Coach · Ulæst"')
      if (await atlet.getByRole('button', { name: /^Coach.*Ulæst/ }).count()) stop(1, 'ulaest-linje-uden-tryk', 'linjen viser stadig "Ulæst" uden tryk')
      const fane = atlet.getByRole('button', { name: /^Beskeder/ })
      const fanen = await fane.count() ? await fane.last().innerText() : ''
      if (/[1-9]/.test(fanen)) stop(1, 'ulaest-tal-uden-tryk', `ulæst-tal på Beskeder uden tryk: "${fanen.trim()}"`)
      if (mock.table('messages').filter(m => m.sender_role === 'coach' && m.read_at).length !== 1) stop(1, 'read_at-antal', 'read_at ikke sat på netop coachens ene svar')
      await atlet.getByRole('button', { name: 'Hjem', exact: true }).click()
      await atlet.waitForTimeout(1000)
      if (await atlet.locator('[data-ny-besked]').count()) stop(1, 'hjem-ulaest-bliver', 'linjen "Ny besked" står stadig på Hjem efter læsning')
      await atlet.reload(); await atlet.waitForTimeout(1500)
      if (await atlet.locator('[data-ny-besked]').count()) stop(1, 'hjem-ulaest-efter-reload', 'linjen "Ny besked" kommer igen efter genindlæsning')
    })
    if (fejl.length) stop(1, 'browserfejl', fejl.join(' | ').slice(0, 300))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  console.log('\nSTOPS:', JSON.stringify(stops, null, 1))
  if (stops.some(s => s.niv === 1)) process.exitCode = 1
}
main().catch(e => { console.error(e); process.exit(1) })
