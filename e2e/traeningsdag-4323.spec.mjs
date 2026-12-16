// ORDRE 4323: atletens træningsdag ende til ende på main ved 390 × 844 (mock, opdigtet løfter, syntetiske data).
// Marc 15. dec.: træning har "for meget i toppen så man skal scrolle ned for at trykke godkendt", og man skal kunne
// "klikke en helt øvelse af på en gang". 4234, 4299, 4300, 4307 og 4320 rettede dele hver for sig; her går hele dagen igennem.
// Del 1 (fuld visning): Hjem viser dagens pas, passet åbnes, sæt 1 godkendes uden scroll, "Alle sæt klaret" fortrydes inden
// 10 s og logges igen, passet afsluttes, og ugetallet på Hjem stemmer med de klarede pas.
// Del 2 (enkel visning, samme data): top set-linjen på Hjem og i Program viser samme tal som passets ændringslinje.
// Kør: E2E_VITE_PORT=5323 E2E_MOCK_PORT=8323 VITE_SUPABASE_URL=http://127.0.0.1:8323 node e2e/traeningsdag-4323.spec.mjs
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, SESSION_ID, WEEK_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })

let fejl = 0
const vent = async (f, ms = 20000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const dageSiden = d => new Date(Date.now() - d * 86400000).toISOString()

const BAENK = 'e4323000-0000-4000-8000-000000000010'
const PAS2 = 'e4323000-0000-4000-8000-0000000000a2'
const HIST = 'e4323000-0000-4000-8000-000000000077'

function seed() {
  const s = buildSeed(); s.tables.exercise_logs = []
  s.tables.sessions[0].title = 'Dag 1 · Squat og bænk'
  // Squat fra fixtures: 4 sæt × 4-6, RPE 8, 80 kg. Bænkpres 3 × 5 med 60 kg.
  s.tables.exercises.push({ id: BAENK, session_id: SESSION_ID, name: 'Bænkpres', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 2, recommended_weight: 60 })
  // Ugens andet pas ligger en anden dag, så ugetallet har noget at tælle mod.
  const w = s.tables.sessions[0].weekday
  s.tables.sessions.push({ id: PAS2, week_id: WEEK_ID, title: 'Dag 2 · Dødløft', session_order: 2, weekday: w < 6 ? w + 1 : w - 1, athlete_rating: null, athlete_comment: null })
  s.tables.exercises.push({ id: 'e4323000-0000-4000-8000-000000000020', session_id: PAS2, name: 'Dødløft', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 100 })
  // Tidligere ugers squat ligger på en øvelse fra et gammelt pas (andet id), som i produktionen: 75 × 4 og 77,5 × 4.
  s.tables.exercises.push({ id: HIST, session_id: 'e4323000-0000-4000-8000-0000000000aa', name: 'Squat', sets: 3, reps: '4', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 77.5 })
  const hist = (n, kg, reps, dage) => ({ id: `e4323000-0000-4000-8000-0000000007${n}`, exercise_id: HIST, athlete_id: ATHLETE_ID, set_number: 1,
    weight: kg, reps_completed: reps, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: dageSiden(dage) })
  s.tables.exercise_logs.push(hist(11, 75, 4, 15), hist(12, 77.5, 4, 8))
  return s
}

async function logInd(browser, enkel) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(({ id, enkel }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, enkel })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}

// Synlig uden scroll og ikke dækket af noget andet.
const iSyne = loc => loc.evaluate(el => { const r = el.getBoundingClientRect()
  if (!(r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight)) return false
  const ram = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!ram && (ram === el || el.contains(ram)) })
const logs = (mock, id) => mock.table('exercise_logs').filter(r => r.exercise_id === id).sort((a, b) => a.set_number - b.set_number)
const ugeTal = async page => ((await page.locator('[data-week-sessions]').first().textContent().catch(() => '')) || '').match(/Ugen: (\d+) af (\d+) pas/)

