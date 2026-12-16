// ORDRE 4284 (Marc 12. dec.: coach- og feedbacksiden udvikles): coachens hele morgen ved 390 px, ende til ende i mocken.
// Tre opdigtede atleter som i 4276 (Atlet Note med ulæst pasnote, Atlet Stille uden log i 3 dage og med en ulæst besked,
// Atlet Slut hvis program slutter om 1 dag). Vej: Forside, Kræver dig i dag, Indbakke (læs, svar, fjern), atletens profil og
// Programfanen, Godkend og send. Hvert trin måler om coachen skal rulle for at handle, om samme ting står to gange, og om tal
// passer med listen. Mock, Chromium, fast tid lørdag 2026-11-28 kl. 9. Hvert trin PASS/FAIL.
// Koersel: E2E_VITE_PORT=5684 E2E_MOCK_PORT=8984 VITE_SUPABASE_URL=http://127.0.0.1:8984 node e2e/coach-morgen-4284.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5684'
process.env.E2E_MOCK_PORT ||= '8984'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { COACH_USER } = await import('./fixtures.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const { seed: seed4276 } = await import('./coach-forside-4276.spec.mjs')

const BILLEDER = process.argv[2] || null
const FAST = Date.parse('2026-11-28T08:00:00Z')
const STILLE_ID = '42761111-1111-4111-8111-000000000002'
const SLUT_ID = '42761111-1111-4111-8111-000000000003'
const BESKED_STILLE = 'Jeg er syg i weekenden, kan vi flytte pas 2?'
const SVAR = 'Tak for noten, vi tager let på squat næste gang.'

export function seed() {
  const data = seed4276()
  data.tables.messages.push({ id: '42846666-6666-4666-8666-000000000002', athlete_id: STILLE_ID, sender_role: 'athlete', category: 'besked',
    content: BESKED_STILLE, read_by_coach: false, read_by_athlete: true, created_at: new Date(FAST - 7200000).toISOString() })
  return data
}

const trin = []
const tjek = (navn, ok, detalje = '') => { trin.push({ navn, ok: !!ok, detalje }); console.log(`${ok ? 'PASS' : 'FAIL'} ${navn}${detalje ? ' | ' + detalje : ''}`) }
const kort = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 160)

