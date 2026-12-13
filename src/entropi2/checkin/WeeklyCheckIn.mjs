import { createElement as h, useId, useState } from 'react'
import { COMMENT_LIMIT, PAIN_WHERE_LIMIT, clearDraft, draftKey, emptyDraft, parseWeight, saveDraft, validDraft, weightError } from './weeklyDraft.mjs'
import { loadSuggestedDraft } from './weeklySuggestions.mjs'
import { clearPendingSend, rowFromDraft, sentDate } from './weeklySend.mjs'

const styles = {
  page: { maxWidth: 480, margin: '0 auto', padding: 20, boxSizing: 'border-box',
    background: '#1c1c18', color: '#edeae2', fontFamily: "'IBM Plex Sans', Arial, sans-serif", overflowWrap: 'anywhere' },
  title: { fontFamily: "'Playfair Display', Georgia, serif", fontSize: 28 },
  field: { display: 'grid', gap: 8, marginBottom: 20 },
  input: { minHeight: 48, width: '100%', boxSizing: 'border-box', padding: 12,
    font: 'inherit', color: '#edeae2', background: '#262621', border: '1px solid #929083', borderRadius: 8 },
  button: { minHeight: 48, minWidth: 48, padding: '12px 20px', font: 'inherit',
    border: '1px solid #929083', borderRadius: 8, cursor: 'pointer' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: 12 },
  primary: { background: '#edeae2', color: '#16160f', fontWeight: 700 },
  small: { minHeight: 44, padding: '8px 14px', fontSize: 14, background: 'transparent', color: '#edeae2' },
  text: { lineHeight: 1.5 },
  scale: { display: 'grid', gap: 6 },
  pick: { minHeight: 48, minWidth: 0, padding: 0, font: 'inherit', color: '#edeae2', background: '#262621',
    border: '1px solid #929083', borderRadius: 8, cursor: 'pointer' },
  picked: { background: '#edeae2', color: '#16160f', fontWeight: 700 },
  fejl: { margin: 0, color: '#f2b8a8', lineHeight: 1.5 },
}
const scoreFields = [
  ['energy', 'Energi', 1, 5, '1 = meget lav energi · 5 = meget høj energi'],
  ['stress', 'Stress', 1, 5, '1 = meget lidt stress · 5 = meget høj stress'],
  ['pain', 'Smerte', 0, 10, '0 = ingen smerte · 10 = værst tænkelige smerte'],
]
const ugedage = ['søn.', 'man.', 'tirs.', 'ons.', 'tors.', 'fre.', 'lør.']
const maaneder = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
// "2026-12-07" -> "man. 7. dec."; uden Intl, så teksten er ens på alle telefoner.
const ugeDato = weekStart => {
  const [y, m, d] = weekStart.split('-').map(Number)
  return `${ugedage[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d}. ${maaneder[m - 1]}`
}
const komma = value => String(value).replace('.', ',')
const vejedag = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
// Ordre 4156: kvitteringen nævner det, coachen fik, i samme form som coachens linje ("smerte 6/10").
export function kvitteringTekst(draft) {
  if (!draft) return null
  const has = name => typeof draft[name] === 'string' && draft[name].trim() !== ''
  const where = Number(draft.pain) > 0 && has('painWhere') ? ` (${draft.painWhere.trim()})` : ''
  const parts = [
    has('sleep') && `søvn ${komma(draft.sleep)} t`,
    has('energy') && `energi ${draft.energy}/5`,
    has('stress') && `stress ${draft.stress}/5`,
    has('pain') && `smerte ${draft.pain}/10${where}`,
    parseWeight(draft.weight) !== null && `vægt ${komma(parseWeight(draft.weight))} kg`,
    has('comment') && 'kommentar',
  ].filter(Boolean)
  return parts.length ? `Din coach har fået: ${parts.join(', ')}.` : null
}

