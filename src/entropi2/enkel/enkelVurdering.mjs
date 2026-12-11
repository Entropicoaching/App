// Ordre 3327 (Marc 7. dec.: enkel visning med ét tryk på Pas lavet til forvirrede atleter).
// Efter "Pas lavet" kan atleten give passet 1 til 5 og en kort note. Skrivningen er Hjems egen (rateSession i HomeSession,
// homeSessionRating.mjs) eller Programs saveFeedback; her laves ingen ny skrivning. Kan springes over, intet krav.
// Hvert pas har sin egen tilstand, og pas-id'et låses på tryktidspunktet, så hurtige tryk aldrig rammer et andet pas.
import { createElement as h, useRef, useState } from 'react'
import { homeStyles as s } from '../home/homeStyles.mjs'

// Gemte vurderinger huskes, til ugen hentes igen (Hjems skriver opdaterer ikke ugen i hukommelsen).
const husket = new Map()

export function lavVurdering({ vurder, onChange = () => {} } = {}) {
  const tilstande = new Map()
  const tilstand = session => {
    const id = String(session.id)
    if (!tilstande.has(id)) {
      const gemt = husket.get(id) ?? (Number.isInteger(session.athlete_rating)
        ? { rating: session.athlete_rating, note: session.athlete_comment || '' } : null)
      tilstande.set(id, { status: gemt ? 'gemt' : 'tom', rating: gemt?.rating ?? null, note: gemt?.note ?? '',
        gemtNote: gemt?.note ?? null, tidligere: gemt != null })
    }
    return tilstande.get(id)
  }
  const ctl = {
    tilstand,
    giv(session, vaerdi) {
      const t = tilstand(session), id = session.id
      if (t.status === 'gemmer' || !Number.isInteger(vaerdi) || vaerdi < 1 || vaerdi > 5) return false
      const note = t.note
      t.rating = vaerdi; t.status = 'gemmer'; onChange()
      // Ordre 3372: 'koe' = lagt i køen ved netfejl (homeSessionRating); huskes ikke som gemt, før ugen hentes igen.
      Promise.resolve().then(() => vurder(id, vaerdi, note)).then(ok => ok === true ? 'gemt' : ok === 'koe' ? 'koe' : 'fejl', () => 'fejl').then(status => {
        t.status = status
        if (status !== 'fejl') { t.gemtNote = note; t.tidligere = true }
        if (status === 'gemt') husket.set(String(id), { rating: vaerdi, note })
        onChange()
      })
      return true
    },
    note(session, tekst) { tilstand(session).note = typeof tekst === 'string' ? tekst.slice(0, 500) : ''; onChange() },
    // Skrives noten efter tallet, gemmes den med samme tal, når feltet forlades.
    gemNote(session) {
      const t = tilstand(session)
      if (t.rating == null || t.status === 'gemmer' || t.status === 'sprunget') return false
      if ((t.status === 'gemt' || t.status === 'koe') && t.note === t.gemtNote) return false
      return ctl.giv(session, t.rating)
    },
    spring(session) { tilstand(session).status = 'sprunget'; onChange(); return true },
  }
  return ctl
}

export function glemVurderinger() { husket.clear() }

export function VurderingLinje({ ctl, session }) {
  const t = ctl.tilstand(session)
  if (t.status === 'sprunget') return null
  const gemmer = t.status === 'gemmer'
  return h('div', { 'data-enkel-vurdering': session.id, style: { marginTop: 12 } },
    h('p', { id: `enkel-vurdering-${session.id}`, style: { ...s.text, margin: '0 0 8px', color: '#edeae2' } }, 'Hvordan gik det?'),
    h('p', { style: { ...s.text, margin: '0 0 8px' } }, '1 = meget tungt, 5 = rigtig godt'),
    h('div', { role: 'group', 'aria-labelledby': `enkel-vurdering-${session.id}`, style: { display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8 } },
      ...[1, 2, 3, 4, 5].map(v => h('button', { key: v, type: 'button', 'data-enkel-vurdering-tal': v, disabled: gemmer,
        'aria-pressed': t.rating === v ? 'true' : 'false', 'aria-label': v === 1 ? '1 af 5, meget tungt' : v === 5 ? '5 af 5, rigtig godt' : `${v} af 5`,
        style: { ...s.secondary, marginTop: 0, minHeight: 48, padding: 0, textAlign: 'center',
          ...(t.rating === v ? { borderColor: '#c8923a', color: '#c8923a', fontWeight: 600 } : {}) },
        onClick: () => ctl.giv(session, v) }, String(v)))),
    h('input', { type: 'text', 'data-enkel-vurdering-note': '', placeholder: 'Kort note (valgfri)', 'aria-label': 'Kort note til coachen (valgfri)',
      maxLength: 500, value: t.note, disabled: gemmer,
      style: { ...s.text, width: '100%', boxSizing: 'border-box', marginTop: 8, minHeight: 44, padding: '8px 12px', borderRadius: 8,
        border: '1px solid #414139', background: 'transparent', color: '#edeae2', fontFamily: 'inherit' },
      onChange: e => ctl.note(session, e.target.value), onBlur: () => ctl.gemNote(session) }),
    gemmer ? h('p', { role: 'status', style: { ...s.text, margin: '8px 0 0' } }, 'Gemmer…')
      : t.status === 'fejl' ? h('p', { role: 'alert', 'data-enkel-vurdering-fejl': '', style: { ...s.text, margin: '8px 0 0', color: '#e0795f' } },
        'Vurderingen blev ikke gemt. Tryk på tallet igen')
      : t.status === 'koe' ? h('p', { role: 'status', 'data-enkel-vurdering-koe': '', style: { ...s.text, margin: '8px 0 0' } },
        `${t.rating} af 5. Gemmes, når du er online`)
      : t.status === 'gemt' ? h('p', { role: 'status', 'data-enkel-vurdering-gemt': '', style: { ...s.text, margin: '8px 0 0', color: '#6cba6c' } },
        `Gemt: ${t.rating} af 5`)
      : null,
    !t.tidligere && !gemmer && h('button', { type: 'button', 'data-enkel-vurdering-spring': '', style: { ...s.link, marginTop: 4 },
      onClick: () => ctl.spring(session) }, 'Spring over'))
}

// Én controller pr. liste; komponenten tegner igen ved hver ændring.
export function useVurdering(vurder) {
  const latest = useRef(vurder); latest.current = vurder
  const [, setTick] = useState(0)
  const ctl = useRef(null)
  if (!ctl.current) ctl.current = lavVurdering({ vurder: (...a) => latest.current?.(...a), onChange: () => setTick(n => n + 1) })
  return ctl.current
}
