// ORDRE 4270 (Marc 12. dec.: coach- og feedbacksiden udvikles; Marc 28. nov.: gør Entropi Coaching bedre): atletens uge i
// coachens profil ende til ende. Atleten logger to pas (ét med note) og to kostdage på to dage; coachen åbner atletens profil
// fra Forsiden og ser ugens pas som lavet, kostdagene og noterne med dato og svarer på noten derfra. Hvert trin PASS/FAIL.
// Mock, syntetisk "Atlet W", 390x844. Dag 1 køres med browserens ur sat en dag tilbage (Playwright clock), så kostdagen og
// passet får atletens egen dato. Skabelon: coachsamtale-profil-4265.
// Koersel: E2E_VITE_PORT=5670 E2E_MOCK_PORT=8970 VITE_SUPABASE_URL=http://127.0.0.1:8970 node e2e/coach-uge-4270.spec.mjs [billedmappe]
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, ATHLETE_USER, ATHLETE_ID, SESSION_ID, WEEK_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const NOTE = 'Hoften strammede i tredje sæt'
const SVAR = 'Tak for noten. Vi tager det roligt næste pas.'
const PAS2 = '42700000-0000-4000-8000-000000000002'
const kbhDag = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(d)
const ugedag = d => (new Date(kbhDag(d) + 'T12:00:00Z').getUTCDay() + 6) % 7
// Dag 1 er i går og dag 2 i dag; er det mandag, er dag 1 i dag og dag 2 i morgen (begge i samme uge).
const nu = new Date()
const mandag = ugedag(nu) === 0
const DAG1 = new Date(nu.getTime() + (mandag ? 0 : -86400000)), DAG2 = new Date(DAG1.getTime() + 86400000)
const data = kostSeed()
const NAVN = data.tables.athletes.find(a => a.id === ATHLETE_ID).name
const pas1 = data.tables.sessions.find(s => s.id === SESSION_ID)
Object.assign(pas1, { title: 'Dag 2 · Squat', session_order: 2, weekday: ugedag(DAG2), athlete_rating: null, athlete_comment: null })
data.tables.sessions.push({ id: PAS2, week_id: WEEK_ID, title: 'Dag 1 · Bænk', session_order: 1, weekday: ugedag(DAG1), athlete_rating: null, athlete_comment: null })
data.tables.exercises.push({ id: '42700000-0000-4000-8000-000000000012', session_id: PAS2, name: 'Bænkpres', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 60 })
data.tables.coach_push_v1 = []; data.tables.coach_push_enheder_v1 = []
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const noter = () => mock.table('messages').filter(m => m.sender_role === 'athlete' && String(m.content).includes(NOTE))
const kostDage = () => [...new Set(mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID).map(r => r.date))].sort()
const lavet = id => mock.table('exercise_logs').some(l => mock.table('exercises').some(e => e.id === l.exercise_id && e.session_id === id))

const trin = []
const tjek = (navn, ok, detalje = '') => { trin.push({ navn, ok: !!ok, detalje }); console.log(`${ok ? 'PASS' : 'FAIL'} ${navn}${detalje ? ' | ' + detalje : ''}`) }
const ventPaa = async (page, test, ms = 15000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await test()) return true; await page.waitForTimeout(250) } return false }

