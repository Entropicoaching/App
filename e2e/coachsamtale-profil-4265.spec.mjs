// ORDRE 4265 (Marc 15. dec. kl. 21:20: "det irritere mig når jeg kan se tallet i appen"; 4255 fund 5): samtalen åbnet fra
// atletens profil, ikke fra Indbakken. Atleten skriver en pasnote; coachen ser tallet, åbner atletens profil fra Forsiden og
// derfra Beskeder; noten står med atletens navn, coachen svarer; tallet på bjælken, prikken på Beskeder, ikonets tal og
// coachens notifikation forsvinder på alle coachskærme uden genindlæsning. Hvert trin skrives PASS eller FAIL. Mock, syntetisk
// atlet, 390x844. Skabelon: coachdag-4255 (rettet i plan\4262) og coach-feedback-vej-4252 (atletens note).
// Koersel: E2E_VITE_PORT=5665 E2E_MOCK_PORT=8965 VITE_SUPABASE_URL=http://127.0.0.1:8965 node e2e/coachsamtale-profil-4265.spec.mjs [billedmappe]
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, ATHLETE_USER, ATHLETE_ID, SESSION_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const NOTE = 'Hoften strammede i tredje sæt'
const SVAR = 'Tak for noten. Vi tager det roligt næste pas.'
const data = kostSeed()
const NAVN = data.tables.athletes.find(a => a.id === ATHLETE_ID).name
const pas = data.tables.sessions.find(s => s.id === SESSION_ID)
pas.title = 'Dag 1 · Squat'; pas.weekday = (new Date().getDay() + 6) % 7; pas.athlete_rating = null; pas.athlete_comment = null
// Coachens push er slået til, så ikonets tal sættes og notifikationen kan lukkes (som 4255).
data.tables.coach_push_v1 = [{ coach_id: COACH_USER.id, aktiv: true, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00:00', stille_til: '07:00:00' }]
data.tables.coach_push_enheder_v1 = []
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const noter = () => mock.table('messages').filter(m => m.sender_role === 'athlete' && String(m.content).includes(NOTE))

const trin = []
const tjek = (navn, ok, detalje = '') => { trin.push({ navn, ok: !!ok, detalje }); console.log(`${ok ? 'PASS' : 'FAIL'} ${navn}${detalje ? ' | ' + detalje : ''}`) }

async function login(user, { enkel = false, coach = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id, enkel, coach }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    if (!coach) return
    const skriv = kald => { try { localStorage.setItem('__ikon', JSON.stringify([...JSON.parse(localStorage.getItem('__ikon') || '[]'), kald])) } catch { /* ignoreret */ } }
    Object.defineProperty(navigator, 'setAppBadge', { configurable: true, value: async n => skriv(n) })
    Object.defineProperty(navigator, 'clearAppBadge', { configurable: true, value: async () => skriv('clear') })
    // En vist coach-notifikation (push om atletens note). Den lukkes kun af appen; tilstanden står i localStorage.
    if (localStorage.getItem('__notif') === null) localStorage.setItem('__notif', 'aaben')
    const registrering = { getNotifications: async ({ tag } = {}) => localStorage.getItem('__notif') === 'aaben' && (!tag || tag === 'coach-nyt')
      ? [{ tag: 'coach-nyt', close: () => localStorage.setItem('__notif', 'lukket') }] : [] }
    try { Object.defineProperty(ServiceWorkerContainer.prototype, 'ready', { configurable: true, get: () => Promise.resolve(registrering) }) } catch { /* ignoreret */ }
  }, { id: ATHLETE_ID, enkel, coach })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, fejl }
}
const kald = page => page.evaluate(() => JSON.parse(localStorage.getItem('__ikon') || '[]'))
const notif = page => page.evaluate(() => localStorage.getItem('__notif'))
// Ikonets tal: sidste kald; 'clear' og 0 betyder intet tal.
const ikonTal = k => (k.length && k.at(-1) !== 'clear' ? Number(k.at(-1)) : 0)
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
// Prikken på profilens Beskeder-fane: tallet i fanens knap (0 når der ikke står noget).
const beskederPrik = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('button')].filter(b => b.offsetParent && !b.closest('nav') && /^(💬)?\s*Beskeder/i.test(b.textContent.trim()))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
const ventPaa = async (page, test, ms = 15000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await test()) return true; await page.waitForTimeout(250) } return false }
const alleNul = async page => (await navTal(page)) === 0 && ikonTal(await kald(page)) === 0

