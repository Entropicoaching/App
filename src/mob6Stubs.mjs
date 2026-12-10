import { createElement } from './mob6Dom.mjs'
export default function Peripheral() { return null }
export const s = new Proxy({}, { get: (_, name) => name === 'badge' ? () => ({}) : {} })
export const supabase = { from() { throw Error('Backend forbidden in synthetic test') } }
export const initials = () => 'AT'
export const formatLastSeen = () => null
export const styrkeLinje = () => null
export const styrkeSmerteRegel = value => value
export const statusLabels = { active: 'Aktiv' }
export const holidayInfo = () => null
export const ferieBadgeLabel = () => ''
export const HUB_SECTIONS = []
export function ProfileActions() { return null }
export function CoachFold({ children }) { return createElement('div', null, children) }

export function MobilityHelpedProfile() { return null }
// Ordre 3650: ProfilHoved henter styrkevinduets dato fra calendarDate.js (3491).
export const calendarDay = () => '2026-01-01'
export const addCalendarDays = day => day
