// ORDRE 4272: næste uge fra udkast til atletens skærm i mocken ved 390 px. Coachen trykker "Generér næste uge",
// ændrer kg på én øvelse (Bænkpres 55 -> 57,5) og sender med ét tryk (4277: Godkend og send); atleten logger ind og ser næste uge med 57,5 kg;
// coachen ser ugen som sendt. Kun syntetiske data (Testatlet fra fixtures).
// Kør: node e2e/naeste-uge-sendt-4272.spec.mjs [mappe til skærmbilleder]
import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'

process.env.E2E_VITE_PORT ||= '5272'
process.env.E2E_MOCK_PORT ||= '8272'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { ATHLETE_ID, ATHLETE_USER, COACH_USER, SESSION_ID, WEEK_ID, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const UD = process.argv[2] || join(process.cwd(), 'e2e', 'ud-4272'); mkdirSync(UD, { recursive: true })
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const tekst = async p => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const billede = async (p, navn) => { await p.waitForTimeout(400); await p.screenshot({ path: join(UD, `${navn}.png`) }); writeFileSync(join(UD, `${navn}.txt`), await tekst(p)) }

const s = buildSeed()
const PAS2 = 'e4272000-0000-4000-8000-000000000002'
s.tables.sessions = [{ ...s.tables.sessions[0], title: 'Dag 1 Squat', weekday: 0 },
  { id: PAS2, week_id: WEEK_ID, title: 'Dag 2 Bænk', session_order: 2, weekday: 3, athlete_rating: null, athlete_comment: null }]
s.tables.exercises = [
  { ...s.tables.exercises[0], sets: 4, reps: '5', recommended_weight: 80 },
  { id: 'e4272000-0000-4000-8000-000000000012', session_id: PAS2, name: 'Bænkpres', sets: 4, reps: '6', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 55 },
]
// Squat føltes let (RPE 6,5 mod plan 8): udkastet lægger 2,5 kg på. Bænkpres ændrer coachen selv.
s.tables.exercise_logs = [1, 2, 3].map(i => ({ id: `e4272000-0000-4000-8000-00000000010${i}`, exercise_id: s.tables.exercises[0].id, athlete_id: ATHLETE_ID,
  set_number: i, weight: 80, reps_completed: 5, note: null, rpe_actual: 6.5, rpe_planned: 8, skipped: false, logged_at: new Date().toISOString() }))

const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(); const browser = await launchBrowser()
const logInd = async (page, bruger) => {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
try {
  // Trin 1: coachen genererer udkastet
  const cctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const coach = await cctx.newPage(); coach.setDefaultTimeout(20000)
  const sideFejl = []; coach.on('pageerror', e => sideFejl.push(e.message))
  await logInd(coach, COACH_USER)
  await coach.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
  await coach.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click()
  const knap = coach.getByRole('button', { name: /Generér næste uge/ })
  await knap.waitFor({ timeout: 40000 }); await knap.click()
  await coach.locator('[data-udkast-dage="4197"]').waitFor()
  kraev(/Bænkpres: 4 × 6 · 55 kg/.test(await coach.locator('[data-udkast-dage="4197"]').innerText()), 'udkastet viser Bænkpres 55 kg')
  await coach.getByRole('status').filter({ hasText: /Udkast: uge 2/ }).evaluate(el => el.scrollIntoView({ block: 'start' }))
  await billede(coach, '1-coach-udkast')

  // Trin 2: coachen ændrer kg på Bænkpres og sender
  const kg = coach.getByLabel('Vægt (kg)').nth(1)
  await kg.scrollIntoViewIfNeeded(); await kg.fill('57.5')
  const begrund = coach.getByLabel('Begrundelse for ændringen: Bænkpres')
  if (await begrund.count()) await begrund.fill('Bænk gik let sidste uge')
  // Squat fik +2,5 kg af udkastet; coachen vælger 85 kg, så den automatiske note må ikke følge med.
  await coach.getByLabel('Vægt (kg)').nth(0).fill('85')
  const begrundSquat = coach.getByLabel('Begrundelse for ændringen: Squat')
  if (await begrundSquat.count()) await begrundSquat.fill('Squat kan tåle mere')
  // Ordre 4277: ingen ekstra godkend-tryk; ét tryk "Godkend og send" efter kg-ændring.
  kraev(await coach.getByRole('button', { name: 'Godkend progressionstilstand' }).count() === 0, 'der er intet ekstra godkend-tryk')
  kraev(/Bænkpres: 4 × 6 · 57,5 kg/.test(await coach.locator('[data-udkast-dage="4197"]').innerText()), 'udkastet viser den ændrede kg (57,5)')
  const send = coach.getByRole('button', { name: /Godkend og send|Send til atleten|Udfyld planlagt uge/ })
  await send.scrollIntoViewIfNeeded()
  await coach.waitForFunction(() => [...document.querySelectorAll('button')].some(b => /Godkend og send|Send til atleten|Udfyld planlagt uge/.test(b.textContent) && !b.disabled), null, { timeout: 10000 }).catch(() => {})
  await billede(coach, '2-coach-aendret-kg')
  kraev(await send.isEnabled(), 'Send er aktiv efter ændring')
  kraev(/godkend og send/i.test(await send.innerText()), 'knappen hedder "Godkend og send" efter kg-ændring')
  kraev(!/gemmer ugen/.test(await tekst(coach)), 'panelet siger ikke "gemmer ugen"')
  await send.click()
  kraev(await coach.getByText('Ugen er gemt til atleten').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'coachen får besked om, at ugen er sendt')
  await coach.waitForTimeout(1000)
  const uge2 = mock.table('weeks').find(w => w.athlete_id === ATHLETE_ID && w.week_number === 2)
  kraev(!!uge2, 'uge 2 er gemt')
  const baenk = uge2 && mock.table('exercises').find(e => e.name === 'Bænkpres' && mock.table('sessions').some(x => x.id === e.session_id && x.week_id === uge2.id))
  kraev(baenk?.recommended_weight === 57.5, `uge 2 har Bænkpres 57,5 kg i tabellen (${baenk?.recommended_weight})`)
  await billede(coach, '3-coach-sendt')
  const ct = await tekst(coach)
  kraev(/uge 2 \d+\. [a-zæøå]+\.? –/i.test(ct), 'coachen ser uge 2 i listen')
  kraev(!/UDKAST uge 2|SKAL reviewes/i.test(ct), 'den sendte uge står ikke som udkast hos coachen')

  // Trin 3: atleten logger ind og ser næste uge med den ændrede kg
  const actx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const atlet = await actx.newPage(); atlet.setDefaultTimeout(20000)
  atlet.on('pageerror', e => sideFejl.push(e.message))
  await atlet.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await logInd(atlet, ATHLETE_USER)
  const seUgen = atlet.getByText('Se ugen', { exact: false }).first()
  await seUgen.waitFor({ timeout: 40000 })
  await billede(atlet, '4-atlet-hjem')
  await seUgen.click()
  await atlet.getByText(/Uge 2 · /).first().waitFor({ timeout: 20000 })
  const dag2 = atlet.getByRole('button', { name: /Dag 2 Bænk/ }).last()
  await dag2.click()
  await atlet.getByText('Bænkpres').first().waitFor({ timeout: 20000 })
  await atlet.getByText('Bænkpres').first().scrollIntoViewIfNeeded()
  await billede(atlet, '5-atlet-naeste-uge')
  writeFileSync(join(UD, '5-atlet-knapper.txt'), JSON.stringify(await atlet.getByRole('button').evaluateAll(els => els.filter(e => e.offsetParent).map(e => (e.innerText || e.getAttribute('aria-label') || '').trim()))))
  const at = await tekst(atlet)
  kraev(/Uge 2 · /.test(at), 'atleten står på uge 2')
  kraev(/Bænkpres.{0,80}57[,.]5/.test(at), 'atleten ser Bænkpres med 57,5 kg')
  kraev(!/UDKAST|SKAL reviewes/i.test(at), 'atleten ser ingen udkastnote')
  const squat = mock.table('exercises').find(e => e.name === 'Squat' && mock.table('sessions').some(x => x.id === e.session_id && x.week_id === uge2?.id))
  kraev(squat?.recommended_weight === 85, `uge 2 har Squat 85 kg (${squat?.recommended_weight})`)
  kraev(!/2\.5kg|RPE 6\.5/.test(squat?.note || ''), `Squat har ingen forældet +2,5 kg-note (${squat?.note})`)
  kraev(sideFejl.length === 0, `ingen sidefejl ${sideFejl.join(' | ')}`)
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
}
console.log(fejl ? `FEJL ${fejl}` : 'ALT OK')
process.exit(fejl ? 1 : 0)
