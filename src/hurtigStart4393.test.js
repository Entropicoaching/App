// ORDRE 4393 (Marc 17. dec.: "appen er lidt lang tid om at loade"): atletens start (AthleteView, som bygget ser den efter
// vite-lazy-faner.mjs) må ikke statisk hente kostmotoren, den gamle Hjem-fane, profilsiden eller samtalen. De vises ikke på
// Entropi 2-Hjem og hentes først ved brug (lazyDel) eller fra små filer (dagensMaal, ugeSlut, iGaarMedPlannavne, ProfileMenu).
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { laesKildeMedLazyFaner } from '../scripts/vite-lazy-faner.mjs'

const SRC = import.meta.dirname
const norm = p => p.split('\\').join('/')

// Samme gennemgang som vite.config.js (statiskeModuler): kun statiske relative importer, aldrig import().
function statiske(rod) {
  const set = new Set()
  const kandidater = fra => [fra, fra + '.js', fra + '.jsx', fra + '.mjs', join(fra, 'index.js'), join(fra, 'index.jsx')]
  const besoeg = fil => {
    if (set.has(fil)) return
    set.add(fil)
    if (!/\.(jsx?|mjs)$/.test(fil)) return
    const kilde = laesKildeMedLazyFaner(fil, readFileSync(fil, 'utf-8'))
    const re = /(?:^|[\n;])\s*(?:import|export)\s[^'"`;]*?from\s*['"](\.[^'"]+)['"]|(?:^|[\n;])\s*import\s*['"](\.[^'"]+)['"]/g
    let m
    while ((m = re.exec(kilde))) {
      const fundet = kandidater(resolve(dirname(fil), m[1] || m[2])).find(k => existsSync(k) && statSync(k).isFile())
      if (fundet) besoeg(fundet)
    }
  }
  besoeg(rod)
  return [...set].map(norm)
}

const atletStart = statiske(join(SRC, 'AthleteView.jsx'))
const henter = slut => atletStart.some(f => f.endsWith(slut))

test('4393: atletens start henter ikke kostmotoren (næringsdata, opskrifter, planadapter, Kost i dag-modellen)', () => {
  for (const fil of ['kostplan/foedevarer/naeringsdata.data.mjs', 'kostplan/husstand/opskrifter.mjs', 'kostplan/planAdapter.mjs',
    'kostplan/atlet/kostIDagModel.mjs', 'kostplan/atlet/approvedShoppingModel.mjs', 'kostplan/coach/model.mjs']) {
    assert.equal(henter(fil), false, `atletens start henter ${fil}`)
  }
})

test('4393: atletens start henter ikke den gamle Hjem-fane, profilsiden, den gamle træningsskærm eller samtalen', () => {
  for (const fil of ['athlete/HjemTab.jsx', 'athlete/DagensPasCard.jsx', 'profile/ProfilePage.mjs', 'athlete/TrainingFullscreen.mjs',
    'conversation/ConversationEntry.mjs', 'conversation/ConversationView.mjs']) {
    assert.equal(henter(fil), false, `atletens start henter ${fil}`)
  }
})

test('4393: Hjems egne dele er stadig med ved start (Hjem, dagens kort, Mig-knappen)', () => {
  for (const fil of ['home/HomeSession.mjs', 'home/AthleteHome.mjs', 'home/today/TodayCard.mjs', 'profile/ProfileMenu.mjs']) {
    assert.equal(henter(fil), true, `atletens start mangler ${fil}`)
  }
})

test('4393: de små filer giver samme svar som før, og de gamle navne findes stadig', async () => {
  const { dagensMaal } = await import('./entropi2/kostplan/atlet/kostIDagModel.mjs')
  const { dagensMaal: lille } = await import('./entropi2/kostplan/atlet/dagensMaal.mjs')
  assert.equal(dagensMaal, lille)
  assert.deepEqual(lille({ targets: { protein: 150 }, profileTargets: { protein: 152, kcal: 2500 } }), { kcal: 2500, protein: 152 })
  const { weekEnd } = await import('./entropi2/kostplan/atlet/approvedShoppingModel.mjs')
  const { weekEnd: ugeSlut } = await import('./entropi2/kostplan/atlet/ugeSlut.mjs')
  assert.equal(weekEnd, ugeSlut)
  const uge = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']
  assert.equal(ugeSlut(uge), '2026-12-20')
  const { iGaarMedPlannavne } = await import('./entropi2/kostplan/atlet/kostIDagModel.mjs')
  assert.deepEqual(iGaarMedPlannavne([{ meal: 'X' }], ['Frokost']), [{ meal: 'Frokost' }])
  const { ProfileMenu } = await import('./entropi2/profile/ProfilePage.mjs')
  const { ProfileMenu: lilleMenu } = await import('./entropi2/profile/ProfileMenu.mjs')
  assert.equal(ProfileMenu, lilleMenu)
})

test('4393: RO2-Hjem bruger stadig homeRo2Order på den gamle Hjem-fane, nu via factory', () => {
  const ud = laesKildeMedLazyFaner(join(SRC, 'AthleteView.jsx'), readFileSync(join(SRC, 'AthleteView.jsx'), 'utf-8'))
  assert.ok(ud.includes("homeRo2Order(module.default(homeProps), !homeProps.onHoliday)"))
  assert.ok(!ud.includes('homeRo2Order(HjemTab(props)'))
})
