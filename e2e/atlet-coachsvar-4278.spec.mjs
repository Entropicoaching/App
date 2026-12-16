// ORDRE 4278 (Marc 12. dec.: coach- og feedbacksiden udvikles; 4254 lod coachen svare i Indbakken): atletens side af svaret.
// Atleten skriver en pasnote; coachen svarer i Indbakkens række; atleten ser varslet på Hjem og svaret i samtalen uden
// rulning, åbner det (varslet forsvinder på Hjem og bjælken), svarer igen; coachens Indbakke viser atletens nye svar.
// Hvert trin skrives PASS eller FAIL. Mock, syntetisk atlet, 390x844. Skabelon: coachsamtale-profil-4265 og indbakke-svar-4254.
// Koersel: E2E_VITE_PORT=5678 E2E_MOCK_PORT=8978 VITE_SUPABASE_URL=http://127.0.0.1:8978 node e2e/atlet-coachsvar-4278.spec.mjs [billedmappe]
// Enkel visning i trin 3: E2E_ENKEL=1.
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, ATHLETE_USER, ATHLETE_ID, SESSION_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const NOTE = 'Knæet drillede lidt i sidste sæt'
const SVAR = 'Godt du skriver. Brug 5 kg mindre i sidste sæt næste gang.'
const GENSVAR = 'Det gør jeg. Tak for svaret.'
const HOEJDE = 844
const ENKEL = process.env.E2E_ENKEL === '1'
const data = kostSeed()
const pas = data.tables.sessions.find(s => s.id === SESSION_ID)
pas.title = 'Dag 1 · Squat'; pas.weekday = (new Date().getDay() + 6) % 7; pas.athlete_rating = null; pas.athlete_comment = null
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const beskeder = () => mock.table('messages')
const noter = () => beskeder().filter(m => m.sender_role === 'athlete' && String(m.content).includes(NOTE))
const svar = () => beskeder().filter(m => m.sender_role === 'coach' && m.content === SVAR)
const gensvar = () => beskeder().filter(m => m.sender_role === 'athlete' && m.content === GENSVAR)

const trin = []
const tjek = (navn, ok, detalje = '') => { trin.push({ navn, ok: !!ok, detalje }); console.log(`${ok ? 'PASS' : 'FAIL'} ${navn}${detalje ? ' | ' + detalje : ''}`) }
const ventPaa = async (page, test, ms = 15000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await test()) return true; await page.waitForTimeout(250) } return false }
// Synlig uden rulning: elementet står helt inden for skærmens 844 px, og siden er ikke rullet.
const udenRulning = async loc => {
  if (!await loc.isVisible().catch(() => false)) return false
  const boks = await loc.boundingBox(); const y = await loc.page().evaluate(() => window.scrollY)
  return !!boks && y === 0 && boks.y >= 0 && boks.y + boks.height <= HOEJDE
}

async function login(user, { enkel = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: HOEJDE } })
  await ctx.addInitScript(({ id, enkel }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, enkel })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, fejl }
}
const coachIndbakke = async page => {
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
  await page.waitForTimeout(2500)
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
  const indbakke = page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
  await indbakke.waitFor({ timeout: 25000 }); await page.waitForTimeout(1500)
  return indbakke
}

