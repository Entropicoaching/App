import { antalOrd } from '../../antalOrd.mjs'
import { warmupName, warmupMinutes, readWarmupDone, writeWarmupDone } from './opvarmningBlok.mjs'

const given = v => v != null && String(v).trim() !== ''
// Ordre 4162: coachens opvarmningsøvelser som én sammenfoldet blok øverst i passet.
// Afkrydsning gemmes kun på telefonen (opvarmningBlok.mjs); onChange tegner passet igen.
export function createWarmupBlock(doc, { session, storage, readOnly = false, onChange = () => {} }) {
  const exercises = session?.opvarmning || []
  const el = (tag, text, attrs = {}) => {
    const node = doc.createElement(tag)
    if (text != null) node.textContent = String(text)
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
    return node
  }
  const done = readWarmupDone(session.id, storage)
  const count = exercises.filter(ex => done.has(String(ex.id))).length, all = count === exercises.length
  const n = `${exercises.length} ${antalOrd(exercises.length, 'øvelse', 'øvelser')}`
  const title = all ? `Opvarmning klaret (${n})`
    : count ? `Opvarmning (${count} af ${n} klaret, ca. ${warmupMinutes(exercises)} min)`
      : `Opvarmning (${n}, ca. ${warmupMinutes(exercises)} min)`
  const block = el('details', null, { class: 'card', 'data-detail': 'opvarmning-blok', 'data-opvarmning-blok': all ? 'klaret' : 'aaben' })
  block.append(el('summary', title))
  const save = ids => { writeWarmupDone(session.id, ids, storage); onChange() }
  const list = el('ul', null, { class: 'e2-opvarmning-blok', style: 'list-style:none;padding:0;margin:0.5rem 0' })
  for (const ex of exercises) {
    const item = el('li', null, { 'data-opvarmning-oevelse': '' })
    const label = el('label', null, { style: 'display:flex;align-items:center;gap:0.75rem;min-height:44px' })
    const box = el('input', null, { type: 'checkbox', style: 'width:24px;height:24px;min-height:0;flex:0 0 24px;margin:0;padding:0' })
    box.checked = done.has(String(ex.id)); box.disabled = readOnly
    box.addEventListener('change', () => {
      const next = new Set(done)
      if (box.checked) next.add(String(ex.id)); else next.delete(String(ex.id))
      save(next)
    })
    const plan = [given(ex.sets) ? `${ex.sets} ×` : null, given(ex.reps) ? ex.reps : null].filter(Boolean).join(' ')
    label.append(box, el('span', [warmupName(ex.name), plan, given(ex.intensity) ? ex.intensity : null].filter(Boolean).join(' · ')))
    item.append(label)
    if (given(ex.note)) item.append(el('p', ex.note, { class: 'muted', style: 'margin:0 0 0.5rem 2.25rem' }))
    list.append(item)
  }
  block.append(list)
  if (!readOnly) {
    const button = el('button', all ? 'Fjern afkrydsning' : 'Kryds hele opvarmningen af', { type: 'button', 'data-opvarmning-alle': '' })
    button.addEventListener('click', () => save(all ? new Set() : new Set(exercises.map(ex => String(ex.id)))))
    block.append(button)
  }
  block.append(el('p', 'Opvarmning tæller ikke som sæt i passet.', { class: 'hint' }))
  return block
}
