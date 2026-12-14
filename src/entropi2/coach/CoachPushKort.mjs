// Ordre 4190: coachens push-notifikationer bag én kontakt under Indstillinger på forsiden. Kontakten er FRA som standard
// (coach_push_v1.aktiv = false), og intet pushes, før Marc selv slår den til. Marc 12. dec.: "vent til den er blevet udbedret
// og færdig arbejdet". Uden tabellerne eller u8-push siger kortet, at push ikke er klar, og kontakten kan ikke slås til.
import { createElement as h, useEffect, useRef, useState } from 'react'
import { browserEnv } from '../u8/PushCard.mjs'
import { pushSupport } from '../u8/pushModel.mjs'
import { HAENDELSER, SMERTE_GRAENSER, STILLE_TIDER, danskTid, valgFraRaekke } from './coachPushRegler.mjs'
import { gemCoachPushValg, hentOffentligNoegle, laesCoachPush, rydCoachPush, slaaCoachPushFra, slaaCoachPushTil, tilmeldEnhed } from './coachPushData.mjs'

const knap = { minHeight: 48, padding: '10px 16px', font: 'inherit', color: '#edeae2', background: '#1c1c18', borderWidth: 1, borderStyle: 'solid',
  borderColor: '#59564c', borderRadius: 12, cursor: 'pointer', textAlign: 'left', overflowWrap: 'anywhere', marginTop: 8, marginRight: 8 }
const primaer = { ...knap, borderColor: '#c8923a' }
const felt = { ...knap, marginTop: 4, padding: '0 12px', background: '#171814', minWidth: 110 }
const tekst = { margin: '6px 0 0', color: '#b9b4a8', overflowWrap: 'anywhere' }
const within = (promise, ms) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve(null), ms))])
const registrationOf = env => env?.registration ? Promise.resolve(env.registration) : within(env?.navigator?.serviceWorker?.ready ?? Promise.resolve(null), 4000)

// Én læsning pr. coach og klient. Værten (CoachScreen) holder den, så forsiden og indbakken deler svaret.
export function useCoachPush({ client, coachId, enabled = true } = {}) {
  const [setup, setSetup] = useState({ status: 'loading' })
  useEffect(() => {
    if (!enabled || !client || !coachId) return undefined
    let active = true
    laesCoachPush({ client, coachId }).then(result => { if (active) setSetup(result) }, () => { if (active) setSetup({ status: 'error' }) })
    return () => { active = false }
  }, [client, coachId, enabled])
  return { setup, setSetup }
}

// Kortets tilstand: 'missing', 'error', 'loading', 'off' eller 'on'. Kontakten er fælles for alle enheder; enheden vises for sig.
export function coachPushTilstand(setup) {
  if (!setup || setup.status === 'loading') return 'loading'
  if (setup.status !== 'ready') return setup.status
  return setup.valg?.aktiv === true ? 'on' : 'off'
}

// Fjern og Læst fjerner også push-tælleren: når antallet af åbne opgaver falder, lukkes coachens notifikation,
// og appens ikon-tal følger med. Kun når kontakten er til; ellers gøres intet (ingen tal på ikonet uden push).
export function CoachPushRyd({ setup, aabne, env: given }) {
  const env = useRef(null)
  env.current ??= given ?? browserEnv()
  const paa = coachPushTilstand(setup) === 'on'
  const sidst = useRef(null)
  useEffect(() => {
    if (!paa || !Number.isInteger(aabne)) return undefined
    if (sidst.current !== null && aabne >= sidst.current) { sidst.current = aabne; return undefined }
    sidst.current = aabne
    let active = true
    registrationOf(env.current).then(registration => { if (active) return rydCoachPush({ registration, navigator: env.current.navigator, aabne }) }, () => {})
    return () => { active = false }
  }, [paa, aabne])
  return null
}