const vite = await startVite(); const browser = await launchBrowser()
let aendring = ''
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  try {
    // Del 1: fuld visning.
    {
      const { ctx, page, sidefejl } = await logInd(browser, false)
      try {
        const kort = page.locator('section[data-u9-pas]').first()
        await kort.waitFor({ state: 'visible', timeout: 30000 })
        await page.waitForTimeout(800)
        const kortTekst = (await kort.textContent()) || ''
        kraev(/Dagens pas/.test(kortTekst) && /Dag 1 · Squat og bænk/.test(kortTekst), `Hjem viser dagens pas (${kortTekst.slice(0, 80)})`)
        const foer = await ugeTal(page)
        kraev(foer && foer[1] === '0' && foer[2] === '2', `Hjem: Ugen 0 af 2 pas før passet (${foer?.[0]})`)
        await page.screenshot({ path: join(DIR, '1-hjem-dagens-pas-390.png'), fullPage: false })

        await page.locator('button[data-pas-start]').first().click()
        await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 20000 })
        const dialog = page.locator('dialog[aria-label="Dagens pas"]')
        await dialog.evaluate(d => { d.scrollTop = 0 })
        await page.waitForTimeout(300)
        const godkend = page.locator('form[aria-label="Registrer sæt"] button.approve')
        kraev(await iSyne(godkend), 'sæt 1: godkend ses uden scroll')
        kraev(await iSyne(page.getByText('Sæt 1 af 4', { exact: true })), 'sæt 1: "Sæt 1 af 4" ses uden scroll')
        const felter = {}
        for (const [n, sel] of [['kg', '[data-field="weight"]'], ['reps', '[data-field="reps"]'], ['rpe8', '[data-step="rpe-8"]']]) {
          const l = page.locator(sel).first(); felter[n] = { synlig: await l.isVisible().catch(() => false) && await iSyne(l), vaerdi: await l.inputValue().catch(() => null) }
        }
        console.log('MAAL sæt 1 felter ved scrollTop 0:', JSON.stringify(felter))
        await page.screenshot({ path: join(DIR, '2-saet1-uden-scroll-390.png'), fullPage: false })
        // Planens tal står allerede i felterne: sæt 1 godkendes med ét tryk, uden at passet rulles.
        kraev(felter.kg.vaerdi === '80' && felter.reps.vaerdi === '4', `sæt 1 har planens 80 kg × 4 udfyldt (${felter.kg.vaerdi} × ${felter.reps.vaerdi})`)
        await godkend.tap()
        kraev(await dialog.evaluate(d => d.scrollTop === 0), 'sæt 1 godkendt uden at passet er rullet')
        await page.getByText('Sæt 2 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
        kraev(await vent(() => logs(mock, EXERCISE_ID).length === 1, 10000), 'sæt 1 er gemt')
        const linje = page.locator('[data-top-set-aendring]')
        const harLinje = await linje.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)
        aendring = harLinje ? ((await linje.textContent()) || '') : ''
        kraev(/^Top set 80 kg × 4: \+2,5 kg/.test(aendring), `passet: top set-ændringen mod sidst (${aendring})`)

        // "Alle sæt klaret" på squat: fortryd inden 10 s, så intet gemmes; derefter igen.
        const alle = page.locator('[data-alle-saet-klaret]')
        kraev(await alle.isVisible().catch(() => false), '"Alle sæt klaret" står ved øvelsen')
        await alle.tap()
        await page.locator('[data-alle-saet-besked]').waitFor({ state: 'visible', timeout: 5000 })
        await page.screenshot({ path: join(DIR, '3-alle-saet-fortryd-390.png'), fullPage: false })
        await page.locator('[data-alle-saet-fortryd]').tap()
        await page.waitForTimeout(11000)
        kraev(logs(mock, EXERCISE_ID).length === 1, 'fortryd: intet nyt sæt efter 11 s')
        kraev(await page.getByText('Sæt 2 af 4', { exact: true }).isVisible(), 'fortryd: passet står stadig på sæt 2')
        await alle.tap()
        await page.getByText('Sæt 1 af 3', { exact: true }).waitFor({ state: 'visible', timeout: 25000 })
        const sq = logs(mock, EXERCISE_ID)
        kraev(sq.length === 4 && sq.slice(1).every(r => Number(r.weight) === 80 && Number(r.reps_completed) === 4),
          `squat: 4 sæt, sæt 2-4 med planens 80 kg × 4 (${JSON.stringify(sq.map(r => [r.set_number, r.weight, r.reps_completed]))})`)

        // Bænkpres klares med ét tryk, og passet afsluttes med en vurdering.
        await page.locator('[data-alle-saet-klaret]').tap()
        kraev(await vent(() => logs(mock, BAENK).length === 3, 25000), 'bænkpres: 3 sæt gemt')
        const opsum = page.getByText('Opsummering af passet')
        // Efter sidste sæt går passet selv til opsummeringen; "Afslut pas" trykkes kun, hvis den ikke kommer.
        if (!(await opsum.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false))) {
          await page.getByRole('button', { name: /^Afslut pas$/ }).tap({ timeout: 5000 }).catch(() => {})
        }
        kraev(await opsum.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false), 'passet afsluttes med opsummering')
        const rating = page.locator('section[data-session-rating] button[data-rating="4"]')
        if (await rating.isVisible().catch(() => false)) {
          await rating.tap()
          kraev(await vent(() => mock.table('sessions').find(r => r.id === SESSION_ID)?.athlete_rating === 4, 10000), 'vurderingen 4 er gemt på passet')
        }
        await page.screenshot({ path: join(DIR, '4-opsummering-390.png'), fullPage: false })
        console.log('MAAL opsummering:', ((await page.locator('section[data-session-summary]').textContent().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 300))

        // Tilbage til Hjem: ugetallet tæller passet én gang.
        await page.keyboard.press('Escape')
        await page.waitForTimeout(500)
        if (await dialog.isVisible().catch(() => false)) {
          const luk = dialog.getByRole('button', { name: /Luk|Tilbage|Færdig/ }).first()
          if (await luk.isVisible().catch(() => false)) await luk.tap()
        }
        await page.waitForTimeout(800)
        kraev(await vent(async () => { const m = await ugeTal(page); return !!m && m[1] === '1' && m[2] === '2' }, 15000), `Hjem: Ugen 1 af 2 pas efter passet (${(await ugeTal(page))?.[0]})`)
        console.log('MAAL Hjem efter:', ((await page.locator('main[data-entropi2-home]').first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 400))
        await page.screenshot({ path: join(DIR, '5-hjem-efter-390.png'), fullPage: false })
        kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'fuld visning: ingen sidelæns rulning')
        kraev(sidefejl.length === 0, `fuld visning: ingen sidefejl ${sidefejl.join(' | ')}`)
      } finally { await ctx.close() }
    }

    // Del 2: enkel visning på samme data. Top set står ét sted pr. fane og med samme tal som passets ændringslinje.
    {
      const { ctx, page, sidefejl } = await logInd(browser, true)
      try {
        const hjem = page.locator(`[data-enkel-visning] [data-enkel-fremgang-top="${EXERCISE_ID}"] summary`)
        const kom = await hjem.first().waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false)
        const hjemTekst = kom ? ((await hjem.first().textContent()) || '') : ''
        kraev(kom && /Sidst 80 kg × 4/.test(hjemTekst) && /\+2,5 kg/.test(hjemTekst), `Hjem: top set-linjen viser dagens 80 kg × 4 og +2,5 kg (${hjemTekst})`)
        kraev(await hjem.count() === 1, `Hjem: top set-linjen står ét sted (${await hjem.count()})`)
        await page.screenshot({ path: join(DIR, '6-enkel-hjem-top-set-390.png'), fullPage: false })
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.getByRole('button', { name: /^Program$/ }).first().click({ timeout: 25000 })
        const prog = page.locator('[data-enkel-visning]').filter({ has: page.locator('h2', { hasText: 'Ugens program' }) }).first()
        await prog.waitFor({ state: 'visible', timeout: 20000 })
        const pl = prog.locator(`[data-enkel-fremgang-top="${EXERCISE_ID}"] summary`)
        const progKom = await pl.first().waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
        const progTekst = progKom ? ((await pl.first().textContent()) || '') : ''
        kraev(progKom, 'Program: top set-linjen står ved squat')
        kraev(progKom && progTekst === hjemTekst, `Program: samme tal som Hjem (Program "${progTekst}", Hjem "${hjemTekst}")`)
        if (progKom) await pl.first().evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 200))
        await page.waitForTimeout(300)
        await page.screenshot({ path: join(DIR, '7-enkel-program-top-set-390.png'), fullPage: false })
        kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'enkel visning: ingen sidelæns rulning')
        kraev(sidefejl.length === 0, `enkel visning: ingen sidefejl ${sidefejl.join(' | ')}`)
      } finally { await ctx.close() }
    }
    console.log('MAAL passets ændringslinje:', aendring)
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: træningsdagen ende til ende 4323')