try {
  // 1. Atleten: Pas lavet i Enkel visning, note til coachen (vejen fra 4252 og 4265).
  {
    const { ctx, page, fejl } = await login(ATHLETE_USER, { enkel: true })
    const kort = page.locator(`[data-enkel-pas="${SESSION_ID}"]`)
    await kort.waitFor({ state: 'visible', timeout: 25000 })
    await kort.locator('[data-enkel-pas-lavet]').click()
    const ja = kort.locator('[data-enkel-bekraeft-ja]')
    if (await ja.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await ja.click()
    await page.waitForTimeout(10500)
    const linje = kort.locator('[data-enkel-vurdering]')
    await linje.waitFor({ state: 'visible', timeout: 15000 })
    await linje.locator('[data-enkel-vurdering-note]').fill(NOTE)
    await linje.locator('[data-enkel-vurdering-tal="4"]').click()
    await linje.locator('[data-enkel-vurdering-gemt]').waitFor({ state: 'visible' })
    await ventPaa(page, async () => noter().length > 0)
    await page.waitForTimeout(1500)
    tjek('1 atlet: pasnoten er sendt til coachen som én besked', noter().length === 1, `beskeder ${noter().length}`)
    tjek('2 atlet: ingen sidefejl', fejl.length === 0, fejl.join('; '))
    await ctx.close()
  }

  // 2. Coachen svarer i Indbakkens række (vejen fra 4254).
  {
    const { ctx, page, fejl } = await login(COACH_USER)
    const indbakke = await coachIndbakke(page)
    const raekke = indbakke.locator('li').filter({ hasText: NOTE }).first()
    tjek('3 coach: noten står i Indbakken', await raekke.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false))
    await raekke.locator('button').first().click()
    const fold = indbakke.locator('[data-coach-indbakke-svar]').first()
    await fold.waitFor({ state: 'visible', timeout: 5000 })
    await fold.locator('textarea').fill(SVAR)
    await fold.locator('[data-coach-indbakke-send]').click()
    await ventPaa(page, async () => svar().length > 0)
    await page.waitForTimeout(1500)
    tjek('4 coach: svaret er gemt som én coachbesked til atleten', svar().length === 1 && svar()[0].athlete_id === ATHLETE_ID, `svar ${svar().length}`)
    tjek('5 coach: svaret er ulæst for atleten', svar().every(m => !m.read_at), JSON.stringify(svar().map(m => m.read_at)))
    tjek('6 coach: ingen sidefejl', fejl.length === 0, fejl.join('; '))
    await ctx.close()
  }

  // 3. Atleten: varsel på Hjem, svaret i samtalen uden rulning, varslet forsvinder, atleten svarer igen.
  {
    const { ctx, page, fejl } = await login(ATHLETE_USER, { enkel: ENKEL })
    await page.locator('[data-entropi2-home-session]').first().waitFor({ timeout: 25000 })
    const varsel = page.locator('button[data-ny-besked]').filter({ visible: true }).first()
    const varselSes = await varsel.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
    await page.waitForTimeout(1000)
    const varselTekst = varselSes ? (await varsel.textContent()).trim() : ''
    await billede(page, '1-atlet-hjem-varsel')
    tjek('7 atlet: Hjem viser varslet om coachens svar', varselSes && /coach/i.test(varselTekst), varselTekst)
    tjek('8 atlet: varslet ses uden rulning ved 390x844', await udenRulning(varsel))
    const antalVarsler = await page.locator('button[data-ny-besked]').count()
    tjek('8b atlet: varslet står én gang på Hjem', antalVarsler === 1, `varsler ${antalVarsler}`)
    const prik = page.locator('[data-entropi2-unread]').filter({ visible: true })
    tjek('9 atlet: bjælkens Beskeder viser ulæst-prikken', (await prik.count()) > 0, `prikker ${await prik.count()}`)

    await varsel.click()
    const svarTekst = page.getByText(SVAR).filter({ visible: true }).first()
    const svarSes = await svarTekst.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
    await page.waitForTimeout(1000)
    tjek('10 atlet: varslet åbner samtalen med coachens svar', svarSes)
    tjek('11 atlet: svaret ses uden rulning', svarSes && await udenRulning(svarTekst))
    await ventPaa(page, async () => svar().every(m => !!m.read_at), 15000)
    tjek('12 atlet: svaret er markeret læst i databasen', svar().every(m => !!m.read_at), JSON.stringify(svar().map(m => m.read_at)))
    await ventPaa(page, async () => (await prik.count()) === 0, 10000)
    await billede(page, '2-atlet-samtale-svaret')
    tjek('13 atlet: ulæst-prikken på bjælken er væk uden genindlæsning', (await prik.count()) === 0, `prikker ${await prik.count()}`)

    const felt = page.locator('textarea[aria-label="Din besked"]').filter({ visible: true }).first()
    await felt.waitFor({ timeout: 15000 })
    await felt.fill(GENSVAR)
    await page.getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).first().click()
    await ventPaa(page, async () => gensvar().length > 0)
    await page.waitForTimeout(1000)
    tjek('14 atlet: gensvaret er gemt som én atletbesked, ulæst for coachen', gensvar().length === 1 && gensvar()[0].read_by_coach !== true,
      JSON.stringify(gensvar().map(m => m.read_by_coach)))
    tjek('15 atlet: gensvaret står i samtalen', await page.getByText(GENSVAR).filter({ visible: true }).first().waitFor({ timeout: 10000 }).then(() => true, () => false))

    // Tilbage til Hjem uden genindlæsning: varslet er væk.
    await page.locator('nav').last().getByRole('button', { name: /Hjem/ }).first().click()
    await page.locator('[data-entropi2-home-session]').first().waitFor({ timeout: 15000 })
    await page.waitForTimeout(1500)
    const varslerNu = await page.locator('button[data-ny-besked]').filter({ visible: true }).count()
    await billede(page, '3-atlet-hjem-uden-varsel')
    tjek('16 atlet: Hjem viser ikke varslet længere', varslerNu === 0, `varsler ${varslerNu}`)
    tjek('17 atlet: ingen sidefejl', fejl.length === 0, fejl.join('; '))
    await ctx.close()
  }

  // 4. Coachen: Indbakken viser atletens nye svar.
  {
    const { ctx, page, fejl } = await login(COACH_USER)
    const indbakke = await coachIndbakke(page)
    const ny = await indbakke.locator('li').filter({ hasText: GENSVAR }).first().waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
    const gammel = await indbakke.locator('li').filter({ hasText: NOTE }).count()
    await billede(page, '4-coach-indbakke-gensvar')
    tjek('18 coach: Indbakken viser atletens nye svar', ny)
    tjek('19 coach: den besvarede note står ikke i Indbakken igen', gammel === 0, `rækker ${gammel}`)
    tjek('20 coach: ingen sidefejl', fejl.length === 0, fejl.join('; '))
    await ctx.close()
  }
  const fejlede = trin.filter(t => !t.ok)
  assert.equal(fejlede.length, 0, `FAIL: ${fejlede.map(t => t.navn).join(', ')}`)
  console.log('atlet-coachsvar-4278: PASS')
} catch (error) {
  console.error(error); process.exitCode = 1
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