export default function CoachPushKort({ client, coachId, setup: given, onSetup, env: givenEnv }) {
  const env = useRef(null)
  env.current ??= givenEnv ?? browserEnv()
  const egen = useCoachPush({ client, coachId, enabled: given === undefined })
  const setup = given ?? egen.setup
  const setSetup = next => { const value = typeof next === 'function' ? next(setup) : next; if (onSetup) onSetup(value); else egen.setSetup(value) }
  const [valg, setValg] = useState(null)
  const [endpoint, setEndpoint] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const tilstand = coachPushTilstand(setup)
  useEffect(() => {
    if (tilstand !== 'on') return undefined
    let active = true
    registrationOf(env.current).then(r => r?.pushManager?.getSubscription?.()).then(sub => { if (active) setEndpoint(sub?.endpoint ?? null) }, () => {})
    return () => { active = false }
  }, [tilstand])
  const gemte = valgFraRaekke(setup?.valg)
  const aktuelle = valg ?? gemte
  const run = async work => {
    if (busy) return
    setBusy(true)
    try { await work() } catch { setMessage('Det lykkedes ikke. Prøv igen.') } finally { setBusy(false) }
  }
  const stoette = () => {
    const support = pushSupport(env.current)
    if (support === 'ios-home-screen') return 'På iPhone virker push kun, når Entropi ligger på hjemmeskærmen. Tryk på Del i Safari, vælg Føj til hjemmeskærm, og åbn Entropi derfra.'
    if (support === 'denied') return 'Telefonen har sagt nej til notifikationer for Entropi. Slå dem til i telefonens indstillinger først.'
    if (support !== 'ok') return 'Denne browser kan ikke modtage push.'
    return null
  }
  const tilmeld = async () => {
    const fejl = stoette()
    if (fejl) { setMessage(fejl); return null }
    const publicKey = await hentOffentligNoegle(client)
    if (!publicKey) { setMessage('Funktionen u8-push er ikke udrullet endnu, eller den har ingen nøgle. Kontakten blev ikke slået til.'); return null }
    const registration = await registrationOf(env.current)
    return { publicKey, registration }
  }
  const svarTekst = result => result === 'denied' ? 'Telefonen sagde nej til notifikationer. Du kan slå dem til for Entropi i telefonens indstillinger.'
    : result === 'dismissed' ? 'Push blev ikke slået til. Tryk igen, og vælg Tillad, når telefonen spørger.' : 'Det lykkedes ikke. Prøv igen.'
  const slaaTil = () => run(async () => {
    const klar = await tilmeld()
    if (!klar) return
    const result = await slaaCoachPushTil({ client, coachId, registration: klar.registration, notification: env.current.notification,
      publicKey: klar.publicKey, userAgent: env.current.navigator?.userAgent, valg: aktuelle })
    if (result === 'on') {
      const sub = await klar.registration?.pushManager?.getSubscription?.()
      setEndpoint(sub?.endpoint ?? null)
      setSetup(current => ({ ...current, valg: { ...aktuelle, aktiv: true }, enheder: [...new Set([...(current?.enheder ?? []), sub?.endpoint].filter(Boolean))] }))
      setMessage('Push er slået til på denne enhed. Du får ét samlet push, når der er nyt.')
    } else setMessage(svarTekst(result))
  })
  const tilmeldDenne = () => run(async () => {
    const klar = await tilmeld()
    if (!klar) return
    const result = await tilmeldEnhed({ client, coachId, registration: klar.registration, notification: env.current.notification,
      publicKey: klar.publicKey, userAgent: env.current.navigator?.userAgent })
    if (result === 'on') {
      const sub = await klar.registration?.pushManager?.getSubscription?.()
      setEndpoint(sub?.endpoint ?? null)
      setSetup(current => ({ ...current, enheder: [...new Set([...(current?.enheder ?? []), sub?.endpoint].filter(Boolean))] }))
      setMessage('Denne enhed er tilmeldt.')
    } else setMessage(svarTekst(result))
  })
  const slaaFra = () => run(async () => {
    const result = await slaaCoachPushFra({ client, coachId, registration: await registrationOf(env.current), valg: aktuelle })
    if (result === 'off') {
      setSetup(current => ({ ...current, valg: { ...aktuelle, aktiv: false }, enheder: (current?.enheder ?? []).filter(e => e !== endpoint) }))
      setEndpoint(null)
      setMessage('Push er slået fra. Ingen enhed får push, før du slår kontakten til igen.')
    } else setMessage('Det lykkedes ikke. Prøv igen.')
  })
  const gem = () => run(async () => {
    const result = await gemCoachPushValg({ client, coachId, valg: { ...aktuelle, aktiv: true } })
    if (result === 'saved') { setSetup(current => ({ ...current, valg: { ...aktuelle, aktiv: true } })); setValg(null); setMessage('Valgene er gemt.') }
    else setMessage('Valgene blev ikke gemt. Prøv igen.')
  })
  const ret = patch => setValg({ ...aktuelle, ...patch })

  const status = message && h('p', { role: /ikke|nej|ikke klar/.test(message) ? 'alert' : 'status', 'data-coach-push-besked': true, style: tekst }, message)
  const kontakt = (til, disabled) => h('button', { type: 'button', role: 'switch', 'aria-checked': til, 'data-coach-push-kontakt': til ? 'til' : 'fra', disabled: disabled || busy,
    'aria-label': 'Push-notifikationer', onClick: til ? slaaFra : slaaTil, style: { ...(til ? primaer : knap), display: 'flex', alignItems: 'center', gap: 12, width: '100%', marginRight: 0 } },
  h('span', { 'aria-hidden': true, style: { flex: 'none', width: 44, height: 26, borderRadius: 13, background: til ? '#c8923a' : '#3a3a2e', position: 'relative' } },
    h('span', { style: { position: 'absolute', top: 3, left: til ? 21 : 3, width: 20, height: 20, borderRadius: 10, background: '#edeae2' } })),
  h('span', null, h('strong', null, 'Push-notifikationer'), ` · ${til ? 'Til' : 'Fra'}`))
  const ramme = (tilstandsnavn, ...children) => h('section', { 'aria-label': 'Push-notifikationer', 'data-coach-push': tilstandsnavn, style: { paddingInline: 4 } }, ...children)

  if (tilstand === 'loading') return ramme('loading', h('p', { role: 'status', style: tekst }, 'Henter push-indstillinger…'))
  if (tilstand === 'error') return ramme('error', kontakt(false, true), h('p', { role: 'alert', style: tekst }, 'Push-indstillingerne kunne ikke hentes. Prøv igen om lidt.'))
  if (tilstand === 'missing') return ramme('missing', kontakt(false, true),
    h('p', { style: tekst }, 'Push er ikke klar endnu. Det kræver, at migrationen for coach-push er kørt, og at funktionen u8-push er udrullet. Så kan kontakten slås til her.'))
  if (tilstand === 'off') return ramme('off', kontakt(false, false),
    h('p', { style: tekst }, `Slå til, og du får ét samlet push på denne enhed, når en atlet sender en video, en besked eller et check-in med smerte ${gemte.smerte_graense} eller mere. Ikke mellem ${danskTid(gemte.stille_fra)} og ${danskTid(gemte.stille_til)}. Fjerner eller læser du noget i appen, forsvinder tallet på ikonet også.`),
    status)

  const tilmeldt = typeof endpoint === 'string' && (setup.enheder ?? []).includes(endpoint)
  const antalEnheder = (setup.enheder ?? []).length
  return ramme('on', kontakt(true, false),
    h('p', { 'data-coach-push-enhed': tilmeldt ? 'tilmeldt' : 'ikke', style: tekst }, tilmeldt
      ? `Denne enhed er tilmeldt${antalEnheder > 1 ? ` (${antalEnheder} enheder i alt)` : ''}.`
      : `Denne enhed er ikke tilmeldt${antalEnheder ? ` (${antalEnheder} ${antalEnheder === 1 ? 'anden enhed er' : 'andre enheder er'} tilmeldt)` : ''}.`),
    !tilmeldt && h('button', { type: 'button', 'data-coach-push-tilmeld': true, disabled: busy, onClick: tilmeldDenne, style: knap }, 'Tilmeld denne enhed'),
    h('fieldset', { style: { border: 0, padding: 0, margin: '12px 0 0' } },
      h('legend', { style: { ...tekst, margin: 0, color: '#edeae2' } }, 'Giv push ved'),
      ...HAENDELSER.map(({ felt: f, tekst: t }) => h('label', { key: f, style: { display: 'flex', alignItems: 'center', gap: 10, minHeight: 44 } },
        h('input', { type: 'checkbox', 'data-coach-push-valg': f, checked: aktuelle[f] === true, disabled: busy, onChange: e => ret({ [f]: e.target.checked }) }),
        f === 'checkin_smerte' ? h('span', null, t, ' ', h('select', { 'aria-label': 'Smertegrænse', 'data-coach-push-valg': 'smerte_graense', value: aktuelle.smerte_graense, disabled: busy || aktuelle.checkin_smerte !== true,
          onChange: e => ret({ smerte_graense: Number(e.target.value) }), style: { ...felt, minWidth: 60, marginTop: 0, minHeight: 36, padding: '0 8px' } },
        ...SMERTE_GRAENSER.map(g => h('option', { key: g, value: g }, `${g}/10`))), ' eller mere') : t))),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 8 } },
      h('label', { style: { ...tekst, display: 'block', margin: 0, color: '#edeae2' } }, 'Stille fra',
        h('select', { 'data-coach-push-valg': 'stille_fra', value: aktuelle.stille_fra, disabled: busy, onChange: e => ret({ stille_fra: e.target.value }), style: { ...felt, display: 'block' } },
          ...STILLE_TIDER.map(t => h('option', { key: t, value: t }, danskTid(t))))),
      h('label', { style: { ...tekst, display: 'block', margin: 0, color: '#edeae2' } }, 'til',
        h('select', { 'data-coach-push-valg': 'stille_til', value: aktuelle.stille_til, disabled: busy, onChange: e => ret({ stille_til: e.target.value }), style: { ...felt, display: 'block' } },
          ...STILLE_TIDER.map(t => h('option', { key: t, value: t }, danskTid(t)))))),
    h('p', { style: tekst }, aktuelle.stille_fra === aktuelle.stille_til ? 'Ingen stille timer: push hele døgnet.' : `Intet push mellem ${danskTid(aktuelle.stille_fra)} og ${danskTid(aktuelle.stille_til)}. Det nye samles og kommer bagefter.`),
    valg && h('button', { type: 'button', 'data-coach-push-gem': true, disabled: busy, onClick: gem, style: primaer }, 'Gem valg'),
    status)
}
