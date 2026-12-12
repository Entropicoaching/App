import { createElement as h, useRef, useState } from 'react'
import { coachNoteRows } from './coachNotes.mjs'

const field = { width: '100%', boxSizing: 'border-box', padding: '0.7rem', minHeight: 44,
  color: '#edeae2', background: '#141410', border: '1px solid #7a7770', font: 'inherit' }

export default function CoachNotesPage({ athlete, onAddNote }) {
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const busy = useRef(false)
  // select('*') uden kolonnen giver rækker uden nøglen notes: skjul stille.
  const missing = athlete && typeof athlete === 'object' && 'id' in athlete && !('notes' in athlete)
  const rows = coachNoteRows(athlete.notes, query)
  async function add(event) {
    event.preventDefault()
    if (busy.current || !draft.trim() || typeof onAddNote !== 'function') return
    busy.current = true
    setSaving(true)
    setStatus('')
    try {
      if (await onAddNote(draft) === true) {
        setDraft('')
        setStatus('Noten er gemt.')
      } else setStatus('Noten blev ikke gemt. Prøv igen.')
    } catch (error) {
      if (error?.notesUnavailable === true) { setUnavailable(true); return }
      setStatus('Noten blev ikke gemt. Din tekst er bevaret. Genindlæs profilen og prøv igen.')
    } finally { busy.current = false; setSaving(false) }
  }
  // Ordre 3937: tom fane forvirrer; én linje siger, hvorfor noter ikke kan bruges endnu.
  if (unavailable || missing) return h('p', { role: 'status', 'data-noter-mangler': '', style: { color: '#7a7770', lineHeight: 1.6 } },
    'Noter er ikke klar endnu. Kolonnen til noter mangler i databasen, så der kan hverken læses eller skrives noter.')
  return h('section', { 'aria-label': 'Coachens noter', style: { color: '#edeae2', minWidth: 0 } },
    h('h2', null, 'Coachens noter'),
    h('label', null, 'Søg i noter', h('input', { type: 'search', value: query, style: field,
      onChange: event => setQuery(event.target.value) })),
    query.trim() && h('button', { type: 'button', onClick: () => setQuery(''),
      style: { ...field, width: 'auto', marginTop: '0.5rem', cursor: 'pointer' } }, 'Nulstil søgning'),
    h('div', { role: 'status', 'aria-live': 'polite' }, status),
    rows.length ? h('ol', { style: { paddingLeft: '1.4rem' } }, rows.map(row =>
      h('li', { key: row.id, style: { marginBlock: '1rem', overflowWrap: 'anywhere' } },
        row.date ? h('time', { dateTime: row.date }, new Date(row.date).toLocaleString('da-DK')) : null,
        h('p', { style: { whiteSpace: 'pre-wrap' } }, row.text))))
      : h('p', null, query.trim() ? 'Ingen noter matcher din søgning.' : 'Ingen noter endnu.'),
    h('form', { onSubmit: add },
      h('label', null, 'Ny note', h('textarea', { value: draft, maxLength: 10000, rows: 5, disabled: saving,
        style: { ...field, resize: 'vertical' }, onChange: event => setDraft(event.target.value) })),
      h('button', { type: 'submit', disabled: saving || !draft.trim() || typeof onAddNote !== 'function',
        style: { ...field, cursor: 'pointer', marginTop: '0.75rem' } }, saving ? 'Gemmer...' : 'Gem note')))
}
