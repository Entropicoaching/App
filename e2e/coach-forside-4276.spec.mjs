// ORDRE 4276 (Marc 12. dec.: coach- og feedbacksiden udvikles; Marc 15. dec.: hver oplysning ét sted, "det skal være iniativt"):
// coachens Forside ved 390 px viser uden rulning hvem der kræver noget i dag, og hver ting nås med ét tryk. Tre opdigtede atleter:
// Atlet Note har skrevet en pasnote, Atlet Stille har ikke logget i 3 dage, og Atlet Slut har ugen ved at løbe ud. Samme ting må ikke
// stå to steder på Forsiden. Mock, Chromium, fast tid lørdag 2026-11-28 kl. 9. Hvert trin PASS/FAIL.
// Koersel: E2E_VITE_PORT=5676 E2E_MOCK_PORT=8976 VITE_SUPABASE_URL=http://127.0.0.1:8976 node e2e/coach-forside-4276.spec.mjs [billedmappe]
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const FAST = Date.parse('2026-11-28T08:00:00Z')
const dag = n => new Date(FAST - n * 86400000).toISOString()
const NOTE = 'Note til Dag 1 · Squat (3 af 5): Ryggen var stram i sidste sæt'
// Note: pasnote fra i dag. Stille: seneste log for 3 dage siden. Slut: kun én uge (23. til 29. nov.), så programmet slutter om 1 dag.
const ATLETER = [
  { navn: 'Atlet Note', uger: ['2026-11-23', '2026-11-30'], log: 0, note: true },
  { navn: 'Atlet Stille', uger: ['2026-11-23', '2026-11-30'], log: 3 },
  { navn: 'Atlet Slut', uger: ['2026-11-23'], log: 0 }
]

