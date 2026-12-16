// ORDRE 4255 (Marc 15. dec.: "notifikationer fungere ikke som de skal og kan ikke fjerne dem ... det irritere mig når jeg kan se
// tallet i appen"): hele coachens dag på én gang. Atleten skriver en note i programfanen og vurderer træningen; coachen logger
// ind, ser tallet på bjælken og app-ikonet, åbner Indbakken, ser noten med tekst, åbner samtalen, og tallet går til 0 alle
// steder; genindlæst er tallet stadig 0. Hvert trin skrives PASS eller FAIL. Mock, syntetisk atlet, 390x844.
// Koersel: E2E_VITE_PORT=5655 E2E_MOCK_PORT=8955 VITE_SUPABASE_URL=http://127.0.0.1:8955 node e2e/coachdag-4255.spec.mjs [billedmappe]
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, ATHLETE_USER, ATHLETE_ID, SESSION_ID, EXERCISE_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const NOTE = 'Knæet føltes stabilt i sidste sæt'
const data = kostSeed()
const pas = data.tables.sessions.find(s => s.id === SESSION_ID)
pas.title = 'Dag 1 · Squat'; pas.weekday = (new Date().getDay() + 6) % 7; pas.athlete_rating = null; pas.athlete_comment = null
data.tables.exercise_logs = [1, 2, 3, 4].map(n => ({ id: `dddddddd-dddd-4ddd-8ddd-dddddddddd0${n}`, exercise_id: EXERCISE_ID, athlete_id: ATHLETE_ID,
  set_number: n, weight: 80, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: new Date().toISOString() }))
// Coachens push er slået til, så ikonets tal sættes og ikke kun ryddes (som 4250).
data.tables.coach_push_v1 = [{ coach_id: COACH_USER.id, aktiv: true, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00:00', stille_til: '07:00:00' }]
data.tables.coach_push_enheder_v1 = []
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const noter = () => mock.table('messages').filter(m => m.sender_role === 'athlete' && String(m.content).includes(NOTE))

const trin = []
const tjek = (navn, ok, detalje = '') => { trin.push({ navn, ok: !!ok, detalje }); console.log(`${ok ? 'PASS' : 'FAIL'} ${navn}${detalje ? ' | ' + detalje : ''}`) }

async function login(user) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    const skriv = kald => { try { localStorage.setItem('__ikon', JSON.stringify([...JSON.parse(localStorage.getItem('__ikon') || '[]'), kald])) } catch { /* ignoreret */ } }
    Object.defineProperty(navigator, 'setAppBadge', { configurable: true, value: async n => skriv(n) })
    Object.defineProperty(navigator, 'clearAppBadge', { configurable: true, value: async () => skriv('clear') })
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, fejl }
}
const kald = page => page.evaluate(() => JSON.parse(localStorage.getItem('__ikon') || '[]'))
// Ikonets tal: sidste kald; 'clear' og 0 betyder intet tal.
const ikonTal = k => (k.length && k.at(-1) !== 'clear' ? Number(k.at(-1)) : 0)
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
const ventPaa = async (page, test, ms = 15000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await test()) return true; await page.waitForTimeout(250) } return false }