async function login(user, { enkel = false, ur = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Copenhagen' })
  if (ur) await ctx.clock.install({ time: ur })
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

// Atletens dag: passet i Enkel visning (med note, hvis note er givet) og frokosten som planlagt i Kost.
async function atletDag(dag, pasId, note, nr) {
  const ur = kbhDag(dag) === kbhDag(nu) ? null : new Date(kbhDag(dag) + 'T10:00:00+01:00')
  const { ctx, page, fejl } = await login(ATHLETE_USER, { enkel: true, ur })
  const kort = page.locator(`[data-enkel-pas="${pasId}"]`)
  await kort.waitFor({ state: 'visible', timeout: 25000 })
  await kort.locator('[data-enkel-pas-lavet]').first().click()
  const ja = kort.locator('[data-enkel-bekraeft-ja]')
  if (await ja.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await ja.click()
  await ventPaa(page, async () => lavet(pasId), 15000)
  if (note) {
    await page.waitForTimeout(10500)
    const linje = kort.locator('[data-enkel-vurdering]')
    await linje.waitFor({ state: 'visible', timeout: 15000 })
    await linje.locator('[data-enkel-vurdering-note]').fill(note)
    await linje.locator('[data-enkel-vurdering-tal="4"]').click()
    await linje.locator('[data-enkel-vurdering-gemt]').waitFor({ state: 'visible' })
    await ventPaa(page, async () => noter().length > 0)
  }
  await billede(page, `atlet-${nr}a-pas-lavet`)
  tjek(`${nr}a atlet dag ${nr}: passet er logget som lavet`, lavet(pasId))
  // Kost: frokosten spist som planlagt.
  const foer = kostDage().length
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 20000 })
  await kost.getByRole('button', { name: 'Frokost: spist som planlagt' }).click({ timeout: 15000 })
  await ventPaa(page, async () => kostDage().length > foer)
  await page.waitForTimeout(1000)
  await billede(page, `atlet-${nr}b-kostdag`)
  tjek(`${nr}b atlet dag ${nr}: kostdagen ${kbhDag(dag)} er logget`, kostDage().includes(kbhDag(dag)), JSON.stringify(kostDage()))
  tjek(`${nr}c atlet dag ${nr}: ingen sidefejl`, fejl.length === 0, fejl.join('; '))
  await ctx.close()
}

const synlig = page => page.evaluate(() => document.querySelector('main')?.innerText || document.body.innerText)

try {
  await atletDag(DAG1, PAS2, null, 1)
  await atletDag(DAG2, SESSION_ID, NOTE, 2)
  tjek('3 atlet: noten er sendt til coachen som én besked', noter().length === 1, `beskeder ${noter().length}`)

  const urCoach = kbhDag(DAG2) === kbhDag(nu) ? null : new Date(kbhDag(DAG2) + 'T18:00:00+01:00')
  const { ctx, page, fejl } = await login(COACH_USER, { ur: urCoach })
  const atlet = page.locator(`[data-u11-atlet="${ATHLETE_ID}"]`).first()
  await atlet.waitFor({ state: 'visible', timeout: 25000 })
  await atlet.click()
  await page.waitForTimeout(2500)
  const dato = d => new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'Europe/Copenhagen' }).format(d)
  // Programfanen er profilens første side: begge pas står som logget, og noten står under passet med dato.
  const raekke = titel => page.locator('[role="heading"]').filter({ hasText: titel }).filter({ visible: true }).first()
  await raekke('Dag 2 · Squat').waitFor({ timeout: 25000 })
  await ventPaa(page, async () => /logget/i.test(await raekke('Dag 1 · Bænk').innerText()) && /logget/i.test(await raekke('Dag 2 · Squat').innerText()), 15000)
  const r1 = await raekke('Dag 1 · Bænk').innerText(), r2 = await raekke('Dag 2 · Squat').innerText()
  tjek('4 coach: Programfanen viser begge ugens pas som logget', /✓ logget/i.test(r1) && /✓ logget/i.test(r2), `${r1.replace(/\s+/g, ' ')} | ${r2.replace(/\s+/g, ' ')}`)
  const noteLinje = page.locator('[data-pas-note-4270]').filter({ hasText: NOTE }).filter({ visible: true })
  const noteTekst = await noteLinje.first().waitFor({ timeout: 8000 }).then(() => noteLinje.first().innerText(), () => '')
  await (noteTekst ? noteLinje.first() : raekke('Dag 2 · Squat')).evaluate(el => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(400)
  await billede(page, 'coach-1-program-pas-lavet-note')
  tjek('5 coach: noten står under passet i Programfanen med dato og vurdering', noteTekst.includes(dato(DAG2)) && noteTekst.includes('4 af 5'), noteTekst || 'ingen linje')

  // Kost & mål: begge kostdage står som logget.
  await page.locator('button:not(nav button)').filter({ hasText: /Kost & mål/ }).filter({ visible: true }).first().click()
  await page.getByText('Kostlog mod planen').first().waitFor({ timeout: 20000 })
  await page.waitForTimeout(1500)
  const kostTekst = (await synlig(page)).split('Kostlog mod planen')[1] || ''
  const dagLinje = d => { const i = kostTekst.indexOf(dato(d)); return i < 0 ? '' : kostTekst.slice(i, i + 120) }
  const kostOk = [DAG1, DAG2].every(d => /Frokost[^\n]*Som planlagt/.test(dagLinje(d)))
  await page.getByText('Kostlog mod planen').first().scrollIntoViewIfNeeded()
  await billede(page, 'coach-2-kostdage')
  tjek('6 coach: Kost & mål viser begge kostdage som logget', kostOk, [DAG1, DAG2].map(d => dagLinje(d).replace(/\s+/g, ' ').slice(0, 80)).join(' | '))
  const loggede = await page.getByText(/\(2 loggede dage\)/).count()
  tjek('7 coach: Kost & mål tæller 2 loggede dage', loggede > 0, `fundet ${loggede}`)

  // Mere, Log: pasene under deres dato og noten under Dag 2.
  await page.getByRole('button', { name: /Mere/ }).filter({ visible: true }).first().click()
  await page.getByRole('button', { name: /^\W*Log/ }).filter({ visible: true }).first().click()
  await page.getByText(NOTE).filter({ visible: true }).first().waitFor({ timeout: 20000 })
  const logTekst = (await synlig(page)).toLowerCase()
  const logDato = d => `${dato(d).replace(/\.$/, '')} ${kbhDag(d).slice(0, 4)}`.toLowerCase()
  const i1 = logTekst.indexOf(logDato(DAG1)), i2 = logTekst.indexOf(logDato(DAG2))
  const blok2 = logTekst.slice(i2, i1 > i2 ? i1 : undefined), blok1 = logTekst.slice(i1, i2 > i1 ? i2 : undefined)
  await page.getByText(NOTE).filter({ visible: true }).first().evaluate(el => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(400)
  await billede(page, 'coach-log')
  tjek('8 coach: Log viser begge pas under deres dato og noten ved Dag 2', i1 >= 0 && i2 >= 0 && blok2.includes('dag 2 · squat') && blok2.includes(NOTE.toLowerCase()) && blok1.includes('dag 1 · bænk') && !blok1.includes(NOTE.toLowerCase()),
    `${logDato(DAG1)} ${i1}, ${logDato(DAG2)} ${i2}`)

  // Beskeder: noten med navn, svar derfra.
  await page.locator('button:not(nav button)').filter({ hasText: /^(💬)?\s*Beskeder/ }).filter({ visible: true }).first().click()
  const felt = page.locator('textarea[aria-label="Din besked"]').filter({ visible: true }).first()
  await felt.waitFor({ timeout: 25000 })
  const noteISamtale = await page.getByText(NOTE).filter({ visible: true }).first().waitFor({ timeout: 15000 }).then(() => true, () => false)
  const navnSynlig = await page.getByRole('button', { name: new RegExp(`^${NAVN} · `) }).filter({ visible: true }).count()
  tjek('9 coach: Beskeder viser noten med atletens navn', noteISamtale && navnSynlig > 0, `navn ${navnSynlig}`)
  await felt.fill(SVAR)
  await page.getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).first().click()
  await ventPaa(page, async () => mock.table('messages').some(m => m.sender_role === 'coach' && m.content === SVAR))
  await page.getByText(SVAR).filter({ visible: true }).first().waitFor({ timeout: 15000 }).catch(() => {})
  await billede(page, 'coach-3-svar-fra-profil')
  tjek('10 coach: svaret er sendt fra profilen', mock.table('messages').some(m => m.sender_role === 'coach' && m.content === SVAR && m.athlete_id === ATHLETE_ID))
  await ventPaa(page, async () => noter().every(m => m.read_by_coach === true), 10000)
  tjek('11 coach: noten er markeret læst', noter().every(m => m.read_by_coach === true), JSON.stringify(noter().map(m => m.read_by_coach)))
  tjek('12 coach: ingen sidefejl', fejl.length === 0, fejl.join('; '))
  await ctx.close()
  const fejlede = trin.filter(t => !t.ok)
  assert.equal(fejlede.length, 0, `FAIL: ${fejlede.map(t => t.navn).join(', ')}`)
  console.log('coach-uge-4270: PASS')
} catch (error) {
  console.error(error); process.exitCode = 1
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
