import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Profile from './Profile.mjs'
import { profileStyles as s } from './profileStyles.mjs'
import { ExportPanel } from '../eksport/ExportPanel.mjs'
import { ProfileGoals } from './ProfileGoals.mjs'
import { TemaValg } from '../../tema/temaValg.mjs'
import { PausetimerValg } from './PausetimerValg.mjs'
import { EnkelVisningValg } from './EnkelVisningValg.mjs'
import { isEnkelVisning } from '../../enkelVisning.js'

// Uses the host's existing topbar slot; no changes to the shared account menu.
export function ProfileMenu({ enabled, onOpen, summaryRef } = {}) {
  if (enabled !== true) return null
  return h('button', { type: 'button', ref: summaryRef, 'data-konto-topbar': '', 'data-konto-proxy': 'mig',
    style: { ...s.button, width: 'auto', minHeight: 44, minWidth: 44,
      padding: '8px 6px', fontSize: 14, boxSizing: 'border-box', margin: 0, cursor: 'pointer' },
    onClick: () => onOpen?.() }, 'Mig')
}

export function ProfilePage(props = {}) {
  if (props.enabled !== true) return null
  if (!props.ownerId || props.athlete?.user_id !== props.ownerId) return null
  return h(ActiveProfilePage, props)
}

function ActiveProfilePage(props) {
  const live = useRef(props); live.current = props
  const root = useRef(null)
  useEffect(() => { root.current?.focus() }, [])
  const [active, setActive] = useState(true)
  // Ordre 3816: layout-effekten kører før barnets effekter, så ProfileGoals aldrig ser den nulstillede reference.
  useLayoutEffect(() => { live.current = props; return () => { live.current = { enabled: false } } }, [props])
  // Ordre 3844: Enkel-valget løftes hertil, så pausetimer-valget følger det uden genindlæsning.
  const [enkel, setEnkel] = useState(() => isEnkelVisning(props.athlete))
  if (props.enabled !== true || !props.ownerId || props.athlete?.user_id !== props.ownerId) return null
  const close = () => { live.current = { enabled: false }; setActive(false); props.onClose() }
  const getScope = () => {
    const current = live.current
    return { enabled: current.enabled, athleteId: current.athlete?.id,
      athleteUserId: current.athlete?.user_id, ownerId: current.ownerId }
  }
  return h('section', { 'aria-label': 'Profil og dataeksport', tabIndex: -1, ref: root },
    h('button', { type: 'button', style: s.button, onClick: close }, 'Tilbage'),
    h(Profile, { enabled: true, athlete: props.athlete, visKost: props.visKost, hideLogout: true, hideGoal: true },
      // Ordre 1542a (Marc 16. nov.: "gør evt så man selv kan vælge om man vil have hvid eller mørk tema"): valget står øverst på Mig.
      h(TemaValg, { style: { marginTop: 0, marginBottom: 16 } }),
      // Ordre 2033f (Marc 23. nov.: timeren kan tilvaelges skjult): valget huskes pr. atlet paa telefonen.
      h(PausetimerValg, { athleteId: props.athlete?.id, enkel, style: { marginTop: 0, marginBottom: 16 } }),
      // Ordre 3190 (Marc 7. dec.: kun programmet og "Pas lavet"): valget huskes pr. atlet på telefonen.
      h(EnkelVisningValg, { athleteId: props.athlete?.id, athlete: props.athlete, onChange: setEnkel, style: { marginTop: 0, marginBottom: 16 } }),
      active && h(ProfileGoals, { enabled: true, athlete: props.athlete, ownerId: props.ownerId, client: props.client,
        getScope }),
      h('p', { style: s.label }, 'Log ud ligger under Mere nederst på skærmen.'),
      active && h(ExportPanel, { enabled: true, client: props.client, getScope })))
}