try {
  // 1. Atleten: Program, passet, 4 af 5, note, Gem feedback.
  {
    const { ctx, page, fejl } = await login(ATHLETE_USER)
    const program = page.getByRole('button', { name: 'Program', exact: true }).first()
    await program.waitFor({ timeout: 25000 })
    await page.waitForTimeout(1500); await program.click()
    const felt = page.getByPlaceholder('Tilføj en kommentar...').first()
    if (!await felt.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
      await page.getByText('Dag 1 · Squat').first().click(); await felt.waitFor({ state: 'visible' })
    }
    await page.getByRole('button', { name: /^Vurder træningen 4 af 5/ }).first().click()
    await felt.fill(NOTE)
    await billede(page, 'atlet-1-note')
    await page.getByRole('button', { name: /^Gem feedback/ }).first().click()
    await ventPaa(page, () => mock.table('sessions').find(s => s.id === SESSION_ID).athlete_rating === 4 && noter().length > 0)
    await page.waitForTimeout(1500)
    const s = mock.table('sessions').find(s => s.id === SESSION_ID)
    tjek('1 atlet: noten og vurderingen er gemt på træningen', s.athlete_rating === 4 && s.athlete_comment === NOTE, `vurdering ${s.athlete_rating}`)
    tjek('2 atlet: noten er sendt til coachen som én besked', noter().length === 1, `beskeder ${noter().length}`)
    tjek('3 atlet: ingen sidefejl', fejl.length === 0, fejl.join('; '))
    await ctx.close()
  }

  // 2. Coachen: tallet på bjælken og ikonet, Indbakken, noten, samtalen, tallet i 0, genindlæs.
  {
    const { ctx, page, fejl } = await login(COACH_USER)
    await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
    await ventPaa(page, async () => (await kald(page)).some(x => Number.isInteger(x)) && (await navTal(page)) > 0)
    await page.waitForTimeout(2000)
    const bjaelke1 = await navTal(page), ikon1 = ikonTal(await kald(page))
    await billede(page, 'coach-1-tal-paa-bjaelken')
    tjek('4 coach: bjælken viser et tal', bjaelke1 > 0, `bjælke ${bjaelke1}`)
    tjek('5 coach: ikonet viser samme tal som bjælken', ikon1 === bjaelke1, `bjælke ${bjaelke1} ikon ${ikon1} kald ${JSON.stringify(await kald(page))}`)

    const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
    await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
    const indbakke = page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
    await indbakke.waitFor({ timeout: 25000 }); await page.waitForTimeout(1500)
    const raekke = indbakke.locator('li').filter({ hasText: NOTE }).first()
    const synlig = await raekke.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
    const iAlt = await page.getByText(/\d+ opgaver? i alt/).first().textContent().catch(() => '')
    await billede(page, 'coach-2-indbakke-med-noten')
    tjek('6 coach: Indbakken viser atletens note med tekst', synlig, `"${iAlt}"`)
    const indbakkeTal = Number((iAlt.match(/(\d+)/) || [])[1] || 0)
    tjek('7 coach: Indbakkens antal er bjælkens tal', indbakkeTal === bjaelke1, `indbakke ${indbakkeTal} bjælke ${bjaelke1}`)

    if (synlig) {
      await raekke.locator('button').first().click()
      await page.locator('textarea[aria-label="Din besked"]').filter({ visible: true }).first().waitFor({ timeout: 25000 })
      const noteISamtale = await page.getByText(NOTE).filter({ visible: true }).first().waitFor({ timeout: 15000 }).then(() => true, () => false)
      tjek('8 coach: samtalen åbner med noten', noteISamtale)
      await ventPaa(page, async () => (await navTal(page)) === 0 && ikonTal(await kald(page)) === 0, 15000)
      await page.waitForTimeout(1500)
      const bjaelke2 = await navTal(page), k2 = await kald(page)
      await billede(page, 'coach-3-samtale-aaben-tal-0')
      tjek('9 coach: bjælken er 0 efter åbnet samtale', bjaelke2 === 0, `bjælke ${bjaelke2}`)
      tjek('10 coach: ikonet er 0 efter åbnet samtale', ikonTal(k2) === 0, `kald ${JSON.stringify(k2)}`)
      const laest = noter().every(m => m.read_by_coach === true)
      tjek('11 coach: noten er markeret læst i databasen', laest, JSON.stringify(noter().map(m => m.read_by_coach)))
    } else {
      tjek('8 coach: samtalen åbner med noten', false, 'rækken med noten ses ikke')
    }

    // Genindlæs: tallet bliver 0.
    await page.evaluate(() => localStorage.removeItem('__ikon'))
    await page.reload({ timeout: 90000 })
    await page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last().waitFor({ timeout: 25000 })
    await ventPaa(page, async () => (await kald(page)).length > 0, 15000)
    await page.waitForTimeout(4000)
    const bjaelke3 = await navTal(page), k3 = await kald(page)
    await billede(page, 'coach-4-genindlaest-tal-0')
    tjek('12 coach: bjælken er stadig 0 efter genindlæsning', bjaelke3 === 0, `bjælke ${bjaelke3}`)
    tjek('13 coach: ikonet er stadig 0 efter genindlæsning', ikonTal(k3) === 0, `kald ${JSON.stringify(k3)}`)

    // Mens coachen er logget ind, skriver atleten igen (syntetisk række som atletens note): tallet kommer, når appen får fokus,
    // og går i 0 igen, når samtalen åbnes fra Indbakken.
    const NY = 'Syntetisk ny note efter genindlæsning'
    mock.table('messages').push({ id: 'e4255000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: NY,
      category: 'besked', created_at: new Date().toISOString(), read_at: null, read_by_coach: false })
    await page.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')) })
    await ventPaa(page, async () => (await navTal(page)) === 1 && ikonTal(await kald(page)) === 1, 15000)
    const bjaelke4 = await navTal(page), k4 = await kald(page)
    await billede(page, 'coach-5-ny-note-tal-1')
    tjek('14 coach: ny note mens coachen er inde giver 1 på bjælken', bjaelke4 === 1, `bjælke ${bjaelke4}`)
    tjek('15 coach: og 1 på ikonet', ikonTal(k4) === 1, `kald ${JSON.stringify(k4)}`)
    await page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last().getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
    const raekke2 = indbakke.locator('li').filter({ hasText: NY }).first()
    if (await raekke2.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)) {
      await raekke2.locator('button').first().click()
      await page.locator('textarea[aria-label="Din besked"]').filter({ visible: true }).first().waitFor({ timeout: 25000 })
      await ventPaa(page, async () => (await navTal(page)) === 0 && ikonTal(await kald(page)) === 0, 15000)
    }
    const bjaelke5 = await navTal(page), k5 = await kald(page)
    tjek('16 coach: den nye note åbnet giver 0 på bjælken og ikonet', bjaelke5 === 0 && ikonTal(k5) === 0, `bjælke ${bjaelke5} kald ${JSON.stringify(k5)}`)
    tjek('17 coach: ingen sidefejl', fejl.length === 0, fejl.join('; '))
    await ctx.close()
  }
  const fejlede = trin.filter(t => !t.ok)
  assert.equal(fejlede.length, 0, `FAIL: ${fejlede.map(t => t.navn).join(', ')}`)
  console.log('coachdag-4255: PASS')
} catch (error) {
  console.error(error); process.exitCode = 1
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
