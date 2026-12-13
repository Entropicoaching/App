// Ordre 4091: "Noter" ét tryk fra coachens forside. Åbner atletens eksisterende Noter-fane (NoterTab) via openProfile.
import { createElement as h } from 'react'

export const NOTER_TAB = 'noter'
export const openNoter = (openProfile, athlete) => typeof openProfile === 'function' && athlete?.id ? openProfile(athlete, NOTER_TAB, 'list') : undefined

export function NoterKnap({ athlete, openProfile }) {
  if (typeof openProfile !== 'function' || !athlete?.id) return null
  return h('button', { type: 'button', 'data-4091-noter': athlete.id, 'aria-label': `Noter for ${athlete.name}`,
    onClick: () => openNoter(openProfile, athlete),
    style: { position: 'absolute', top: 0, right: 48, height: 48, minWidth: 48, boxSizing: 'border-box', padding: '0 8px', font: 'inherit', fontSize: 14,
      color: '#d8b16b', background: 'transparent', border: 0, cursor: 'pointer' } }, 'Noter')
}
