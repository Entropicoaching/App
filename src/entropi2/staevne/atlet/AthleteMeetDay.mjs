import { createElement as h, useId, useState } from 'react'
import { LIFTS } from '../meetModel.mjs'
import { OUTCOMES, emptyResults, planFingerprint, readPlans, summarize } from './athleteMeetModel.mjs'
import { clearDraft, draftKey, loadDraft, moveLegacyDraft, saveDraft } from './athleteMeetDraft.mjs'

const kgText = value => String(value).replace('.', ',')
const style = {
  page: { maxWidth: '32rem', marginInline: 'auto', padding: '1rem', boxSizing: 'border-box',
    background: '#1c1c18', color: '#edeae2', fontFamily: 'Arial, sans-serif', lineHeight: 1.5, overflowWrap: 'anywhere' },
  control: { minHeight: 48, minWidth: 48, maxWidth: '100%', boxSizing: 'border-box', padding: 12,
    font: 'inherit', background: '#262621', color: '#edeae2', border: '1px solid #929083', borderRadius: 8 },
  options: { display: 'flex', flexWrap: 'wrap', gap: 8 },
  fieldset: { minWidth: 0, marginBlock: 16, padding: 12, border: '1px solid #929083', borderRadius: 8 },
}
const page = (...children) => h('section', { 'aria-label': 'Atletens stævnedag', style: style.page }, h('h2', null, 'Stævnedag'), ...children)
const planMessage = (lift, plan) => h('p', { key: lift, role: plan.status === 'error' ? 'alert' : 'status' },
  plan.status === 'error' ? `Coachens plan for ${LIFTS[lift]} kunne ikke vises. Bed din coach kontrollere planen.` : `Ingen plan for ${LIFTS[lift]} endnu.`)

// Strict opt-in before inspecting any other prop. No backend here; the host may supply onSend (ordre 2958).
export default function AthleteMeetDay(props = {}) {
  if (props.enabled !== true) return null
  if (props.error) return page(h('p', { role: 'alert' }, 'Stævneplanen kunne ikke indlæses. Prøv at hente den igen.'))
  const plans = readPlans(props.plans)
  if (!Object.keys(LIFTS).some(lift => plans[lift].status === 'ready'))
    return page(...Object.keys(LIFTS).map(lift => planMessage(lift, plans[lift])))
  // Ordre 3212: planversionen er ikke en del af kladdenøglen; den bruges kun til at flytte en gammel kladde.
  const key = draftKey(props.athleteId, props.meetId)
  if (!key) return page(h('p', { role: 'alert' }, 'Vælg en atlet og et stævne for at åbne stævnedagen.'))
  const fingerprint = planFingerprint(plans)
  return h(ScopedDay, { key: JSON.stringify([key, fingerprint]), draftStorageKey: key, fingerprint, plans, storage: props.storage,
    legacy: [props.athleteId, props.meetId, props.planRevision],
    onSend: typeof props.onSend === 'function' ? props.onSend : null })
}

// Ordre 2958: svar fra onSend ({ status }) som rolig tekst; forsøgene bliver i kladden uanset svar.
const SEND_TEXT = {
  sending: 'Sender til din coach …',
  sent: 'Sendt til din coach. Forsøgene bliver også her på telefonen; ret og send igen, hvis noget er forkert.',
  empty: 'Markér mindst ét godkendt forsøg, før du sender.',
  coach: 'Din coach har allerede registreret stævnet. Dine forsøg er gemt her på telefonen.',
  unavailable: 'Afsendelse er ikke klar endnu. Dine forsøg er gemt som kladde på telefonen.',
  error: 'Forsøgene kunne ikke sendes lige nu. De er gemt her på telefonen. Prøv igen om lidt.',
}

