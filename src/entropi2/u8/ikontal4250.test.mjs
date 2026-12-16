// Ordre 4250 (Marc 15. dec.: "notifikationer fungere ikke som de skal og kan ikke fjerne dem ... det irritere mig når jeg kan se
// tallet i appen"): appens ikontal er altid det samme som tallet i appen og ryddes ved 0, log ud og lukkede notifikationer.
// Stubbet navigator, syntetiske data, ingen nøgler, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { saetIkontal, rydIkontal } from './ikontal.mjs'
import { udgivIndbakkeTal, nulstilIndbakkeTal } from '../coach/indbakkeTal.mjs'
import { atletIkontal, lukSvarNotifikationerIBrowseren } from '../conversation/lukSvarNotifikationer.mjs'
import { rydCoachPush } from '../coach/coachPushData.mjs'

const stub = () => {
  const log = []
  return { log, setAppBadge: async n => { log.push(['set', n]) }, clearAppBadge: async () => { log.push('clear') } }
}

test('ikontal4250 a: sætter tallet ved stigning og rydder ved 0', async () => {
  const nav = stub()
  assert.equal(await saetIkontal(1, nav), 'sat')
  assert.equal(await saetIkontal(3, nav), 'sat')
  assert.equal(await saetIkontal(0, nav), 'ryddet')
  assert.equal(await rydIkontal(nav), 'ryddet')
  assert.deepEqual(nav.log, [['set', 1], ['set', 3], 'clear', 'clear'])
  await saetIkontal(null, nav)
  await saetIkontal(-2, nav)
  assert.deepEqual(nav.log.slice(4), ['clear', 'clear'], 'ugyldigt tal viser intet tal')
})

test('ikontal4250 b: uden Badging API sker intet, og intet fejler', async () => {
  assert.equal(await saetIkontal(2, {}), 'ingen')
  assert.equal(await rydIkontal({}), 'ingen')
  assert.equal(await saetIkontal(2, null), 'ingen')
  const kaster = { setAppBadge: async () => { throw Error('NotAllowed') }, clearAppBadge: () => { throw Error('NotAllowed') } }
  assert.equal(await saetIkontal(2, kaster), 'ingen')
  assert.equal(await rydIkontal(kaster), 'ingen')
})

test('ikontal4250 c: coachens rydning og indbakkens nulstilling bruger samme funktion', async () => {
  const nav = stub()
  await rydCoachPush({ navigator: nav, aabne: 2, luk: false })
  await rydCoachPush({ navigator: nav, aabne: 0, luk: false })
  assert.deepEqual(nav.log, [['set', 2], 'clear'])
  nav.log.length = 0
  udgivIndbakkeTal(4)
  nulstilIndbakkeTal(nav)
  assert.deepEqual(nav.log, ['clear'], 'skift af coach rydder ikonet')
  for (const fil of ['../coach/coachPushData.mjs', '../coach/indbakkeTal.mjs', '../conversation/lukSvarNotifikationer.mjs']) {
    const kilde = readFileSync(new URL(fil, import.meta.url), 'utf8')
    assert.match(kilde, /from '\.\.\/u8\/ikontal\.mjs'/, `${fil} kalder ikontal.mjs`)
    assert.doesNotMatch(kilde, /\.setAppBadge|\.clearAppBadge/, `${fil} har ingen egen kopi`)
  }
})

test('ikontal4250 d: log ud rydder ikonet, før siden genindlæses', () => {
  const kilde = readFileSync(new URL('../../supabase.js', import.meta.url), 'utf8')
  const ud = kilde.slice(kilde.indexOf('export async function signOutHard'))
  const ryd = ud.indexOf('await rydVedLogUd()'), reload = ud.indexOf('window.location.reload()')
  assert.ok(ryd > 0 && ryd < reload, 'rydIkontal kaldes før reload i signOutHard')
})

test('ikontal4250 e: atletens ikon følger ulæste coachsvar og ryddes, når Beskeder åbnes', async () => {
  const nav = stub()
  const registration = { getNotifications: async () => [] }
  await atletIkontal({ tal: 2, navigator: nav })
  await atletIkontal({ tal: 3, navigator: nav })
  await lukSvarNotifikationerIBrowseren({ registration, navigator: nav })
  assert.deepEqual(nav.log, [['set', 2], ['set', 3], 'clear'])
  nav.log.length = 0
  await atletIkontal({ tal: 5, coach: true, navigator: nav })
  await lukSvarNotifikationerIBrowseren({ registration, navigator: nav })
  assert.deepEqual(nav.log, [], 'coachens egen træning og forhåndsvisning rører ikke coachens ikon')
  await atletIkontal({ tal: 0, navigator: nav })
  assert.deepEqual(nav.log, ['clear'])
  const hjem = readFileSync(new URL('../home/HomeSession.mjs', import.meta.url), 'utf8')
  assert.match(hjem, /atletIkontal\(\{ tal: ikontal, coach: ikonCoach \}\)/)
})