// The host must explicitly enable and supply an authorized athlete id and the
// Monday of the selected week. No flag, identity, clock or backend is read here.
// Ordre 2949: med send (async draft => { state, sentAt }) bliver den primære knap "Send til coach";
// kladden gemmes først på telefonen, så en fejlet afsendelse aldrig taber svarene. Uden send: kun kladde.
export default function WeeklyCheckIn(props = {}) {
  if (props.enabled !== true) return null
  const { athleteId, weekStart, storage, showHeading = true, onSaved, onCleared, prefill } = props
  const send = typeof props.send === 'function' ? props.send : null
  const sendStatus = send ? props.sendStatus ?? null : null
  const key = draftKey(athleteId, weekStart)
  if (!key) return h('p', { role: 'status' }, 'Vælg en atlet og en gyldig uge for at åbne check-in.')
  // A changed athlete/week remounts the inner form, preventing draft leakage.
  return h(ScopedDraft, { key, draftStorageKey: key, athleteId, weekStart, storage, showHeading, onSaved, onCleared, send, sendStatus, prefill })
}

// Ordre 2974: prefill ({ draft, facts }) er det, appen allerede ved om ugen. Felterne udfyldes kun, når ugens
// kladde er tom, og står som forslag, til atleten gemmer eller sender; facts står som linjer over formen.
function withPrefill(loaded, prefill) {
  const fields = prefill?.draft && typeof prefill.draft === 'object' ? Object.keys(prefill.draft).filter(name => name in loaded.draft) : []
  if (loaded.status !== 'empty' || !fields.length) return { ...loaded, prefilled: [] }
  const draft = { ...loaded.draft, ...Object.fromEntries(fields.map(name => [name, String(prefill.draft[name])])) }
  if (!validDraft(draft)) return { ...loaded, prefilled: [] }
  return { ...loaded, draft, suggested: [...new Set([...loaded.suggested, ...fields])], prefilled: fields }
}

