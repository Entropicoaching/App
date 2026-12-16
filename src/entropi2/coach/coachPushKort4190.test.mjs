// Ordre 4190: appens side af coachens push: læsning, kontakten til og fra, enheden, valgene, rydning af tælleren og kortet.
// Syntetisk klient og telefon; ingen nøgler, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { gemCoachPushValg, laesCoachPush, rydCoachPush, slaaCoachPushFra, slaaCoachPushTil, tilmeldEnhed } from './coachPushData.mjs'
import { coachPushTilstand } from './coachPushVaert.mjs'
import { STANDARD_VALG } from './coachPushRegler.mjs'

const COACH = '41900000-0000-4000-8000-000000000c01'
const PUBLIC_KEY = 'B' + 'A'.repeat(86)
const SUB = { endpoint: 'https://push.example.test/coach-telefon', keys: { p256dh: 'B' + 'b'.repeat(86), auth: 'c'.repeat(22) } }
const ANDROID = 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile'

function fakeClient({ missing = [], failOn = [], key = PUBLIC_KEY, functionError = false } = {}) {
  const db = { coach_push_v1: [], coach_push_enheder_v1: [] }
  const calls = []
  const client = {
    functions: { invoke: async (name, { body }) => functionError ? { data: null, error: { message: 'nej' } } : { data: name === 'u8-push' && body.action === 'public-key' ? { publicKey: key } : null, error: null } },
    from(table) {
      const q = { op: 'select', filters: [], payload: null }
      const run = async () => {
        calls.push([q.op, table, q.options?.onConflict ?? null])
        if (missing.includes(table)) return { data: null, error: { code: '42P01', message: `relation "public.${table}" does not exist` } }
        if ([failOn].flat().includes(`${q.op}:${table}`)) return { data: null, error: { code: '42501', message: 'nej' } }
        const rows = db[table]
        if (q.op === 'insert') {
          if (table === 'coach_push_enheder_v1' && rows.some(r => r.coach_id === q.payload.coach_id && r.endpoint === q.payload.endpoint)) return { data: null, error: { code: '23505', message: 'duplicate' } }
          rows.push({ ...q.payload }); return { data: null, error: null }
        }
        if (q.op === 'upsert') {
          const hit = rows.find(r => r.coach_id === q.payload.coach_id)
          if (hit) Object.assign(hit, q.payload); else rows.push({ ...q.payload })
          return { data: null, error: null }
        }
        if (q.op === 'delete') { db[table] = rows.filter(r => !q.filters.every(([c, v]) => r[c] === v)); return { data: null, error: null } }
        return { data: rows.filter(r => q.filters.every(([c, v]) => r[c] === v)).map(r => ({ ...r })), error: null }
      }
      const b = { select: () => b, limit: () => b, eq: (c, v) => (q.filters.push([c, v]), b),
        upsert: (payload, options) => (q.op = 'upsert', q.payload = payload, q.options = options, b),
        delete: () => (q.op = 'delete', b), insert: payload => (q.op = 'insert', q.payload = payload, b), then: (resolve, reject) => run().then(resolve, reject) }
      return b
    },
  }
  return { client, db, calls }
}
function fakePhone({ permission = 'default', answer = 'granted' } = {}) {
  const log = []
  let current = null
  const subscription = options => ({ endpoint: SUB.endpoint, options, toJSON: () => SUB, unsubscribe: async () => { log.push('unsubscribe'); current = null; return true } })
  const notifications = [{ tag: 'coach-nyt', close() { log.push('close') } }, { tag: 'paamindelse', close() { log.push('close-forkert') } }]
  const registration = { pushManager: { getSubscription: async () => current,
    subscribe: async options => { log.push(['subscribe', options.userVisibleOnly, options.applicationServerKey.length]); current = subscription({ applicationServerKey: options.applicationServerKey.buffer }); return current } },
  getNotifications: async ({ tag } = {}) => notifications.filter(n => !tag || n.tag === tag) }
  const notification = { permission, async requestPermission() { log.push('ask'); this.permission = answer; return answer } }
  const navigator = { userAgent: ANDROID, serviceWorker: {}, setAppBadge: async n => { log.push(['badge', n]) }, clearAppBadge: async () => { log.push('badge-ryd') } }
  return { registration, notification, navigator, log, tilmeldt: () => current !== null }
}