function ScopedDay({ draftStorageKey, fingerprint, plans, storage, onSend, legacy }) {
  const prefix = useId()
  const [{ status: send, rev }, setSend] = useState({ status: null, rev: 0 })
  const open = () => { moveLegacyDraft(...legacy, storage); return { ...loadDraft(draftStorageKey, fingerprint, storage), storage } }
  const [state, setState] = useState(open)
  // Changing a supplied storage adapter cannot copy answers from the prior one.
  if (state.storage !== storage) {
    setState(open())
    return null
  }
  const { results, status } = state
  const persist = next => setState({ results: next, storage,
    status: saveDraft(draftStorageKey, fingerprint, next, storage) ? 'saved' : 'unavailable' })
  // Kladden gemmes før afsendelse og slettes ikke af svaret.
  const sendToCoach = async () => {
    if (!onSend || send === 'sending') return
    persist(results)
    setSend(s => ({ ...s, status: 'sending' }))
    let answer
    try { answer = await onSend({ plans, results }) } catch { answer = null }
    const done = Object.hasOwn(SEND_TEXT, answer?.status) && answer.status !== 'sending' ? answer.status : 'error'
    // Er forsøgene ændret eller kladden slettet undervejs, er det viste svar ikke længere sandt.
    setSend(s => ({ ...s, status: s.rev === rev || done !== 'sent' ? done : null }))
  }
  const update = (lift, index, outcome) => {
    if (!Object.hasOwn(LIFTS, lift) || !Object.hasOwn(OUTCOMES, outcome) || plans[lift].status !== 'ready') return
    persist({ ...results, [lift]: results[lift].map((value, i) => i === index ? outcome : value) })
    // Et ændret forsøg efter afsendelse er ikke sendt endnu.
    setSend(s => ({ status: s.status === 'sending' ? 'sending' : null, rev: s.rev + 1 }))
  }
  const clear = () => {
    if (clearDraft(draftStorageKey, storage)) {
      setState({ results: emptyResults(), status: 'cleared', storage })
      setSend(s => ({ status: s.status === 'sending' ? 'sending' : null, rev: s.rev + 1 }))
    } else setState({ ...state, status: 'clear-failed' })
  }
  const total = summarize(plans, results)
  const totalText = total.status === 'total' ? `Total: ${kgText(total.sum)} kg`
    : total.status === 'provisional-total' ? `Foreløbig total: ${kgText(total.sum)} kg`
      : total.status === 'partial' ? `Foreløbig sum: ${kgText(total.sum)} kg. Total kræver et godkendt forsøg i alle tre løft.`
        : total.status === 'no-total' ? 'Ingen total: mindst ét løft er uden godkendte forsøg.' : 'Ingen godkendte forsøg endnu.'
  const message = {
    saved: 'Kladde gemt på denne enhed.',
    unavailable: 'Kladden kunne ikke læses eller gemmes. Ændringer bliver kun her, mens visningen er åben. Prøv Gem kladde igen.',
    replanned: 'Coachen har rettet planen, dine forsøg er bevaret.',
    'replanned-partial': 'Coachen har rettet planen, dine forsøg er bevaret. Forsøg med ændret vægt eller fjernet løft er lagt til side.',
    changed: 'Coachens plan er ændret. Tidligere afgørelser er lagt til side; registrér dem igen.',
    'clear-failed': 'Kladden kunne ikke slettes. Afgørelserne er bevaret. Prøv igen.',
    cleared: 'Kladden er slettet fra denne enhed.',
  }[status] ?? 'Ingen kladde gemt endnu.'
  // Lifts without a plan (not in the meet type) are hidden; a broken plan still says so.
  const shown = Object.keys(LIFTS).filter(lift => plans[lift].status !== 'empty')
  const current = shown.find(lift => plans[lift].status === 'ready' && results[lift].includes('pending'))
  const liftSection = lift => {
    const plan = plans[lift]
    return h('section', { key: lift, 'aria-label': LIFTS[lift], 'data-i-gang': lift === current ? '' : undefined },
      h('h3', null, LIFTS[lift] + (lift === current ? ' · i gang' : '')),
      plan.status !== 'ready' ? planMessage(lift, plan) : h('div', null,
        h('details', null,
          h('summary', { style: { ...style.control, cursor: 'pointer' } }, `Opvarmning${plan.openerTime ? ` · åbner kl. ${plan.openerTime}` : ''}`),
          !plan.openerTime && h('p', null, 'Åbnertid mangler. Tiderne er relative til åbneren.'),
          plan.warmup.length ? h('ol', null, ...plan.warmup.map((set, index) => h('li', { key: index },
            `${kgText(set.kg)} kg × ${set.reps} · ${set.minutesBefore} min før åbner${set.time ? ` · kl. ${set.time}${set.previousDay ? ' (dagen før)' : ''}` : ''}`)))
            : h('p', null, 'Ingen opvarmningssæt i coachens plan. Aftal opvarmning med coachen.')),
        ...plan.attempts.map((kg, index) => h('fieldset', { key: index, style: lift === current ? { ...style.fieldset, borderColor: '#c8923a' } : style.fieldset },
          h('legend', null, `${LIFTS[lift]} · forsøg ${index + 1} · ${kgText(kg)} kg`),
          h('div', { style: style.options }, ...Object.entries(OUTCOMES).map(([value, label]) => {
            const id = `${prefix}-${lift}-${index}-${value}`
            return h('label', { key: value, htmlFor: id, style: { ...style.control, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' } },
              h('input', { id, type: 'radio', name: `${prefix}-${lift}-${index}`, value, checked: results[lift][index] === value,
                onChange: () => update(lift, index, value) }), label)
          }))))))
  }
  return page(
    h('p', null, onSend
      ? 'Coachens valgte forsøg. Afgørelser gemmes automatisk som kladde på telefonen. Tryk Send til coach, når forsøgene er afgjort. På en delt enhed kan andre se kladden.'
      : 'Coachens valgte forsøg. Afgørelser gemmes automatisk som lokal kladde og sendes ikke til din coach. På en delt enhed kan andre se kladden.'),
    h('p', { role: 'status', 'aria-label': 'Total', 'aria-live': 'polite' }, totalText),
    ...shown.map(liftSection),
    h('p', { role: status === 'unavailable' || status === 'clear-failed' ? 'alert' : 'status', 'aria-live': 'polite' }, message),
    onSend && h('div', { 'data-staevne-send': '' },
      h('button', { type: 'button', style: { ...style.control, width: '100%', borderColor: '#c8923a', fontWeight: 600 },
        disabled: send === 'sending', onClick: sendToCoach }, 'Send til coach'),
      send && h('p', { role: 'status', 'aria-live': 'polite' }, SEND_TEXT[send])),
    h('details', null, h('summary', { style: { ...style.control, cursor: 'pointer' } }, 'Kladde'),
      h('div', { style: style.options },
        h('button', { type: 'button', style: style.control, onClick: () => persist(results) }, 'Gem kladde'),
        h('button', { type: 'button', style: style.control, onClick: clear }, 'Slet kladde'))))
}
