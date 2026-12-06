import * as React from 'react'
import { dinUgeLinjer } from '../../nutrition/view.mjs'

// 2942 (Marc 4. dec., fund 3 ja): "Din uge" står først i Uge og indkøb, før Log mad, kostplanen og indkøbslisten.
// Samme tal og tekst som kostloggens Din uge (dinUgeLinjer); kostloggen viser den så ikke igen længere nede.
const h = React.createElement
const { useSyncExternalStore } = React
const card = { margin: 16, padding: 16, borderRadius: 12, background: '#24241f', border: '1px solid #414139', color: '#edeae2' }
const none = () => null
const noSubscribe = () => () => {}

export default function DinUge({ tracker }) {
  const s = useSyncExternalStore(tracker?.subscribe || noSubscribe, tracker?.snapshot || none, tracker?.snapshot || none)
  const uge = dinUgeLinjer(s)
  if (!uge) return null
  return h('section', { 'aria-label': 'Din uge', 'data-din-uge': '', style: card },
    h('h2', { style: { margin: '0 0 4px', color: '#edeae2' } }, 'Din uge'),
    h('p', { style: { margin: '4px 0 0' } }, uge.tekst),
    uge.trend && h('p', { style: { margin: '8px 0 0', fontSize: 14, opacity: 0.85 } }, uge.trend),
    uge.uger.length > 0 && h('ul', { 'data-focus': 'week-averages', style: { margin: '8px 0 0', paddingLeft: 20, fontSize: 14, opacity: 0.85 } },
      ...uge.uger.map((text, i) => h('li', { key: i }, text))))
}