test('4190 app: læsning giver missing uden tabel, error ved fejl, ellers valgene og enhederne', async () => {
  assert.deepEqual(await laesCoachPush({ client: fakeClient({ missing: ['coach_push_v1'] }).client, coachId: COACH }), { status: 'missing' })
  assert.deepEqual(await laesCoachPush({ client: fakeClient({ missing: ['coach_push_enheder_v1'] }).client, coachId: COACH }), { status: 'missing' })
  assert.deepEqual(await laesCoachPush({ client: fakeClient({ failOn: 'select:coach_push_v1' }).client, coachId: COACH }), { status: 'error' })
  assert.deepEqual(await laesCoachPush({ client: fakeClient().client }), { status: 'error' })
  const f = fakeClient()
  assert.deepEqual(await laesCoachPush({ client: f.client, coachId: COACH }), { status: 'ready', valg: STANDARD_VALG, enheder: [] })
  f.db.coach_push_v1.push({ coach_id: COACH, aktiv: true, smerte_graense: 7, stille_fra: '21:00:00', stille_til: '08:00:00' })
  f.db.coach_push_enheder_v1.push({ coach_id: COACH, endpoint: SUB.endpoint }, { coach_id: 'anden', endpoint: 'https://push.example.test/anden' })
  assert.deepEqual(await laesCoachPush({ client: f.client, coachId: COACH }),
    { status: 'ready', valg: { ...STANDARD_VALG, aktiv: true, smerte_graense: 7, stille_fra: '21:00', stille_til: '08:00' }, enheder: [SUB.endpoint] })
  assert.equal(coachPushTilstand({ status: 'ready', valg: STANDARD_VALG }), 'off')
  assert.equal(coachPushTilstand({ status: 'ready', valg: { ...STANDARD_VALG, aktiv: true } }), 'on')
  assert.equal(coachPushTilstand({ status: 'missing' }), 'missing')
  assert.equal(coachPushTilstand(null), 'loading')
})

test('4190 app: kontakten til: tilladelse, abonnement, enhedsrække med coach_id og aktiv = true; nej fra telefonen gemmer intet', async () => {
  const f = fakeClient(), phone = fakePhone()
  assert.equal(await slaaCoachPushTil({ client: f.client, coachId: COACH, ...phone, publicKey: PUBLIC_KEY, userAgent: 'syntetisk' }), 'on')
  assert.deepEqual(phone.log, ['ask', ['subscribe', true, 65]])
  assert.deepEqual(f.db.coach_push_enheder_v1, [{ coach_id: COACH, endpoint: SUB.endpoint, p256dh: SUB.keys.p256dh, auth: SUB.keys.auth, user_agent: 'syntetisk' }])
  assert.equal(f.db.coach_push_v1.length, 1)
  assert.deepEqual([f.db.coach_push_v1[0].coach_id, f.db.coach_push_v1[0].aktiv, f.db.coach_push_v1[0].smerte_graense], [COACH, true, 6])
  assert.deepEqual(f.calls.find(c => c[0] === 'upsert'), ['upsert', 'coach_push_v1', 'coach_id'])
  // Samme enhed igen: egen række findes (23505), så slet og indsæt.
  f.calls.length = 0
  assert.equal(await tilmeldEnhed({ client: f.client, coachId: COACH, ...phone, publicKey: PUBLIC_KEY }), 'on')
  assert.deepEqual(f.calls.map(c => c.slice(0, 2)), [['insert', 'coach_push_enheder_v1'], ['delete', 'coach_push_enheder_v1'], ['insert', 'coach_push_enheder_v1']])
  assert.equal(f.db.coach_push_enheder_v1.length, 1)
  // Nej fra telefonen: ingen række, kontakten forbliver fra.
  const nej = fakeClient(), nejPhone = fakePhone({ answer: 'denied' })
  assert.equal(await slaaCoachPushTil({ client: nej.client, coachId: COACH, ...nejPhone, publicKey: PUBLIC_KEY }), 'denied')
  assert.deepEqual([nej.db.coach_push_enheder_v1, nej.db.coach_push_v1], [[], []])
  const lukket = fakePhone({ answer: 'default' })
  assert.equal(await slaaCoachPushTil({ client: nej.client, coachId: COACH, ...lukket, publicKey: PUBLIC_KEY }), 'dismissed')
  // Fejler enhedsrækken, bliver kontakten ikke slået til.
  const fejl = fakeClient({ failOn: 'insert:coach_push_enheder_v1' })
  assert.equal(await slaaCoachPushTil({ client: fejl.client, coachId: COACH, ...fakePhone({ permission: 'granted' }), publicKey: PUBLIC_KEY }), 'error')
  assert.deepEqual(fejl.db.coach_push_v1, [])
  assert.equal(await slaaCoachPushTil({ client: f.client, coachId: COACH, ...phone, publicKey: 'ikke-en-nøgle' }), 'error')
})