async function main() {
  const mock = createMockSupabase(seed())
  mock.setClock(new Date(FAST).toISOString())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', hasTouch: true })
    await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    await page.clock.setFixedTime(new Date(FAST))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const idag = page.locator('[data-coach-idag]')
    const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
    const navTal = async () => {
      const t = await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().locator('span').allInnerTexts()
      const n = t.map(s => s.trim()).find(s => /^\d+$/.test(s))
      return n ? Number(n) : 0
    }
    // Synlig uden rulning: elementets bund ligger over bundmenuen.
    const iSkaermen = loc => loc.evaluate(el => {
      window.scrollTo(0, 0)
      const r = el.getBoundingClientRect(), navTop = Math.min(window.innerHeight, ...[...document.querySelectorAll('nav')].map(n => n.getBoundingClientRect().top).filter(t => t > window.innerHeight / 2))
      return { top: Math.round(r.top), bund: Math.round(r.bottom), navTop: Math.round(navTop), synlig: r.height > 0 && r.top >= 0 && r.bottom <= navTop }
    })
    const tilForside = async () => {
      await nav.getByRole('button', { name: /Forside/i }).first().click()
      await idag.waitFor({ state: 'visible', timeout: 30000 })
      await page.waitForTimeout(1500)
    }

    // 1 Forside: alle tre i Kræver dig i dag uden rulning; tallet på Indbakke passer med Indbakkens rækker.
    await idag.locator('[data-coach-action]').first().waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(2000)
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/1-forside.png` })
    for (const navn of ['Atlet Note', 'Atlet Stille', 'Atlet Slut']) {
      const r = idag.locator('[data-coach-action]').filter({ hasText: navn }).first()
      const m = (await r.count()) ? await iSkaermen(r) : null
      tjek(`1 Forside: ${navn} står i Kræver dig i dag uden rulning`, m?.synlig, m ? `${kort(await r.innerText())} | top ${m.top} bund ${m.bund} nav ${m.navTop}` : 'ingen række')
    }
    const forsideTekst = await page.evaluate(() => document.body.innerText.replace(document.querySelector('nav')?.innerText || '', ''))
    const gange = re => (forsideTekst.match(new RegExp(re.source, 'gi')) || []).length
    const dobbelt = [['syg-beskeden', /syg i weekenden/], ['pasnoten', /Ryggen var stram/], ['ingen log', /Ingen log i \d+ dage?/], ['programslut', /Programmet slutter/]].map(([n, re]) => [n, gange(re)])
    tjek('1 Forside: hver ting står kun ét sted', dobbelt.every(([, n]) => n <= 1), JSON.stringify(dobbelt))

    const slutForside = (forsideTekst.match(/Programmet slutter.*/) || [''])[0].trim()

    // 2 Indbakke: tallet på fanen passer med antal rækker.
    const tal0 = await navTal()
    await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
    const indbakke = page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
    await indbakke.waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(2000)
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/2-indbakke.png` })
    const raekker0 = await indbakke.locator('[data-coach-action]').count()
    tjek('2 Indbakke: tallet på fanen passer med rækkerne', tal0 === raekker0 && raekker0 === 2, `fane ${tal0}, rækker ${raekker0}`)

    // 3 Læs og svar Atlet Note i rækken uden rulning.
    const noteRaekke = indbakke.locator('[data-coach-action]').filter({ hasText: 'Atlet Note' }).first()
    if (!(await indbakke.locator('[data-coach-indbakke-svar]').count())) await noteRaekke.click()
    const felt = indbakke.locator('[data-coach-indbakke-svar] textarea').first()
    await felt.waitFor({ state: 'visible' })
    const helNote = await indbakke.locator('[data-coach-indbakke-note]').first().innerText().catch(() => '')
    tjek('3 Indbakke: hele pasnoten kan læses i rækken', /Ryggen var stram i sidste sæt/.test(helNote), kort(helNote))
    const sendKnap = indbakke.locator('[data-coach-indbakke-send]').first()
    const ms = await iSkaermen(sendKnap)
    tjek('3 Indbakke: svarfelt og Send ses uden rulning', ms.synlig, JSON.stringify(ms))
    await felt.fill(SVAR)
    await sendKnap.click()
    await page.waitForTimeout(2500)
    const svaret = mock.table('messages').some(m => m.sender_role === 'coach' && m.content === SVAR)
    const tal1 = await navTal(), raekker1 = await indbakke.locator('[data-coach-action]').count()
    tjek('3 Indbakke: svaret er sendt, rækken væk og tallet falder', svaret && raekker1 === 1 && tal1 === 1, `sendt ${svaret}, fane ${tal1}, rækker ${raekker1}`)

    // 4 Fjern Atlet Stilles besked; tallet går til 0 og bliver der efter genindlæsning.
    const fjern = indbakke.locator('li').filter({ hasText: 'Atlet Stille' }).first().locator('[data-coach-fjern]').first()
    const mf = (await fjern.count()) ? await iSkaermen(fjern) : null
    tjek('4 Indbakke: Fjern ses uden rulning', mf?.synlig, JSON.stringify(mf))
    if (mf) await fjern.click()
    await page.waitForTimeout(1500)
    const tal2 = await navTal(), raekker2 = await indbakke.locator('[data-coach-action]').count()
    tjek('4 Indbakke: efter Fjern er listen tom og tallet 0', tal2 === 0 && raekker2 === 0, `fane ${tal2}, rækker ${raekker2}`)

    // 5 Tilbage på Forsiden: det besvarede og fjernede står ikke længere som ulæst besked; tallene passer.
    await tilForside()
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/3-forside-efter-indbakke.png` })
    // Rækken og dens Også-linje: et fjernet eller besvaret ulæst-tal må ikke stå tilbage på Forsiden, når fanen siger 0.
    const f2 = await page.evaluate(() => [...document.querySelectorAll('[data-coach-idag] li')].map(el => el.innerText.replace(/\s+/g, ' ').trim()))
    const ulaest = f2.filter(t => /ulæst|syg i weekenden|Ryggen var stram/i.test(t))
    tjek('5 Forside efter Indbakke: ingen ulæst besked tilbage', ulaest.length === 0 && (await navTal()) === 0, JSON.stringify(f2))

    // 6 Atlet Slut: ét tryk åbner profilen med Programfanen; Generér næste uge ses uden rulning.
    await idag.locator('[data-coach-action]').filter({ hasText: 'Atlet Slut' }).first().click()
    await page.getByText('Dag 1 · Squat').first().waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(1500)
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/4-program.png` })
    const gen = page.getByRole('button', { name: /Generér næste uge/ }).first()
    const mg = (await gen.count()) ? await iSkaermen(gen) : null
    tjek('6 Programfanen: Generér næste uge ses uden rulning', mg?.synlig, JSON.stringify(mg))
    // Fund 6 (4290): Programfanen og Forsiden siger samme ting med samme ordlyd.
    const slutFane = kort(await page.locator('[data-atletside-ugestatus]').first().innerText().catch(() => ''))
    tjek('6b Programfanen og Forsiden bruger samme ordlyd om programslut', /^Programmet slutter om 1 dag$/.test(slutFane) && /^Programmet slutter om 1 dag/.test(slutForside), `fane "${slutFane}", forside "${slutForside}"`)

    // 7 Godkend og send: ændr kg, send med ét tryk; knappen ses uden rulning efter ændringen.
    await gen.click()
    await page.locator('[data-udkast-dage="4197"]').waitFor({ timeout: 20000 })
    await page.getByLabel('Vægt (kg)').first().fill('102.5')
    const begr = page.getByLabel(/Begrundelse for ændringen/).first()
    if (await begr.count()) await begr.fill('Squat gik let, lidt mere.')
    const send = page.getByRole('button', { name: /Godkend og send/ }).first()
    const mgs = (await send.count()) ? await send.evaluate(el => { const r = el.getBoundingClientRect(), n = Math.min(innerHeight, ...[...document.querySelectorAll('nav')].map(x => x.getBoundingClientRect().top).filter(t => t > innerHeight / 2)); return { top: Math.round(r.top), bund: Math.round(r.bottom), navTop: Math.round(n), synlig: r.top >= 0 && r.bottom <= n } }) : null
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/4b-godkend-og-send.png` })
    // Fund 4 (4290): samme besked kun én gang i udkastets kasse.
    const kasse = await page.evaluate(() => document.body.innerText)
    const kraever = (kasse.match(/Kræver godkendelse/g) || []).length, ingenTilstand = (kasse.match(/Ingen godkendt progressionstilstand/g) || []).length
    tjek('7a Udkastet siger Kræver godkendelse uden at gentage Ingen godkendt progressionstilstand', kraever >= 1 && ingenTilstand === 0, `kræver ${kraever}, ingen tilstand ${ingenTilstand}`)
    tjek('7 Godkend og send ses uden rulning efter kg-ændringen', mgs?.synlig, JSON.stringify(mgs))
    await send.click()
    await page.getByText('Ugen er gemt til atleten').first().waitFor({ timeout: 15000 })
    const uge2 = mock.table('weeks').find(w => w.athlete_id === SLUT_ID && w.week_number === 2)
    const kg = uge2 && mock.table('exercises').some(e => e.recommended_weight === 102.5 && mock.table('sessions').some(s => s.id === e.session_id && s.week_id === uge2.id))
    tjek('7 Godkend og send: uge 2 er gemt med 102,5 kg fra 30. nov.', !!kg && uge2.start_date === '2026-11-30', uge2 ? `uge2 ${uge2.start_date}` : 'ingen uge 2')

    // 8 Forsiden bagefter: Atlet Slut står ikke længere med Programmet slutter om 1 dag.
    await nav.getByRole('button', { name: /Forside/i }).first().click()
    await idag.waitFor({ state: 'visible', timeout: 30000 })
    // Fund 5 (4290): flashbeskeden må ikke dække Forsidens overskrift ved 390 px.
    const dæk = await page.evaluate(() => {
      const toast = [...document.querySelectorAll('div')].find(d => getComputedStyle(d).position === 'fixed' && /Ugen er gemt til atleten/.test(d.innerText) && d.children.length === 0)
      const hoved = [...document.querySelectorAll('body *')].find(e => e.children.length === 0 && (e.innerText || '').trim().startsWith('Coach'))
      if (!toast || !hoved) return { toast: !!toast, hoved: !!hoved, dæker: false }
      const a = toast.getBoundingClientRect(), b = hoved.getBoundingClientRect()
      return { toast: true, hoved: true, dæker: a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top, flashTop: Math.round(a.top), hovedTop: Math.round(b.top), hovedBund: Math.round(b.bottom) }
    })
    tjek('8a Flashbeskeden dækker ikke Forsidens overskrift', dæk.hoved && !dæk.dæker, JSON.stringify(dæk))
    await page.waitForTimeout(1500)
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/5-forside-slut.png` })
    const f3 = await page.evaluate(() => [...document.querySelectorAll('[data-coach-idag] [data-coach-action]')].map(el => el.innerText.replace(/\s+/g, ' ').trim()))
    tjek('8 Forside efter Godkend og send: Atlet Slut står ikke med Programmet slutter', !f3.some(t => t.includes('Atlet Slut') && /Programmet slutter/.test(t)), JSON.stringify(f3))
    tjek('9 ingen sidefejl', fejl.length === 0, fejl.join('; '))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  const fejlede = trin.filter(t => !t.ok)
  console.log(`${trin.length - fejlede.length} af ${trin.length} PASS`)
  process.exitCode = fejlede.length ? 1 : 0
}

if (process.argv[1] && process.argv[1].endsWith('coach-morgen-4284.spec.mjs')) await main()
