import { ugeLinje, ugeTekst } from './topSetFremgang.mjs'

// Ordre 4228: folden "Fremgang i hovedløft" i passet. state: { status: idle|loading|ready|error, lifts }.
// Første åbning beder om data (onOpen); uden data intet tal.
export function createFremgangFold(doc, { state, onOpen }) {
  const el = (tag, text, attrs = {}) => {
    const node = doc.createElement(tag)
    if (text != null) node.textContent = String(text)
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
    return node
  }
  const fold = el('details', null, { class: 'card fremgang', 'data-detail': 'fremgang' })
  fold.append(el('summary', 'Fremgang i hovedløft'))
  if (state.status === 'loading') fold.append(el('p', 'Henter dine top set.', { role: 'status', class: 'muted' }))
  else if (state.status === 'error') fold.append(el('p', 'Fremgangen kunne ikke hentes. Prøv igen senere.', { role: 'status' }))
  else if (state.status === 'ready' && !state.lifts.length) fold.append(el('p', 'Ingen tunge sæt i squat, bænkpres eller dødløft endnu.', { class: 'muted' }))
  else if (state.status === 'ready') {
    fold.append(el('p', 'Top set og e1RM pr. uge, nyeste først.', { class: 'hint' }))
    for (const lift of state.lifts) {
      const box = el('section', null, { 'aria-label': lift.label, 'data-fremgang-loeft': lift.key })
      box.append(el('h2', lift.label))
      const list = el('ol', null, { class: 'fremgang-uger' })
      for (const uge of lift.uger) {
        const item = el('li', null, { 'data-fremgang-uge': uge.uge })
        item.append(el('span', ugeTekst(uge.uge), { class: 'muted' }), el('span', ugeLinje(uge)))
        list.append(item)
      }
      box.append(list)
      fold.append(box)
    }
  }
  fold.addEventListener('toggle', () => { if (fold.open && state.status === 'idle') onOpen() })
  return fold
}