try {
  // 1. Atleten: Pas lavet i Enkel visning, note til coachen, 4 af 5 (vejen fra 4252).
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
    await billede(page, 'atlet-1-pasnote')
    tjek('1 atlet: pasnoten er sendt til coachen som én besked', noter().length === 1, `beskeder ${noter().length}`)
    tjek('2 atlet: ingen sidefejl', fejl.length === 0, fejl.join('; '))
    await ctx.close()
  }

  // 2. Coachen: tallet, atletens profil fra Forsiden, Beskeder, noten med navn, svar; alt i 0 uden genindlæsning.
  {
    const { ctx, page, fejl } = await login(COACH_USER, { coach: true })
    await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
    await ventPaa(page, async () => (await kald(page)).some(x => Number.isInteger(x)) && (await navTal(page)) > 0, 25000)
    await page.waitForTimeout(2000)
    const bjaelke1 = await navTal(page), ikon1 = ikonTal(await kald(page))
    await billede(page, 'coach-1-tal-paa-forsiden')
    tjek('3 coach: bjælken viser et tal', bjaelke1 > 0, `bjælke ${bjaelke1}`)
    tjek('4 coach: ikonet viser samme tal', ikon1 === bjaelke1, `ikon ${ikon1} kald ${JSON.stringify(await kald(page))}`)
    tjek('5 coach: notifikationen står åben, mens noten venter', (await notif(page)) === 'aaben', await notif(page))

    // Atletens profil fra Forsidens liste (ikke Indbakken).
    const atlet = page.locator(`[data-u11-atlet="${ATHLETE_ID}"]`).first()
    await atlet.waitFor({ state: 'visible', timeout: 25000 })
    await atlet.click()
    const fane = page.locator('button:not(nav button)').filter({ hasText: /^(💬)?\s*Beskeder/ }).filter({ visible: true }).first()
    if (!await fane.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)) {
      await page.getByRole('button', { name: /Mere/ }).filter({ visible: true }).first().click()
    }
    await page.waitForTimeout(1000)
    const prik1 = await beskederPrik(page)
    await billede(page, 'coach-2-profil-prik')
    tjek('6 coach: profilen viser prikken på Beskeder', prik1 > 0, `prik ${prik1}`)
    const kProfil = await kald(page), nProfil = await notif(page)
    tjek('6b coach: i profilen før samtalen står tal og notifikation stadig', (await navTal(page)) === bjaelke1 && ikonTal(kProfil) === bjaelke1 && nProfil === 'aaben',
      `bjælke ${await navTal(page)} kald ${JSON.stringify(kProfil)} notifikation ${nProfil}`)
    await page.locator('button').filter({ hasText: /^(💬)?\s*Beskeder/ }).filter({ visible: true }).first().click()
    const felt = page.locator('textarea[aria-label="Din besked"]').filter({ visible: true }).first()
    await felt.waitFor({ timeout: 25000 })
    const noteISamtale = await page.getByText(NOTE).filter({ visible: true }).first().waitFor({ timeout: 15000 }).then(() => true, () => false)
    const navnSynlig = await page.getByRole('button', { name: new RegExp(`^${NAVN} · `) }).filter({ visible: true }).first().waitFor({ timeout: 10000 }).then(() => 1, () => 0)
    const kunAtlet = await page.getByRole('button', { name: /^Atlet · / }).filter({ visible: true }).count()
    tjek('7 coach: samtalen fra profilen viser noten', noteISamtale)
    tjek('8 coach: noten står med atletens navn', navnSynlig > 0 && kunAtlet === 0, `med navn ${navnSynlig}, kun "Atlet" ${kunAtlet}`)

    await felt.fill(SVAR)
    await page.getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).first().click()
    await ventPaa(page, async () => mock.table('messages').some(m => m.sender_role === 'coach' && m.content === SVAR))
    tjek('9 coach: svaret er sendt', mock.table('messages').some(m => m.sender_role === 'coach' && m.content === SVAR))
    await ventPaa(page, async () => (await alleNul(page)) && (await beskederPrik(page)) === 0 && (await notif(page)) === 'lukket', 20000)
    await page.waitForTimeout(1000)
    const bjaelke2 = await navTal(page), k2 = await kald(page), prik2 = await beskederPrik(page), n2 = await notif(page)
    await billede(page, 'coach-3-svaret-fra-profil-tal-0')
    tjek('10 coach: bjælken er 0 i profilen efter svaret', bjaelke2 === 0, `bjælke ${bjaelke2}`)
    tjek('11 coach: ikonet er 0', ikonTal(k2) === 0, `kald ${JSON.stringify(k2)}`)
    tjek('12 coach: prikken på Beskeder er væk', prik2 === 0, `prik ${prik2}`)
    tjek('13 coach: notifikationen er lukket', n2 === 'lukket', n2)
    tjek('14 coach: noten er markeret læst i databasen', noter().every(m => m.read_by_coach === true), JSON.stringify(noter().map(m => m.read_by_coach)))

    // Forsiden og Indbakken, uden genindlæsning.
    const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
    await nav.getByRole('button', { name: /Forside/i }).first().click()
    await page.waitForTimeout(2000)
    const forside = await navTal(page)
    await billede(page, 'coach-4-forside-tal-0')
    tjek('15 coach: Forsiden viser 0 på bjælken', forside === 0, `bjælke ${forside}`)
    await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
    await page.waitForTimeout(2500)
    const indbakke = page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
    const raekker = await indbakke.locator('li').filter({ hasText: NOTE }).count()
    const indbakkeBjaelke = await navTal(page), k3 = await kald(page)
    await billede(page, 'coach-5-indbakke-tom')
    tjek('16 coach: Indbakken viser ikke noten længere', raekker === 0, `rækker ${raekker}`)
    tjek('17 coach: Indbakkens bjælke og ikon er 0', indbakkeBjaelke === 0 && ikonTal(k3) === 0, `bjælke ${indbakkeBjaelke} kald ${JSON.stringify(k3)}`)
    tjek('18 coach: ingen sidefejl', fejl.length === 0, fejl.join('; '))
    await ctx.close()
  }
  const fejlede = trin.filter(t => !t.ok)
  assert.equal(fejlede.length, 0, `FAIL: ${fejlede.map(t => t.navn).join(', ')}`)
  console.log('coachsamtale-profil-4265: PASS')
} catch (error) {
  console.error(error); process.exitCode = 1
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
