import { createElement as h, useState } from 'react'
import { readCoachTemplates, saveCoachTemplates } from './coachTemplateMessages.mjs'

// Ordre 3951: coachen opretter, retter, fjerner og flytter egne favoritsvar. Samme lokale nøgle som 3920; ingen ny tabel.
export const FAVORIT_MAX = 300
export const FAVORIT_CHANGED_EVENT = 'entropi-favoritsvar-changed'

const nameFrom = text => { const t = text.trim().replace(/\s+/g, ' '); return t.length > 40 ? t.slice(0, 39).trimEnd() + '…' : t }
const cleanText = text => {
  if (typeof text !== 'string' || !text.trim()) throw Error('Skriv en tekst.')
  if (text.trim().length > FAVORIT_MAX) throw Error(`Højst ${FAVORIT_MAX} tegn.`)
  return text.trim()
}
const row = text => ({ name: nameFrom(text), text })

export function createFavoritsvarStore(storage, coachId, notify = () => {}) {
  const list = () => { try { return readCoachTemplates(storage, coachId) } catch { return [] } }
  const save = rows => { saveCoachTemplates(storage, coachId, rows); notify(); return rows }
  return {
    list,
    add: text => save([...list(), row(cleanText(text))]),
    update: (index, text) => { const rows = list(); if (!rows[index]) throw Error('Svaret findes ikke.'); rows[index] = row(cleanText(text)); return save(rows) },
    remove: index => save(list().filter((_, i) => i !== index)),
    move: (index, delta) => {
      const rows = list(), to = index + delta
      if (!rows[index] || to < 0 || to >= rows.length) return rows
      ;[rows[index], rows[to]] = [rows[to], rows[index]]
      return save(rows)
    }
  }
}

const btn = { minHeight: 44, minWidth: 44, margin: '2px 4px 2px 0' }
const box = { boxSizing: 'border-box', maxWidth: '100%', padding: 8, margin: '4px 0', border: '1px solid #ccc', borderRadius: 8 }
const area = { boxSizing: 'border-box', width: '100%', maxWidth: '100%', minHeight: 64 }

export default function FavoritsvarRet({ coachId, storage = () => globalThis.localStorage, onClose = () => {},
  notify = () => { try { globalThis.dispatchEvent?.(new Event(FAVORIT_CHANGED_EVENT)) } catch { /* ingen vindue */ } } }) {
  const store = createFavoritsvarStore(storage(), coachId, notify)
  const [rows, setRows] = useState(() => store.list())
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(-1)
  const [editText, setEditText] = useState('')
  const [error, setError] = useState('')
  const run = fn => { try { setRows(fn()); setError(''); return true } catch (e) { setError(e?.message || 'Kunne ikke gemmes.'); return false } }
  return h('div', { role: 'group', 'aria-label': 'Ret favoritsvar', 'data-favoritsvar-ret': '', style: { ...box, overflowWrap: 'anywhere' } },
    h('p', { style: { margin: '0 0 4px' } }, rows.length ? 'Dine favoritsvar' : 'Du har ingen egne favoritsvar endnu. Startsvarene vises, til du opretter dit eget.'),
    rows.map((r, i) => h('div', { key: i, style: box },
      editing === i
        ? [h('textarea', { key: 't', 'aria-label': 'Ret tekst', style: area, maxLength: FAVORIT_MAX, value: editText, onChange: e => setEditText(e.target.value) }),
          h('button', { key: 's', type: 'button', style: btn, onClick: () => { if (run(() => store.update(i, editText))) setEditing(-1) } }, 'Gem'),
          h('button', { key: 'c', type: 'button', style: btn, onClick: () => { setEditing(-1); setError('') } }, 'Annullér')]
        : [h('div', { key: 't' }, r.text),
          h('button', { key: 'e', type: 'button', style: btn, onClick: () => { setEditing(i); setEditText(r.text) } }, 'Ret'),
          h('button', { key: 'u', type: 'button', style: btn, disabled: i === 0, 'aria-label': 'Flyt op', onClick: () => run(() => store.move(i, -1)) }, '↑'),
          h('button', { key: 'd', type: 'button', style: btn, disabled: i === rows.length - 1, 'aria-label': 'Flyt ned', onClick: () => run(() => store.move(i, 1)) }, '↓'),
          h('button', { key: 'f', type: 'button', style: btn, onClick: () => { run(() => store.remove(i)); setEditing(-1) } }, 'Fjern')])),
    h('textarea', { 'aria-label': 'Nyt favoritsvar', style: area, maxLength: FAVORIT_MAX, value: draft, placeholder: 'Nyt favoritsvar (højst 300 tegn). {atlet} fyldes med navnet.', onChange: e => setDraft(e.target.value) }),
    h('div', null, `${draft.length}/${FAVORIT_MAX}`),
    error ? h('p', { role: 'alert', style: { margin: '4px 0' } }, error) : null,
    h('button', { type: 'button', style: btn, onClick: () => { if (run(() => store.add(draft))) setDraft('') } }, 'Tilføj'),
    h('button', { type: 'button', style: btn, onClick: onClose }, 'Luk'))
}
