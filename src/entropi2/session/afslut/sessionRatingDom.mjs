// Ordre 2980: passet slutter med én rolig vurdering, 1 til 5. Ét tryk på et tal gemmer; noten er valgfri.
// Rent DOM: kalderen ejer tilstanden (rating, note, status) og selve skrivningen.
export const RATING_NOTE_LIMIT = 280
export const RATING_VALUES = Object.freeze([1, 2, 3, 4, 5])

// status: 'idle' | 'saving' | 'saved' | 'queued' | 'failed' | 'skipped'. Sprunget over giver ingen linje.
// Ordre 3372: 'queued' = lagt i køen ved netfejl; vises som valgt med "Gemmes, når du er online".
export function createSessionRating(doc, { state, onRate, onNote, onNoteCommit, onSkip, action = run => run }) {
  if (state.status === 'skipped') return null
  const el = (tag, text, attrs = {}) => {
    const node = doc.createElement(tag)
    if (text != null) node.textContent = String(text)
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
    return node
  }
  const busy = state.status === 'saving'
  const box = el('section', null, { class: 'card', 'aria-label': 'Vurdering af passet', 'data-session-rating': '' })
  box.append(el('h2', 'Hvordan gik passet?'))
  const row = el('div', null, { class: 'rpe-row', role: 'group', 'aria-label': '1 er dårligt, 5 er rigtig godt' })
  for (const value of RATING_VALUES) {
    const button = el('button', value, { type: 'button', 'data-rating': value,
      'aria-pressed': String(state.rating === value && state.status !== 'failed') })
    button.disabled = busy
    button.addEventListener('click', action(() => onRate(value)))
    row.append(button)
  }
  box.append(row)
  const fold = el('details', null, { 'data-detail': 'rating-note' })
  const label = el('label', `Note til coachen (valgfri, højst ${RATING_NOTE_LIMIT} tegn)`)
  const note = el('textarea', null, { rows: '2', maxlength: RATING_NOTE_LIMIT, 'data-field': 'rating-note' })
  note.value = state.note || ''
  note.addEventListener('input', () => onNote(note.value))
  // Ordre 3181: en note skrevet efter tallet gemmes, når feltet forlades (change), ellers tabes den.
  if (typeof onNoteCommit === 'function') note.addEventListener('change', action(() => onNoteCommit()))
  label.append(note); fold.append(el('summary', 'Tilføj en note'), label)
  if (state.status === 'saved' && (state.note || '') !== (state.savedNote ?? '')) fold.setAttribute('open', '')
  box.append(fold)
  if (state.status === 'saving') box.append(el('p', 'Gemmer…', { role: 'status', class: 'hint' }))
  else if (state.status === 'saved' && (state.note || '') !== (state.savedNote ?? '')) box.append(el('p', `Gemt: ${state.rating} af 5. Noten gemmes, når du forlader feltet.`, { role: 'status', class: 'hint' }))
  else if (state.status === 'saved') box.append(el('p', `Gemt: ${state.rating} af 5`, { role: 'status', class: 'hint' }))
  else if (state.status === 'queued') box.append(el('p', `${state.rating} af 5. Gemmes, når du er online`, { role: 'status', class: 'hint', 'data-rating-queued': '' }))
  else if (state.status === 'failed') box.append(el('p', 'Ikke gemt, prøv igen', { role: 'alert' }))
  if (state.status !== 'saved' && state.status !== 'queued') {
    const skip = el('button', 'Spring over', { type: 'button', 'data-rating-skip': '' })
    skip.disabled = busy
    skip.addEventListener('click', action(() => onSkip()))
    box.append(skip)
  }
  return box
}