test('4190 app: kontakten fra sætter aktiv = false først og afmelder så enheden; valgene gemmes hele', async () => {
  const f = fakeClient(), phone = fakePhone()
  await slaaCoachPushTil({ client: f.client, coachId: COACH, ...phone, publicKey: PUBLIC_KEY })
  assert.equal(await gemCoachPushValg({ client: f.client, coachId: COACH, valg: { aktiv: true, video: false, smerte_graense: 8, stille_fra: '23:00', stille_til: '06:00' } }), 'saved')
  const r = f.db.coach_push_v1[0]
  assert.deepEqual([r.aktiv, r.video, r.besked, r.checkin_smerte, r.smerte_graense, r.stille_fra, r.stille_til], [true, false, true, true, 8, '23:00', '06:00'])
  // Ugyldige værdier bliver standarden, aldrig en fejl: en halv time gemmes som 22.00.
  assert.equal(await gemCoachPushValg({ client: f.client, coachId: COACH, valg: { ...r, stille_fra: '23:30' } }), 'saved')
  assert.equal(f.db.coach_push_v1[0].stille_fra, '22:00')
  assert.equal(await slaaCoachPushFra({ client: f.client, coachId: COACH, registration: phone.registration, valg: r }), 'off')
  assert.equal(f.db.coach_push_v1[0].aktiv, false)
  assert.deepEqual(f.db.coach_push_enheder_v1, [])
  assert.equal(phone.log.at(-1), 'unsubscribe')
  // Fejler skrivningen af kontakten, afmeldes enheden ikke (kontakten er stadig til).
  const fejl = fakeClient({ failOn: 'upsert:coach_push_v1' }), p2 = fakePhone()
  assert.equal(await slaaCoachPushFra({ client: fejl.client, coachId: COACH, registration: p2.registration }), 'error')
  assert.equal(p2.log.includes('unsubscribe'), false)
})

test('4190 app: Fjern og Læst rydder tælleren: coachens notifikation lukkes, ikonets tal følger de åbne, 0 rydder', async () => {
  const phone = fakePhone()
  assert.equal(await rydCoachPush({ registration: phone.registration, navigator: phone.navigator, aabne: 2 }), 1)
  assert.deepEqual(phone.log, ['close', ['badge', 2]])
  phone.log.length = 0
  await rydCoachPush({ registration: phone.registration, navigator: phone.navigator, aabne: 0 })
  assert.deepEqual(phone.log, ['close', 'badge-ryd'])
  // Uden service worker eller Badging API: intet går galt.
  assert.equal(await rydCoachPush({ registration: null, navigator: {}, aabne: 3 }), 0)
  assert.equal(await rydCoachPush({}), 0)
})

