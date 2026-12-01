// ORDRE 2747: en ny klient skriver "knæet gør ondt i squat" i en besked; coachen ser en smerteadvarsel på forsiden,
// kvitterer den, advarslen er væk efter genindlæsning, og atleten ser coachens svar (mock, 390x844, Chromium, syntetisk data).
// Bygger på e2e/ny-klient-besked-2664.spec.mjs. Marc 17. nov.: beskeder er eneste kanal for skade.
// Egen koersel: E2E_VITE_PORT=5274 E2E_MOCK_PORT=8974 VITE_SUPABASE_URL=http://127.0.0.1:8974 node e2e/ny-klient-smerte-besked-2747.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient2747@e2e.test'
const KODE = 'e2e-pass-klient-2747'
const BESKED = 'knæet gør ondt i squat'
const SVAR = 'Tak for beskeden. Tag squat let i dag, jeg ser på det i aften.'
const GRUND = /Smerte nævnt i en besked \d{1,2}\. [a-zæøå]+\.?, knæet/
const stops = []
const stop = (niv, hvor, tekst) => { stops.push({ niv, hvor, tekst }); console.log(`STOP ${niv} [${hvor}] ${tekst}`) }
const tekst = page => page.locator('body').innerText()

async function trin(page, navn, niv, fn) {
  try { await fn(); console.log(`OK ${navn}`); return true }
  catch (e) {
    stop(niv, navn, String(e.message).split('\n')[0].slice(0, 220))
    try { await page.screenshot({ path: join(OUT_DIR, `2747-stop-${navn.replace(/\W+/g, '-')}.png`) }) } catch { /* ignoreret */ }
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
// Forsiden: advarslen kan ligge i folden "mere"; den åbnes, hvis den findes.
async function aabnMere(page) {
  const mere = page.locator('[data-coach-fold="mere"]:not([open]) > summary')
  if (await mere.count()) await mere.first().click()
}
async function forside(page) {
  await page.goto(APP_URL)
  await page.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(2500)
  await aabnMere(page)
}

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['messages', 'weight_logs', 'meal_logs']) t[n] = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    const init = () => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } }
    const cctx = await browser.newContext({ viewport: MOBILE, permissions: ['clipboard-read', 'clipboard-write'] })
    await cctx.addInitScript(init)
    const coach = await cctx.newPage(); coach.setDefaultTimeout(9000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    const actx = await browser.newContext({ viewport: MOBILE })
    await actx.addInitScript(init)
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

    // 2. Atleten opretter login og gennemgår guiden.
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

    // 3. Atleten skriver om smerten.
    await trin(atlet, 'atlet-skriver-smerte', 1, async () => {
      await atlet.getByText('Skriv til din coach').first().click({ timeout: 15000 })
      const felt = atlet.locator('[placeholder="Skriv en besked"]')
      await felt.waitFor({ timeout: 10000 })
      await felt.fill(BESKED)
      await atlet.getByRole('button', { name: 'Send', exact: true }).click()
      await atlet.getByText(BESKED, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 10000 })
      const r = mock.table('messages').find(m => m.content === BESKED)
      if (!r || r.sender_role !== 'athlete' || r.athlete_id !== klient.id) throw new Error(`forkert række: ${JSON.stringify(r)}`)
    })

    // 4. Coachen ser smerteadvarslen på forsiden; beskedens tekst citeres ikke.
    await trin(coach, 'coach-ser-smerteadvarsel', 1, async () => {
      await forside(coach)
      const grund = coach.getByText(GRUND).first()
      await grund.waitFor({ state: 'visible', timeout: 15000 }).catch(async e => {
        throw new Error(`${e.message.split('\n')[0]} | ${(await tekst(coach)).replace(/\s+/g, ' ').slice(0, 600)}`)
      })
      console.log('GRUND:', (await grund.innerText()).replace(/\s+/g, ' '))
      if ((await tekst(coach)).includes(BESKED)) stop(1, 'citat', 'beskedens tekst står på coachens forside')
      await ingenScroll(coach, 'coach-forside')
      await coach.screenshot({ path: join(OUT_DIR, '2747-coach-smerteadvarsel.png') })
    })

    // 5. Coachen kvitterer; advarslen er væk, også efter genindlæsning.
    await trin(coach, 'coach-kvitterer', 1, async () => {
      const fold = coach.locator(`[data-u11-detaljer="${klient.id}"]`).first()
      if (!(await fold.evaluate(el => el.open))) await fold.locator('summary').click()
      await coach.getByRole('button', { name: 'Kvittér smerte for Testklient' }).first().click()
      await coach.waitForTimeout(1000)
      if (await coach.getByText(GRUND).count()) throw new Error('advarslen står stadig efter kvittering')
    })
    await trin(coach, 'coach-kvitteret-efter-genindlaesning', 1, async () => {
      await coach.reload()
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().waitFor({ timeout: 15000 })
      await coach.waitForTimeout(3000)
      await aabnMere(coach)
      if (await coach.getByText(GRUND).count()) throw new Error('advarslen kommer igen efter genindlæsning')
      await coach.screenshot({ path: join(OUT_DIR, '2747-coach-kvitteret.png') })
    })

    // 6. Coachen svarer; atleten ser svaret.
    await trin(coach, 'coach-svarer', 1, async () => {
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 15000 })
      await coach.getByRole('button', { name: /Beskeder/ }).first().click()
      await coach.getByText(BESKED, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 10000 })
      await coach.locator('[placeholder^="Skriv en besked"]').fill(SVAR)
      await coach.getByRole('button', { name: 'Send', exact: true }).click()
      await coach.getByText(SVAR, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 10000 })
      const r = mock.table('messages').find(m => m.content === SVAR)
      if (!r || r.sender_role !== 'coach' || r.athlete_id !== klient.id) throw new Error('coachens svar mangler eller har forkert række')
    })
    await trin(coach, 'coachens-svar-giver-ingen-advarsel', 1, async () => {
      await forside(coach)
      if (await coach.getByText(GRUND).count()) throw new Error('coachens eget svar gav en ny advarsel')
    })
    await trin(atlet, 'atlet-ser-svar', 1, async () => {
      await atlet.reload()
      const knap = atlet.locator('[data-ny-besked]')
      await knap.waitFor({ timeout: 15000 })
      await knap.click()
      await atlet.getByText(SVAR, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 10000 })
      await ingenScroll(atlet, 'atlet-svar')
      await atlet.screenshot({ path: join(OUT_DIR, '2747-atlet-ser-svar.png') })
    })
    if (fejl.length) stop(1, 'browserfejl', fejl.join(' | ').slice(0, 300))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  console.log('\nSTOPS:', JSON.stringify(stops, null, 1))
  if (stops.some(s => s.niv === 1)) process.exitCode = 1
  else console.log('ny-klient-smerte-besked-2747: OK')
}
main().catch(e => { console.error(e); process.exit(1) })
