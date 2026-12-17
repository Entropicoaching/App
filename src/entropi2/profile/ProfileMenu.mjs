import { createElement as h } from 'react'
import { profileStyles as s } from './profileStyles.mjs'

// Uses the host's existing topbar slot; no changes to the shared account menu.
export function ProfileMenu({ enabled, onOpen, summaryRef } = {}) {
  if (enabled !== true) return null
  return h('button', { type: 'button', ref: summaryRef, 'data-konto-topbar': '', 'data-konto-proxy': 'mig',
    style: { ...s.button, width: 'auto', minHeight: 44, minWidth: 44,
      padding: '8px 6px', fontSize: 14, boxSizing: 'border-box', margin: 0, cursor: 'pointer' },
    onClick: () => onOpen?.() }, 'Mig')
}