// ===== Kortet med ægte React =====
let React, act, createRoot, hostFixture, tick, propsOf, missingReact = false
try {
  React = await import('react'); ({ act } = React)
  ;({ createRoot } = await import('react-dom/client'))
  ;({ hostFixture, tick, propsOf } = await import('../nutrition/diaryTemplate.fixture.mjs'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
  missingReact = true
}
const gate = { skip: missingReact ? 'Kræver ægte React.' : false }
async function mount(element) {
  const dom = hostFixture(), root = createRoot(dom.host)
  const render = el => act(async () => { root.render(el); for (let i = 0; i < 12; i++) await tick() })
  await render(element)
  return { dom, text: () => dom.host.textContent, render,
    find: selector => dom.host.querySelector(selector),
    button: text => [...dom.host.querySelectorAll('button')].find(el => el.textContent === text) ?? null,
    click: async el => act(async () => { propsOf(el).onClick({ preventDefault() {} }); for (let i = 0; i < 12; i++) await tick() }),
    change: async (el, target) => act(async () => { propsOf(el).onChange({ target }); for (let i = 0; i < 6; i++) await tick() }),
    async done() { await act(async () => { root.unmount(); await tick() }); dom.restore() } }
}
const env = phone => ({ navigator: phone.navigator, hasPushManager: true, notification: phone.notification, registration: phone.registration })

test('4190 kort: uden tabel står kontakten FRA og kan ikke slås til; med tabel er den fra som standard og u8-push kaldes ikke før tryk', gate, async () => {
  const { default: CoachPushKort } = await import('./CoachPushKort.mjs')
  const mangler = fakeClient({ missing: ['coach_push_v1'] })
  const view = await mount(React.createElement(CoachPushKort, { client: mangler.client, coachId: COACH, env: env(fakePhone()) }))
  assert.equal(view.find('[data-coach-push]').getAttribute('data-coach-push'), 'missing')
  assert.equal(view.find('[data-coach-push-kontakt]').getAttribute('aria-checked'), 'false')
  assert.equal(propsOf(view.find('[data-coach-push-kontakt]')).disabled, true)
  assert.match(view.text(), /Push er ikke klar endnu/)
  await view.done()
  const f = fakeClient({ functionError: true })
  const fra = await mount(React.createElement(CoachPushKort, { client: f.client, coachId: COACH, env: env(fakePhone()) }))
  assert.equal(fra.find('[data-coach-push]').getAttribute('data-coach-push'), 'off')
  assert.equal(fra.find('[data-coach-push-kontakt]').getAttribute('data-coach-push-kontakt'), 'fra')
  assert.match(fra.text(), /smerte 6 eller mere\. Ikke mellem 22\.00 og 07\.00/)
  assert.equal(f.db.coach_push_v1.length, 0)
  // Tryk uden udrullet u8-push: forklaring, og kontakten forbliver fra.
  await fra.click(fra.find('[data-coach-push-kontakt]'))
  assert.match(fra.text(), /u8-push er ikke udrullet endnu/)
  assert.equal(fra.find('[data-coach-push-kontakt]').getAttribute('aria-checked'), 'false')
  assert.deepEqual(f.db.coach_push_v1, [])
  await fra.done()
})

test('4190 kort: ét tryk slår til med denne enhed; valg kan rettes og gemmes; ét tryk slår fra igen', gate, async () => {
  const { default: CoachPushKort } = await import('./CoachPushKort.mjs')
  const f = fakeClient(), phone = fakePhone()
  const view = await mount(React.createElement(CoachPushKort, { client: f.client, coachId: COACH, env: env(phone) }))
  await view.click(view.find('[data-coach-push-kontakt]'))
  assert.equal(view.find('[data-coach-push]').getAttribute('data-coach-push'), 'on')
  assert.equal(view.find('[data-coach-push-kontakt]').getAttribute('aria-checked'), 'true')
  assert.equal(view.find('[data-coach-push-enhed]').getAttribute('data-coach-push-enhed'), 'tilmeldt')
  assert.match(view.text(), /Push er slået til på denne enhed/)
  assert.equal(f.db.coach_push_v1[0].aktiv, true)
  assert.equal(f.db.coach_push_enheder_v1.length, 1)
  // Valg: video fra, grænse 7, stille 21 til 08. Gem valg vises først, når noget er ændret.
  assert.equal(view.button('Gem valg'), null)
  await view.change(view.find('[data-coach-push-valg="video"]'), { checked: false })
  await view.change(view.find('[data-coach-push-valg="smerte_graense"]'), { value: '7' })
  await view.change(view.find('[data-coach-push-valg="stille_fra"]'), { value: '21:00' })
  await view.change(view.find('[data-coach-push-valg="stille_til"]'), { value: '08:00' })
  assert.match(view.text(), /Intet push mellem 21\.00 og 08\.00/)
  await view.click(view.button('Gem valg'))
  const r = f.db.coach_push_v1[0]
  assert.deepEqual([r.aktiv, r.video, r.besked, r.smerte_graense, r.stille_fra, r.stille_til], [true, false, true, 7, '21:00', '08:00'])
  assert.match(view.text(), /Valgene er gemt/)
  // Fra igen: aktiv = false, enheden væk, kortet er som før.
  await view.click(view.find('[data-coach-push-kontakt]'))
  assert.equal(view.find('[data-coach-push]').getAttribute('data-coach-push'), 'off')
  assert.equal(f.db.coach_push_v1[0].aktiv, false)
  assert.deepEqual(f.db.coach_push_enheder_v1, [])
  assert.match(view.text(), /Push er slået fra/)
  await view.done()
})

test('4190 kort: kontakten er til fra en anden enhed: denne enhed kan tilmeldes; iPhone i Safari får forklaringen', gate, async () => {
  const { default: CoachPushKort } = await import('./CoachPushKort.mjs')
  const f = fakeClient(), phone = fakePhone()
  f.db.coach_push_v1.push({ coach_id: COACH, aktiv: true })
  f.db.coach_push_enheder_v1.push({ coach_id: COACH, endpoint: 'https://push.example.test/pc' })
  const view = await mount(React.createElement(CoachPushKort, { client: f.client, coachId: COACH, env: env(phone) }))
  assert.equal(view.find('[data-coach-push-enhed]').getAttribute('data-coach-push-enhed'), 'ikke')
  assert.match(view.text(), /Denne enhed er ikke tilmeldt \(1 anden enhed er tilmeldt\)/)
  await view.click(view.button('Tilmeld denne enhed'))
  assert.equal(view.find('[data-coach-push-enhed]').getAttribute('data-coach-push-enhed'), 'tilmeldt')
  assert.match(view.text(), /2 enheder i alt/)
  assert.equal(f.db.coach_push_enheder_v1.length, 2)
  await view.done()
  const ios = await mount(React.createElement(CoachPushKort, { client: fakeClient().client, coachId: COACH,
    env: { navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', serviceWorker: {} }, hasPushManager: true, notification: { permission: 'default' } } }))
  await ios.click(ios.find('[data-coach-push-kontakt]'))
  assert.match(ios.text(), /Føj til hjemmeskærm/)
  assert.equal(ios.find('[data-coach-push]').getAttribute('data-coach-push'), 'off')
  await ios.done()
})

test('4190 kort: CoachPushRyd følger tallet med kontakten til og rydder uden tal med kontakten fra (ordre 4242)', gate, async () => {
  const { CoachPushRyd } = await import('./coachPushVaert.mjs')
  const phone = fakePhone()
  const setupTil = { status: 'ready', valg: { ...STANDARD_VALG, aktiv: true }, enheder: [] }
  const view = await mount(React.createElement(CoachPushRyd, { setup: setupTil, aabne: 3, env: env(phone) }))
  // Ordre 4242: ikonets tal følger indbakkens tal hver gang det skifter, også op; ordre 4247: notifikationer lukkes kun ved første åbning og fald; 0 rydder.
  // Ordre 4262: første åbning med åbne opgaver lukker intet (tallet faldt ikke); først når tallet falder, lukkes notifikationerne.
  assert.deepEqual(phone.log, [['badge', 3]])
  await view.render(React.createElement(CoachPushRyd, { setup: setupTil, aabne: 3, env: env(phone) }))
  assert.deepEqual(phone.log, [['badge', 3]])
  await view.render(React.createElement(CoachPushRyd, { setup: setupTil, aabne: 5, env: env(phone) }))
  assert.deepEqual(phone.log, [['badge', 3], ['badge', 5]])
  await view.render(React.createElement(CoachPushRyd, { setup: setupTil, aabne: 4, env: env(phone) }))
  assert.deepEqual(phone.log, [['badge', 3], ['badge', 5], 'close', ['badge', 4]])
  await view.render(React.createElement(CoachPushRyd, { setup: setupTil, aabne: 0, env: env(phone) }))
  assert.deepEqual(phone.log, [['badge', 3], ['badge', 5], 'close', ['badge', 4], 'close', 'badge-ryd'])
  // Tal der ikke er læst endnu (null) gør intet.
  await view.render(React.createElement(CoachPushRyd, { setup: setupTil, aabne: null, env: env(phone) }))
  assert.equal(phone.log.length, 6)
  await view.done()
  // Kontakten fra: gamle coach-notifikationer lukkes og ikonets tal ryddes én gang; der sættes aldrig et tal.
  const fra = fakePhone()
  const off = await mount(React.createElement(CoachPushRyd, { setup: { status: 'ready', valg: STANDARD_VALG, enheder: [] }, aabne: 4, env: env(fra) }))
  assert.deepEqual(fra.log, ['close', 'badge-ryd'])
  await off.render(React.createElement(CoachPushRyd, { setup: { status: 'ready', valg: STANDARD_VALG, enheder: [] }, aabne: 2, env: env(fra) }))
  assert.deepEqual(fra.log, ['close', 'badge-ryd'])
  await off.done()
})