export function seed() {
  const data = buildSeed({ now: new Date(FAST) }), t = data.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.messages = []; t.video_analyses = []
  ATLETER.forEach((a, i) => {
    const n = String(i + 1).padStart(12, '0')
    a.id = `42761111-1111-4111-8111-${n}`
    const userId = `42760000-0000-4000-8000-${n}`
    t.profiles.push({ id: userId, role: 'athlete', email: `f${i + 1}@e2e.test`, last_seen: null })
    t.athletes.push({ id: a.id, user_id: userId, name: a.navn, coach_id: COACH_USER.id, email: `f${i + 1}@e2e.test`, status: 'active',
      vacation_until: null, hidden: false, snooze_until: null, competition_date: null, onboarding_completed_at: '2026-09-01T08:00:00Z' })
    a.uger.forEach((start, w) => {
      const k = `${i + 1}${w + 1}`
      t.weeks.push({ id: `42762222-2222-4222-8222-0000000000${k}`, athlete_id: a.id, week_number: w + 1, block_name: 'Base', start_date: start })
      t.sessions.push({ id: `42763333-3333-4333-8333-0000000000${k}`, week_id: `42762222-2222-4222-8222-0000000000${k}`, title: 'Dag 1 · Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
      t.exercises.push({ id: `42764444-4444-4444-8444-0000000000${k}`, session_id: `42763333-3333-4333-8333-0000000000${k}`, name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 100 })
    })
    t.exercise_logs.push({ id: `42765555-5555-4555-8555-${n}`, exercise_id: `42764444-4444-4444-8444-0000000000${i + 1}1`, athlete_id: a.id, set_number: 1, weight: 100,
      reps_completed: 5, note: null, rpe_actual: 7, rpe_planned: null, skipped: false, logged_at: dag(a.log) })
    if (a.note) t.messages.push({ id: `42766666-6666-4666-8666-${n}`, athlete_id: a.id, sender_role: 'athlete', category: 'besked', content: NOTE,
      read_by_coach: false, read_by_athlete: true, created_at: new Date(FAST - 3600000).toISOString() })
  })
  return data
}

const trin = []
const tjek = (navn, ok, detalje = '') => { trin.push({ navn, ok: !!ok, detalje }); console.log(`${ok ? 'PASS' : 'FAIL'} ${navn}${detalje ? ' | ' + detalje : ''}`) }

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    await page.clock.setFixedTime(new Date(FAST))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const idag = page.locator('[data-coach-idag]')

    const forside = async () => {
      await idag.locator('[data-coach-action]').first().waitFor({ state: 'visible', timeout: 30000 })
      await page.waitForTimeout(2000)
      await page.evaluate(() => window.scrollTo(0, 0))
      // Alt synligt over folden: tekst fra elementer hvis top ligger i skærmen (uden rulning).
      return page.evaluate(() => {
        const vh = window.innerHeight
        const raekker = [...document.querySelectorAll('[data-coach-idag] [data-coach-action]')].map(el => {
          const r = el.getBoundingClientRect()
          return { tekst: el.innerText.replace(/\s+/g, ' ').trim(), top: Math.round(r.top), bund: Math.round(r.bottom), synlig: r.bottom <= vh && r.top >= 0 && r.height > 0 }
        })
        // Hele Forsidens synlige tekst (folder lukket, som coachen ser den), uden bundmenuen.
        const nav = document.querySelector('nav')?.innerText || ''
        return { vh, scrollY: window.scrollY, raekker, tekst: document.body.innerText.replace(nav, '') }
      })
    }

    const f = await forside()
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/coach-forside-390.png` })
    console.log('rækker:', JSON.stringify(f.raekker))
    const grund = { 'Atlet Note': /ulæst besked|Note til|Ryggen/i, 'Atlet Stille': /Ingen log i 3 dage/, 'Atlet Slut': /Programmet slutter om 1 dag/ }
    for (const a of ATLETER) {
      const r = f.raekker.find(x => x.tekst.includes(a.navn))
      tjek(`1 ${a.navn}: står i Kræver dig i dag med grunden, uden rulning`, r && r.synlig && grund[a.navn].test(r.tekst), r ? `${r.tekst} | top ${r.top} bund ${r.bund}` : 'ingen række')
    }
    // Ordre 4280: notens række siger hvilket pas noten hører til, på én linje ved 390 px.
    const notePas = await idag.locator('[data-coach-note-pas]').first().evaluate(el => {
      const l = el, r = l.getBoundingClientRect()
      return { tekst: el.innerText.replace(/\s+/g, ' ').trim(), hoejde: Math.round(r.height), linjehoejde: parseFloat(getComputedStyle(l).lineHeight) || 20, bredde: Math.round(r.right) }
    }).catch(() => null)
    tjek('1b Atlet Note: rækken siger hvilket pas ("Note til Dag 1 · Squat"), på én linje', notePas && /Note til Dag 1 · Squat/.test(notePas.tekst) && notePas.hoejde <= notePas.linjehoejde * 1.5 && notePas.bredde <= 390, JSON.stringify(notePas))
    // Samme ting ét sted: hver grund må kun stå én gang i hele Forsidens tekst.
    const antal = (tekst, re) => (tekst.match(new RegExp(re.source, 'gi')) || []).length
    const gentagelser = [
      ['ulæst besked', /\d+\s+ulæste?\s+(?:teknik)?besked(?:er)?/],
      ['pasnotens tekst', /Ryggen var stram/],
      ['ingen log', /Ingen log i \d+ dage?/],
      ['programslut', /Programmet slutter/]
    ].map(([navn, re]) => [navn, antal(f.tekst, re)])
    tjek('2 Forsiden: hver grund står kun ét sted', gentagelser.every(([, n]) => n <= 1), JSON.stringify(gentagelser))
    tjek('3 Forsiden: ingen sidefejl', fejl.length === 0, fejl.join('; '))

    // Ét tryk på hver række fører til tingen.
    const tryk = async navn => {
      await page.goto(APP_URL); await forside()
      await idag.locator('[data-coach-action]').filter({ hasText: navn }).first().click()
      await page.waitForTimeout(2500)
      return page.evaluate(() => document.body.innerText)
    }
    const t1 = await tryk('Atlet Note')
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/coach-tryk-note.png` })
    tjek('4 ét tryk på Atlet Note viser pasnoten', /Ryggen var stram i sidste sæt/.test(t1), t1.replace(/\s+/g, ' ').split('Supportoplysninger').pop().slice(0, 140))
    const t2 = await tryk('Atlet Stille')
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/coach-tryk-stille.png` })
    tjek('5 ét tryk på Atlet Stille åbner atletens log', t2.includes('Atlet Stille') && /Træningslog/i.test(t2) && /25\. nov/i.test(t2), t2.replace(/\s+/g, ' ').split('Supportoplysninger').pop().slice(0, 140))
    const t3 = await tryk('Atlet Slut')
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/coach-tryk-slut.png` })
    tjek('6 ét tryk på Atlet Slut åbner atletens program', t3.includes('Atlet Slut') && /Dag 1 · Squat/.test(t3) && !/Træningslog/i.test(t3), t3.replace(/\s+/g, ' ').split('Supportoplysninger').pop().slice(0, 140))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  const fejlede = trin.filter(t => !t.ok)
  console.log(`${trin.length - fejlede.length} af ${trin.length} PASS`)
  process.exitCode = fejlede.length ? 1 : 0
}

if (process.argv[1] && process.argv[1].endsWith('coach-forside-4276.spec.mjs')) await main()