function ScopedDraft({ draftStorageKey, athleteId, weekStart, storage, showHeading, onSaved, onCleared, send, sendStatus, prefill }) {
  const id = useId()
  const initial = () => ({ ...withPrefill(loadSuggestedDraft(athleteId, weekStart, storage), prefill), storage,
    sentAt: sendStatus?.state === 'sent' ? sendStatus.at : null })
  const [state, setState] = useState(initial)
  // React retries this render with the new adapter before committing children.
  if (state.storage !== storage) {
    setState(initial())
    return null
  }
  // Ordre 3105: dagsformen kan nå frem, efter formen er vist (check-in under Mere); den udfyldes stadig kun i en tom,
  // urørt kladde, så atletens egne svar aldrig skrives over.
  if (state.status === 'empty' && !state.prefilled?.length && prefill?.draft) {
    const late = withPrefill(state, prefill)
    if (late.prefilled.length) {
      setState(late)
      return null
    }
  }
  // Ordre 4156: et fejlet Send (fx uden net) er sendt igen af Hjem, da nettet kom; formen viser det uden genåbning.
  if (state.status === 'send-failed' && sendStatus?.state === 'sent' && sendStatus.resend !== true && sendStatus.at !== state.sentAt) {
    setState({ ...state, status: 'sent', sendFailed: false, sentAt: sendStatus.at, sentDraft: state.draft })
    return null
  }
  const { draft, status, previous, suggested, sentAt, prefilled = [], sendFailed = false, weightTouched = false, sentDraft = null } = state
  const facts = Array.isArray(prefill?.facts) ? prefill.facts.filter(f => typeof f === 'string' && f.trim()) : []
  const update = (field, value) => {
    const next = { ...draft, [field]: value }
    // Ordre 4156: fjernes smerten (tryk igen eller 0), forsvinder stedet med; vægten husker sin vejedag.
    if (field === 'pain' && !(Number(value) > 0)) next.painWhere = ''
    if (field === 'weight') next.weightDay = value.trim() ? vejedag() : ''
    setState({ ...state, draft: next, suggested: suggested.filter(name => name !== field),
      status: validDraft(next) ? 'dirty' : 'invalid' })
  }
  const sendNow = async event => {
    event.preventDefault()
    if (status === 'sending') return
    if (!validDraft(draft)) return setState({ ...state, status: 'invalid', weightTouched: true })
    if (!rowFromDraft(athleteId, weekStart, draft) && parseWeight(draft.weight) === null) return setState({ ...state, status: 'send-empty' })
    const saved = saveDraft(draftStorageKey, draft, storage)
    setState({ ...state, suggested: saved ? [] : suggested, status: 'sending', localSaved: saved })
    let result
    try { result = await send(draft) } catch { result = { state: 'error' } }
    // Ordre 3198 (F32): en tom kladde er ikke et fejlet Send.
    const next = result?.state === 'sent' ? 'sent' : result?.state === 'missing' ? (saved ? 'saved' : 'unavailable')
      : result?.state === 'empty' ? 'send-empty' : 'send-failed'
    // Ordre 3401: rettede atleten et felt, mens Send ventede, er den nye værdi hverken sendt eller gemt.
    const shown = current => current.draft === draft ? next : next === 'sent' ? 'sent-changed' : next === 'send-failed' ? 'dirty' : next
    setState(current => ({ ...current, suggested: saved ? [] : current.suggested, status: shown(current),
      sendFailed: next === 'sent' ? false : current.sendFailed || next === 'send-failed',
      sentDraft: next === 'sent' ? draft : current.sentDraft,
      sentAt: next === 'sent' ? result.sentAt ?? new Date().toISOString() : current.sentAt }))
    if ((next === 'sent' || next === 'saved') && typeof onSaved === 'function') onSaved()
  }
  const submit = event => {
    event.preventDefault()
    const saved = validDraft(draft) && saveDraft(draftStorageKey, draft, storage)
    setState({ ...state, suggested: saved ? [] : suggested, weightTouched: true,
      status: saved ? 'saved' : validDraft(draft) ? 'unavailable' : 'invalid' })
    if (saved && typeof onSaved === 'function') onSaved()
  }
  const clear = () => {
    if (clearDraft(draftStorageKey, storage)) {
      // Ordre 3198 (F32): et ventende Send forsvinder med kladden.
      if (send) clearPendingSend(athleteId, weekStart, storage)
      setState({ ...state, draft: emptyDraft(), suggested: [], status: 'cleared' })
      if (typeof onCleared === 'function') onCleared()
    } else setState({ ...state, status: 'clear-failed' })
  }
  const label = (name, title, hint, input) => h('div', { key: name, style: styles.field },
    h('label', { id: `${id}-${name}-label`, htmlFor: `${id}-${name}` }, title),
    h('small', { id: `${id}-${name}-hint`, style: styles.text }, hint,
      // Ordre 3052: med Send gemmes svarene ved afsendelse, så "ikke gemt" står kun i kladde-tilstanden.
      suggested.includes(name) ? prefilled.includes(name) ? ` Forslag fra din dagsform denne uge${send ? '.' : ' · ikke gemt.'}`
        : ` Forslag fra sidste uges lokale kladde${send ? '.' : ' · ikke gemt.'}` : ''), input,
    previous && previous[name] !== '' ? h('button', { type: 'button', style: styles.button,
      'aria-label': `Samme som sidst: ${title}`, onClick: () => update(name, previous[name]) }, 'Samme som sidst') : null)
  const inputProps = name => ({ id: `${id}-${name}`, name, value: draft[name], style: styles.input,
    'aria-describedby': `${id}-${name}-hint`, onChange: event => update(name, event.target.value) })
  // Ordre 4022: samme knaprække som dagsformen (DayFeeling); tryk på det valgte tal fjerner svaret ("Ikke besvaret").
  const scoreRow = (name, title, min, max) => {
    const count = max - min + 1
    // name, value og onChange står på gruppen, så prøverne kan styre feltet som før.
    return h('div', { id: `${id}-${name}`, name, value: draft[name], role: 'radiogroup', 'aria-labelledby': `${id}-${name}-label`,
      'aria-describedby': `${id}-${name}-hint`, onChange: event => update(name, event.target.value),
      style: { ...styles.scale, gridTemplateColumns: `repeat(${count > 6 ? 6 : count}, minmax(0, 1fr))` } },
      ...Array.from({ length: count }, (_, index) => {
        const value = String(min + index)
        const pressed = draft[name] === value
        return h('button', { key: value, type: 'button', 'aria-pressed': pressed,
          'aria-label': `${title} ${value}`, style: { ...styles.pick, ...(pressed ? styles.picked : {}) },
          onClick: () => update(name, pressed ? '' : value) }, value)
      }))
  }
  const saveLabel = suggested.length ? 'Bekræft forslag og gem kladde' : 'Gem kladde'
  // "4. dec." slutter allerede med punktum.
  const sentText = sentAt ? `Sendt til din coach ${sentDate(sentAt)}`.replace(/([^.])$/, '$1.') : null
  const message = status === 'sending' ? 'Sender til din coach …'
    : status === 'sent' ? `${sentText} Kladden ligger stadig på denne enhed; ret og send igen, hvis noget ændrer sig.`
    : status === 'sent-changed' ? `${sentText} Din seneste ændring er ikke sendt. Tryk Send til coach igen.`
    : status === 'send-failed' ? 'Ikke sendt endnu. Dine svar er gemt på denne enhed, og Send prøves igen, når nettet er tilbage, eller næste gang du åbner appen.'
    : status === 'send-empty' ? 'Udfyld mindst ét felt, før du sender.'
    : send && status === 'saved' ? `Kladde gemt på denne enhed.${sentText ? ` Sidst ${sentText.charAt(0).toLowerCase()}${sentText.slice(1)}` : ' Den er ikke sendt til din coach endnu.'}`
    : status === 'saved' ? 'Kladde gemt på denne enhed. Intet er sendt til din coach.'
    : status === 'unavailable' ? `Kladden kunne ikke læses eller gemmes på enheden. Dine ændringer bliver kun her, mens formularen er åben. Prøv ${saveLabel} igen.`
      // Mens vægten tastes ("8" på vej til "82"), siges intet; beskeden kommer, når feltet forlades eller ved Send.
      : status === 'invalid' && weightError(draft.weight) ? weightTouched ? `${weightError(draft.weight)} Intet er gemt eller sendt.` : ''
      : status === 'invalid' ? 'Tjek felternes intervaller. Ændringerne er ikke gemt.'
        : status === 'clear-failed' ? 'Kladden kunne ikke slettes fra enheden. Dine svar er bevaret. Prøv igen.'
          : status === 'cleared' ? 'Kladden er slettet fra denne enhed.'
            : status === 'dirty' && send && !sendFailed ? ''
            : status === 'dirty' ? `Dine svar er ikke gemt. De bliver kun her, mens formularen er åben. Tryk ${saveLabel} for at bekræfte dem.`
              : prefilled.length ? 'Forslag fra din dagsform. Svar på resten, og send til din coach.'
                : suggested.length ? 'Forslag fra sidste uges lokale kladde. Tjek svarene, og bekræft med ét tryk for at gemme dem for denne uge.'
                  : 'Ingen kladde gemt endnu.'
  // Ordre 3631: fejlede både kladden på enheden og Send, findes svarene kun i formen; sig ikke "gemt".
  const statusText = status === 'send-failed' && state.localSaved === false
    ? 'Ikke sendt, og dine svar kunne ikke gemmes på denne enhed. De står kun her, mens formularen er åben. Tryk Send til coach igen.'
    : message
  const weightFejl = weightTouched ? weightError(draft.weight) : null
  const kvittering = status === 'sent' || status === 'sent-changed' ? kvitteringTekst(sentDraft) : null
  const suggestionText = prefilled.length ? 'Forslag kommer fra din dagsform denne uge. Ret dem, hvis ugen føltes anderledes.'
    : 'Forslag vises kun, hvis sidste uges kladde findes på denne enhed.'
  const pasFact = facts.find(fact => fact.startsWith('Pas:'))
  const otherFacts = facts.filter(fact => fact !== pasFact)
  return h('section', { style: styles.page,
    'aria-labelledby': showHeading ? `${id}-title` : undefined,
    'aria-label': showHeading ? undefined : 'Ugentligt check-in' },
    showHeading && h('h2', { id: `${id}-title`, style: styles.title }, 'Ugentligt check-in'),
    // Ordre 3052: med Send står kun én linje før første felt; kladdeteksten ligger i en lukket fold under knapperne.
    send ? h('p', { style: { ...styles.text, marginBottom: 16 }, 'data-checkin-linje': '' },
      [`Uge fra ${ugeDato(weekStart)}`, pasFact, 'alle felter er valgfrie'].filter(Boolean).join(' · ')) : null,
    send ? null : h('p', { style: styles.text }, `Ugen fra ${weekStart.split('-').reverse().join('.')}. Tænk på ugen som helhed.`),
    send ? null : h('p', { style: styles.text }, `Alle felter er valgfrie. Svar gemmes kun som kladde på denne enhed, når du trykker ${saveLabel}. De deles ikke med din coach. På en delt enhed kan andre have adgang til kladden.`),
    send ? null : factList(facts),
    send ? null : h('p', { style: styles.text }, suggestionText),
    h('form', { onSubmit: send ? sendNow : submit },
      label('sleep', 'Søvn (timer pr. nat)', 'Dit gennemsnit for ugen · 0–24 timer i halve timer.',
        h('input', { ...inputProps('sleep'), type: 'number', min: 0, max: 24, step: 0.5, inputMode: 'decimal' })),
      ...scoreFields.map(([name, title, min, max, hint]) => label(name, title, hint, scoreRow(name, title, min, max))),
      // Ordre 4156: stedet hører til smerten og vises kun ved 1 til 10; tryk på det valgte tal fjerner begge.
      Number(draft.pain) > 0 ? label('painWhere', 'Hvor gør det ondt?', `Valgfrit · fx venstre knæ · tryk på ${draft.pain} igen for at fjerne smerten.`,
        h('input', { ...inputProps('painWhere'), type: 'text', maxLength: PAIN_WHERE_LIMIT, autoComplete: 'off' })) : null,
      label('weight', 'Kropsvægt (kg)', 'Valgfrit · fx 82,4 · går til din vægtlog.',
        h('input', { ...inputProps('weight'), type: 'text', inputMode: 'decimal', autoComplete: 'off',
          'aria-invalid': weightFejl ? true : undefined,
          'aria-describedby': weightFejl ? `${id}-weight-hint ${id}-weight-fejl` : `${id}-weight-hint`,
          onBlur: () => { if (!weightTouched) setState(current => ({ ...current, weightTouched: true })) } })),
      weightFejl ? h('p', { id: `${id}-weight-fejl`, style: { ...styles.fejl, marginTop: -12, marginBottom: 20 }, 'data-checkin-vaegt-fejl': '' }, weightFejl) : null,
      label('comment', 'Kommentar', `Valgfrit · højst ${COMMENT_LIMIT} tegn.`,
        h('textarea', { ...inputProps('comment'), maxLength: COMMENT_LIMIT, rows: 4 })),
      h('p', { role: 'status', 'aria-live': 'polite', style: styles.text }, statusText),
      kvittering ? h('p', { style: { ...styles.text, marginTop: 0 }, 'data-checkin-kvittering': '' }, kvittering) : null,
      send ? h('div', { style: styles.actions },
        h('button', { type: 'submit', style: { ...styles.button, ...styles.primary }, disabled: status === 'sending' }, 'Send til coach'),
        h('button', { type: 'button', style: { ...styles.button, ...styles.small }, onClick: submit }, saveLabel),
        h('button', { type: 'button', style: { ...styles.button, ...styles.small }, onClick: clear }, 'Slet kladde'))
        : h('div', { style: styles.actions },
          h('button', { type: 'submit', style: styles.button }, saveLabel),
          h('button', { type: 'button', style: styles.button, onClick: clear }, 'Slet kladde'))),
    send ? h('details', { style: { ...styles.text, marginTop: 16 }, 'data-checkin-om-kladden': '' },
      h('summary', { style: { cursor: 'pointer', minHeight: 48 } }, 'Om kladden'),
      h('p', null, 'Svarene ligger som kladde på denne enhed, indtil du trykker Send til coach. Du kan sende igen samme uge for at rette. På en delt enhed kan andre have adgang til kladden.'),
      factList(otherFacts),
      suggested.length || prefilled.length ? h('p', null, suggestionText) : null) : null)
}

const factList = facts => facts.length ? h('ul', { style: { ...styles.text, paddingInlineStart: 20 }, 'aria-label': 'Det ved appen allerede', 'data-checkin-fakta': '' },
  ...facts.map(fact => h('li', { key: fact }, fact))) : null
