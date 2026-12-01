import { createElement, useEffect, useState } from 'react'
import { comparisonState, comparisonTransition, renderComparison, FOER_EFTER_LIFTS, foerEfterDato, foerEfterLast, foerEfterPar, foerEfterStart, foerEfterTal, foerEfterTomTekst, foerEfterVideos, foerEfterVisRigtig } from './analyseSammenlign.mjs'

// Synthetic transport only. No athlete props, IO or conversion of source formats.
export default function AnalyseSammenlign() {
  const [state, setState] = useState(comparisonState())
  const dispatch = action => setState(previous => comparisonTransition(previous, action))
  useEffect(() => {
    if (!state.playing) return
    let previous = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      dispatch({ type: 'tick', seconds: Math.max(0, (now - previous) / 1000) })
      previous = now
    }, 40)
    return () => clearInterval(timer)
  }, [state.playing, state.left, state.right, state.lift])
  return renderComparison(createElement, state, dispatch)
}

const knap = { minHeight: 44, padding: '0.6rem', maxWidth: '100%' }

// Coachens før/efter: to af atletens egne analyserede videoer side om side med dato, last og tal.
function AnalyseFoerEfter({ analyses, hentVideoUrl, athleteId }) {
  const forste = FOER_EFTER_LIFTS.find(([lift]) => foerEfterVideos(analyses, lift).length)?.[0] || 'squat'
  const [state, setState] = useState(foerEfterStart(analyses, forste))
  const [urls, setUrls] = useState({})
  const [fejl, setFejl] = useState('')
  useEffect(() => { setState(foerEfterStart(analyses, forste)); setUrls({}); setFejl('') }, [athleteId])
  const par = foerEfterPar(analyses, state)
  const ider = par.map(row => row.id).join()
  useEffect(() => {
    let live = true
    setFejl('')
    par.forEach(row => {
      if (urls[row.id] || !hentVideoUrl) return
      hentVideoUrl(row).then(url => { if (live) setUrls(prev => ({ ...prev, [row.id]: url })) },
        error => { if (live) setFejl(error?.message || 'Videoen kunne ikke åbnes') })
    })
    return () => { live = false }
  }, [ider])
  const rows = foerEfterVideos(analyses, state.lift)
  if (!foerEfterVisRigtig(analyses)) return null
  const vaelg = (side, value) => setState(prev => ({ ...prev, [side]: value }))
  return createElement('section', { 'aria-label': 'Før og efter', style: { padding: '1rem', border: '1px solid rgba(200,146,58,0.35)', marginBottom: '1rem', minWidth: 0 } },
    createElement('h2', null, 'Før og efter'),
    createElement('label', null, 'Løft ', createElement('select', { style: knap, value: state.lift, onChange: e => setState(foerEfterStart(analyses, e.target.value)) },
      ...FOER_EFTER_LIFTS.map(([value, label]) => createElement('option', { value, key: value }, label)))),
    createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 } },
      ...['left', 'right'].map((side, i) => {
        const row = par[i], titel = i === 0 ? 'Før' : 'Efter'
        return createElement('section', { key: side, 'aria-label': titel, style: { minWidth: 0 } },
          createElement('label', null, titel, createElement('select', { style: { ...knap, width: '100%' }, value: state[side], onChange: e => vaelg(side, e.target.value) },
            !state[side] && createElement('option', { value: '' }, 'Vælg video'),
            ...rows.map(r => createElement('option', { key: r.id, value: r.id }, `${foerEfterDato(r)} ${foerEfterLast(r)}`)))),
          row && createElement('div', null,
            createElement('p', null, `${foerEfterDato(row)}, ${foerEfterLast(row)}`),
            urls[row.id] ? createElement('video', { src: urls[row.id], controls: true, playsInline: true, preload: 'metadata', style: { width: '100%', maxHeight: 320, background: '#20282c' }, 'aria-label': `${titel}-video` })
              : createElement('p', { role: 'status' }, 'Henter video'),
            createElement('dl', { style: { margin: 0 } }, ...foerEfterTal(row).flatMap(t => [createElement('dt', { key: `${t.key}-k` }, t.label), createElement('dd', { key: `${t.key}-v`, style: { margin: 0 } }, t.text)]))))
      })),
    !par.length && createElement('p', { role: 'note' }, foerEfterTomTekst(analyses, state.lift)),
    fejl && createElement('p', { role: 'alert' }, fejl))
}
// Hænger på default-eksporten, så prøve-loadere, der erstatter filen med en tom default, stadig virker.
AnalyseSammenlign.FoerEfter = AnalyseFoerEfter
